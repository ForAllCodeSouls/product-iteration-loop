#!/usr/bin/env node
// 两侧判定一致性：同一份错，`.ps1` 与 `.sh` 必须给出同一个结论（通过 / 不通过）。
// 为什么单独做：CI 只在 Linux 跑 `.sh`，Windows 上只跑 `.ps1`；两边各跑各的、各绿各的，
// 「同一份错一边拦一边放行」这种偏差没人看得见。真正的对照只能在同时有 bash 与 PowerShell 的机器上做
// （GitHub 的 ubuntu runner 两者都有），所以本脚本缺任一侧时打 [SKIP] 退出 0，不当失败。
// 判定口径：退出码必须相同；结论必须非零（干净副本必须都为零）。报错文案只做参考比对，不阻断——
// 两侧措辞本来就会漂，把它当硬门禁会天天误报。
// 用法：node scripts/parity-check.mjs
// 退出码：0 一致（或本机缺运行环境跳过）；1 两侧结论不一致。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP_NAME = 'pil-parity-check';
const tmp = path.join(os.tmpdir(), TMP_NAME);
if (path.basename(tmp) !== TMP_NAME) {
  console.error('[FAIL] 临时目录路径不合预期，拒绝继续：' + tmp);
  process.exit(2);
}

function probe(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return !r.error && r.status === 0;
}
const shCmd = probe('bash', ['-c', 'true']) ? 'bash' : null;
const psCmd = probe('pwsh', ['-NoProfile', '-Command', 'exit 0'])
  ? 'pwsh'
  : probe('powershell', ['-NoProfile', '-Command', 'exit 0'])
    ? 'powershell'
    : null;

if (!shCmd || !psCmd) {
  console.log(`[SKIP] 本机缺运行环境（bash=${shCmd ? '有' : '无'}，PowerShell=${psCmd ? '有' : '无'}），无法做两侧对照；CI 的 Linux runner 两者都有。`);
  process.exit(0);
}

function dropTmp() {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}
function copyTree() {
  const opts = {
    recursive: true,
    filter: (src) => {
      const top = path.relative(root, src).split(path.sep)[0];
      return top !== '.git' && top !== '_state' && top !== 'node_modules';
    },
  };
  for (let i = 0; i < 3; i++) {
    try {
      dropTmp();
      fs.cpSync(root, tmp, opts);
      return;
    } catch (e) {
      if (i === 2 || !['EBUSY', 'EPIPE', 'EPERM', 'ENOTEMPTY'].includes(e.code)) throw e;
    }
  }
}
const edit = (rel, fn) => {
  const p = path.join(tmp, rel);
  fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8')));
};
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(tmp, rel), 'utf8'));

function runSh() {
  const r = spawnSync(shCmd, [path.join(tmp, 'scripts', 'audit-skill.sh')], { cwd: tmp, encoding: 'utf8' });
  return { code: r.error ? 2 : r.status, out: (r.stdout || '') + (r.stderr || '') };
}
function runPs() {
  const script = path.join(tmp, 'scripts', 'audit-skill.ps1');
  const argv = psCmd === 'pwsh' ? ['-NoProfile', '-File', script] : ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script];
  const r = spawnSync(psCmd, argv, { cwd: tmp, encoding: 'utf8' });
  return { code: r.error ? 2 : r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// 每个夹具：造一种已知错，两侧必须同判。expect 是「两侧都该拦（1）还是都该放（0）」。
const fixtures = [
  { name: '干净副本', expect: 0, mutate: () => {} },
  {
    name: 'versions.json 版本与正文不一致',
    expect: 1,
    mutate: () => {
      const v = readJson('versions.json');
      v.local = '9.9.9';
      v.vm = '9.9.9';
      fs.writeFileSync(path.join(tmp, 'versions.json'), JSON.stringify(v, null, 0) + '\n');
    },
    trace: /versions\.json/,
  },
  {
    name: 'CHANGELOG 顶段版本不对',
    expect: 1,
    mutate: () => edit('CHANGELOG.md', (t) => t.replace(/(^##\s*)([\d.]+)/m, '$19.9.9')),
    trace: /CHANGELOG/,
  },
  {
    name: '正文写了脚本没有的参数',
    expect: 1,
    mutate: () => edit('SKILL.md', (t) => t.replace(/(node scripts\/check-drift\.mjs)(\s|$)/m, '$1 --fake-flag$2')),
    trace: /参数/,
  },
  {
    name: '纪律表引用了不存在的校验 id',
    expect: 1,
    mutate: () => fs.appendFileSync(path.join(tmp, 'references', 'rule-coverage.md'), '\n| 造错用 | `check:no-such-id` | x |\n'),
    trace: /rule-coverage/,
  },
  {
    name: '必检脚本缺失',
    expect: 1,
    mutate: () => fs.rmSync(path.join(tmp, 'scripts', 'contrast.mjs'), { force: true }),
    trace: /缺少脚本/,
  },
];

const bad = [];
const softWarn = [];
console.log(`两侧判定对照：bash=${shCmd} / PowerShell=${psCmd}`);
for (const f of fixtures) {
  copyTree();
  f.mutate();
  const a = runSh();
  const b = runPs();
  const okA = a.code !== 0 ? 1 : 0;
  const okB = b.code !== 0 ? 1 : 0;
  const same = okA === okB && okA === f.expect;
  const tag = same ? '[OK]' : '[FAIL]';
  console.log(`${tag} ${f.name} → .sh 退出码 ${a.code}（${okA ? '拦' : '放'}）/ .ps1 退出码 ${b.code}（${okB ? '拦' : '放'}），期望${f.expect ? '都拦' : '都放'}`);
  if (!same) {
    bad.push(f.name);
    for (const [label, r] of [['.sh', a], ['.ps1', b]]) {
      const lines = r.out.trim().split('\n').slice(0, 6).map((l) => '       ' + l).join('\n');
      console.log(`    ${label} 输出前 6 行：\n${lines}`);
    }
  } else if (f.trace && !(f.trace.test(a.out) && f.trace.test(b.out))) {
    // 文案漂移只提示：它说明两侧报的是不同的错，值得看一眼，但不该阻断发布
    softWarn.push(`${f.name}：两侧没有打出同一个关键词 ${f.trace}`);
  }
}
dropTmp();

for (const w of softWarn) console.log(`[WARN] ${w}`);
if (bad.length) {
  console.log(`\n[FAIL] 两侧判定不一致：${bad.join('；')} —— 同一份错一边拦一边放行，说明有一侧的实现漏了。`);
  process.exit(1);
}
console.log(`\n[ OK ] 两侧判定一致：${fixtures.length} 个夹具，.sh 与 .ps1 结论相同。`);
