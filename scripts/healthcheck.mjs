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

// 1) 审计：完整性 + 版本一致 + 结构门禁
{
  const r = isWin
    ? run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', 'audit-skill.ps1')].concat(quick ? ['-Quick'] : []))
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