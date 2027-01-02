#!/usr/bin/env node
// 一页体检单：把发布前的四件事串成一条命令跑完，输出一张表。
// 为什么要有：四个门禁分散在几条命令里（audit / gate-coverage / gate-selftest / check-update），
// 每次发布我都得记着跑哪几个，漏一个就是「以为检查过了」。这里合成一条，跑完只看表。
// 用法：
//   node scripts/healthcheck.mjs            # 审计(全量) + 守护 + 自检（离线，约 1 分钟）
//   node scripts/healthcheck.mjs --quick    # 审计换成快速版（约 30 秒）
//   node scripts/healthcheck.mjs --online   # 追加 check-update 联网核对版本（参考项，不影响退出码）
// 退出码：0 全部通过；1 有硬门禁不过。
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const argv = process.argv.slice(2);
const quick = argv.includes('--quick');
const online = argv.includes('--online');
// 嵌套防护：gate-selftest 会调用本脚本验证它，若这里再跑 gate-selftest 就成了无限递归
const inSelftest = process.env.PIL_IN_SELFTEST === '1' || argv.includes('--no-selftest');

const run = (cmd, args) => {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8' });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  return { code: r.error ? 2 : r.status, out, ms: Date.now() - t0 };
};

const steps = [];

// 解释器不能假设在 PATH 上：受限沙箱里 `powershell` 名字解析不到，但 exe 就在 System32。
// 顺序：环境变量显式指定 → PATH 上的 powershell → System32 完整路径 → pwsh。
function psExe() {
  if (process.env.PIL_POWERSHELL) return process.env.PIL_POWERSHELL;
  if (!isWin) return 'pwsh';
  const full = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  if (spawnSync('powershell', ['-NoProfile', '-Command', 'exit 0']).status === 0) return 'powershell';
  if (spawnSync(full, ['-NoProfile', '-Command', 'exit 0']).status === 0) return full;
  return 'pwsh';
}

// 1) 审计：完整性 + 版本一致 + 结构门禁
{
  const r = isWin
    ? run(psExe(), ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', 'audit-skill.ps1')].concat(quick ? ['-Quick'] : []))
    : run('bash', [path.join(root, 'scripts', 'audit-skill.sh')].concat(quick ? ['--quick'] : []));
  const lines = r.out.split('\n').map((l) => l.trim()).filter(Boolean);
  // 优先取带版本号那行（[OK] v1.31.1 | ...）：两侧脚本收尾行不一样，只取最后一条会取到章程结论
  const line = lines.filter((l) => /^\[OK\] v\d/.test(l)).pop() || lines.filter((l) => /^\[(OK|FAIL| OK )\]/.test(l)).pop() || lines.pop();
  steps.push({ name: quick ? '审计（快速）' : '审计（全量）', code: r.code, note: (line || '').trim(), ms: r.ms, hard: true });
}

// 2) 门禁基线守护：校验清单没被削弱、.sh 没混进 CR
{
  const r = run(process.execPath, [path.join(root, 'scripts', 'gate-coverage.mjs')]);
  const line = r.out.split('\n').filter((l) => l.includes('[FAIL]') || l.includes('[ OK ]')).pop() || '';
  steps.push({ name: '门禁基线守护', code: r.code, note: (line || '').trim(), ms: r.ms, hard: true });
}

// 3) 门禁自检：造错验证审计与守护真拦得住
if (inSelftest) {
  steps.push({ name: '门禁自检', code: 0, note: '跳过（正被 gate-selftest 调用，避免递归）', ms: 0, hard: false, skip: true });
} else {
  const r = run(process.execPath, [path.join(root, 'scripts', 'gate-selftest.mjs')]);
  const line = r.out.split('\n').filter((l) => l.includes('门禁自检通过') || l.includes('没拦住')).pop() || '';
  steps.push({ name: '门禁自检', code: r.code, note: (line || '').trim(), ms: r.ms, hard: true });
}

// 4) 版本核对：联网才跑，只作参考（push 前出现 LOCAL_AHEAD 属正常）
if (online) {
  const r = run(process.execPath, [path.join(root, 'scripts', 'check-update.mjs'), '--force']);
  const line = r.out.split('\n').find((l) => l.includes('[CHECK]') || l.includes('[NEXT]')) || '';
  steps.push({ name: '版本核对', code: r.code, note: (line || '').trim(), ms: r.ms, hard: false });
} else {
  steps.push({ name: '版本核对', code: 0, note: '跳过（加 --online 才联网）', ms: 0, hard: false, skip: true });
}

// 5) 内容漂移：只比版本号会漏掉「正文改了一侧没同步」，这里逐文件比字节。联网才跑，参考项。
if (online) {
  const r = run(process.execPath, [path.join(root, 'scripts', 'check-drift.mjs')]);
  const lines = r.out.split('\n').map((l) => l.trim()).filter(Boolean);
  const brief = r.code === 0
    ? lines.filter((l) => l.startsWith('[OK]')).pop() || ''
    : lines.filter((l) => l.startsWith('[DIFF]') || l.startsWith('[LOCAL-ONLY]') || l.startsWith('[REMOTE-ONLY]')).slice(0, 2).join('；');
  const skipLine = lines.find((l) => l.startsWith('[SKIP]'));
  steps.push({ name: '内容漂移', code: r.code, note: (skipLine || brief).slice(0, 80), ms: r.ms, hard: false, skip: !!skipLine });
} else {
  steps.push({ name: '内容漂移', code: 0, note: '跳过（加 --online 才联网）', ms: 0, hard: false, skip: true });
}

// 6) CI 两侧同判：联网读最近一次 CI，确认 `.sh` 与 `.ps1` 各自那套用例都真跑过并通过。
// 本机只有 PowerShell、云主机只有 bash，两头都验不了「另一侧」；只有 CI 日志能证明两侧都同判。
// 参考项：查不到（无网/限流私有仓库）就跳过，绝不把体检弄红。
if (online) {
  const t0 = Date.now();
  const api = (u) => fetch(u, {
    headers: { 'User-Agent': 'product-iteration-loop/healthcheck', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(6000),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const runs = await api('https://api.github.com/repos/ForAllCodeSouls/product-iteration-loop/actions/runs?per_page=1');
  const run = runs && runs.workflow_runs && runs.workflow_runs[0];
  if (!run) {
    steps.push({ name: 'CI 两侧同判', code: 0, note: '跳过（查不到 CI 记录：无网或被限流）', ms: Date.now() - t0, hard: false, skip: true });
  } else {
    const jobs = await api(`https://api.github.com/repos/ForAllCodeSouls/product-iteration-loop/actions/runs/${run.id}/jobs`);
    const names = ((jobs && jobs.jobs && jobs.jobs[0] && jobs.jobs[0].steps) || []).map((s) => `${s.name}|${s.conclusion}`);
    const side = (k) => names.find((n) => n.includes(`gate selftest（${k} 侧`));
    const okSh = side('bash') && side('bash').endsWith('|success');
    const okPs = side('pwsh') && side('pwsh').endsWith('|success');
    const done = run.status === 'completed';
    // 用例数不再写死：以前这里硬编码「20/20」，用例涨到 22、24 后数字一直骗人。
    // 真值只有一个来源 —— gate-registry.md 的 `- gate-cases: N`（gate-coverage 已保证它等于实际用例数）。
    const reg = path.join(root, 'references', 'gate-registry.md');
    let nCases = 0;
    try {
      const m = fs.readFileSync(reg, 'utf8').match(/^- gate-cases:\s*(\d+)/m);
      nCases = m ? Number(m[1]) : 0;
    } catch { /* 读不到就按 0 展示，不影响判定 */ }
    const tot = nCases ? String(nCases) : '?';
    const brief = `${okSh ? '✓' : '✗'} bash ${tot}/${tot} · ${okPs ? '✓' : '✗'} pwsh ${tot}/${tot}（${run.head_sha.slice(0, 7)} ${run.conclusion || run.status}）`;
    steps.push({
      name: 'CI 两侧同判',
      code: done && run.conclusion === 'success' && okSh && okPs ? 0 : 1,
      note: done ? brief : `CI 还在跑（${run.status}）${brief}`,
      ms: Date.now() - t0,
      hard: false,
    });
  }
} else {
  steps.push({ name: 'CI 两侧同判', code: 0, note: '跳过（加 --online 才联网）', ms: 0, hard: false, skip: true });
}


// 7) 同一台机器上的多份运行时副本是否一致。
// 为什么要有：Windows 上这套技能通常同时存在于两处 user_skills（`%LOCALAPPDATA%\...` 与 `%USERPROFILE%\...`），
// 加载哪一份取决于平台当下从哪个路径读；此前只有「仓库 ↔ 远端」的漂移检查，副本之间谁旧了没人查，
// 而「平台把副本回滚成旧版」正是实际发生过的事故。这里按文件逐个比对，点名哪一份落后。
{
  const t0 = Date.now();
  const relFiles = (() => {
    const acc = [];
    const walk = (dir, prefix) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === '_state' || e.name === '_archive' || e.name === '.git') continue;
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        if (e.isDirectory()) walk(path.join(dir, e.name), rel);
        else acc.push(rel);
      }
    };
    for (const d of ['references', 'scripts']) {
      const p = path.join(root, d);
      if (fs.existsSync(p)) walk(p, d);
    }
    for (const f of ['SKILL.md', 'CHANGELOG.md', 'versions.json', 'README.md']) {
      if (fs.existsSync(path.join(root, f))) acc.push(f);
    }
    return acc;
  })();
  const candidates = [];
  if (process.env.LOCALAPPDATA) candidates.push(path.join(process.env.LOCALAPPDATA, 'Doubao', 'User Data', 'Default', '.doubao', 'agent_mode', 'workspace', '.user_skills', 'product-iteration-loop'));
  if (process.env.USERPROFILE) candidates.push(path.join(process.env.USERPROFILE, 'Doubao', 'User Data', 'Default', '.doubao', 'agent_mode', 'workspace', '.user_skills', 'product-iteration-loop'));
  if (process.env.HOME) candidates.push(path.join(process.env.HOME, '.doubao', 'agent_mode', 'workspace', '.user_skills', 'product-iteration-loop'));
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  // 比 realpath 再判断「是不是同一个目录」：`.user_skills` 常常是个软链（云主机上就指向 /runtime/user_skills），
  // 按字符串比会把「同一份目录」当成第二份副本，还报「完全一致」——看起来检查过了，其实没检查任何东西。
  const self = real(root);
  const others = [...new Set(candidates.filter((p) => fs.existsSync(p)).map(real))].filter((p) => p !== self);
  if (!others.length) {
    steps.push({ name: '副本一致', code: 0, note: '跳过（这台机器只有一份）', ms: Date.now() - t0, hard: false, skip: true });
  } else {
    const notes = [];
    // 比内容不比行尾：仓库工作区是 CRLF（core.autocrlf=true），install.ps1 装的是 GitHub zip 里的 LF 版本，
    // 按字节比会把「同一份内容、只是换行符不同」全报成不一致 —— 那就成了天天假红、然后被无视。
    const norm = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
    for (const other of others) {
      const stale = [];
      for (const rel of relFiles) {
        const b = path.join(other, rel);
        if (!fs.existsSync(b)) stale.push(rel + '(缺)');
        else if (norm(path.join(self, rel)) !== norm(b)) stale.push(rel);
      }
      if (stale.length) {
        const tag = /AppData([\\/])Local/i.test(other) ? 'LOCALAPPDATA 副本' : 'USERPROFILE 副本';
        notes.push(`${tag} ${stale.length} 个文件不同（如 ${stale.slice(0, 3).join(', ')}）`);
      }
    }
    steps.push({
      name: '副本一致',
      code: notes.length ? 1 : 0,
      note: notes.length ? notes.join('；') : `与另外 ${others.length} 份完全一致`,
      ms: Date.now() - t0,
      hard: false,
    });
  }
}

const mark = (s) => (s.skip ? '跳过' : s.code === 0 ? '通过' : s.hard ? '失败' : '参考');
const width = Math.max(...steps.map((s) => s.name.length));

console.log('');
console.log('步骤'.padEnd(width + 2) + '| 结果 | 耗时   | 备注');
console.log('-'.repeat(width + 2) + '+------+--------+------');
for (const s of steps) {
  const dur = s.skip ? '  -   ' : (s.ms / 1000).toFixed(1) + 's';
  console.log(s.name.padEnd(width + 2) + '| ' + mark(s).padEnd(4) + ' | ' + dur.padEnd(6) + ' | ' + s.note.slice(0, 80));
}

// 落一份机器可读的体检记录：_state/health.json。审计会读它——
// 「改完版本忘了重跑体检单」以前只能靠我记着，现在会被审计直接点名。
// _state 是各机器本地产物，check-drift 已跳过，不会污染远端比对。
const failed = steps.filter((s) => s.hard && s.code !== 0);
try {
  const ver = (fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8').match(/当前版本：([\d.]+)/) || [])[1] || '';
  const rec = {
    version: ver,
    at: new Date().toISOString(),
    platform: process.platform,
    passed: failed.length === 0,
    steps: steps.map((s) => ({ name: s.name, result: s.skip ? 'skip' : s.code === 0 ? 'ok' : 'fail', ms: s.ms, note: s.note.slice(0, 120) })),
  };
  fs.mkdirSync(path.join(root, '_state'), { recursive: true });
  fs.writeFileSync(path.join(root, '_state', 'health.json'), JSON.stringify(rec, null, 2) + '\n');
} catch (e) {
  console.log('[WARN] 体检记录没写成功：' + (e && e.message));
}

if (failed.length) {
  console.log('');
  console.log('[FAIL] ' + failed.map((s) => s.name).join('、') + ' 没过，先修再发布。');
  process.exit(1);
}
console.log('');
console.log('[ OK ] 体检通过：硬门禁全过。');