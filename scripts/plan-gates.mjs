#!/usr/bin/env node
// 改什么 → 跑哪几道门：给出最小测试集与耗时预算，避免「改一行文案也走全量」。
// 用法：
//   node scripts/plan-gates.mjs                 # 看未提交改动（git diff --name-only HEAD）
//   node scripts/plan-gates.mjs --staged        # 看已 add 的改动
//   node scripts/plan-gates.mjs --files a.md,scripts/x.mjs
//   node scripts/plan-gates.mjs --json          # 给脚本消费
//   node scripts/plan-gates.mjs --check         # 自证模式：拿一批夹具路径断言分级没被改松（CI 里跑）
// 退出码：0 正常（只是建议，不拦人）；1 拿不到改动清单（不是 git 仓库且没传 --files）；10 --check 发现分级被改松
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const argv = process.argv.slice(2);
const json = argv.includes('--json');
const check = argv.includes('--check');

function fromGit(staged) {
  const args = staged ? ['diff', '--name-only', '--cached'] : ['diff', '--name-only', 'HEAD'];
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

let files = [];
const fi = argv.indexOf('--files');
if (fi >= 0 && argv[fi + 1]) files = argv[fi + 1].split(',').map((s) => s.trim()).filter(Boolean);
else files = fromGit(argv.includes('--staged'));
if (!files) {
  // 自证模式不依赖改动清单：装到别处（没有 .git）时它也要能跑，
  // 否则 CI 能验、用户手里的副本一跑就报错退出——这正是 1.31.50 装完就踩到的坑。
  if (check) files = [];
  else {
    console.error('[FAIL] 读不到改动清单（不是 git 仓库？），用 --files 显式给一份。');
    process.exit(1);
  }
}

// 分级只看「这道门能不能发现这类错」，不看改动大小。
const TIERS = {
  A: {
    name: '全量',
    why: '动的是门禁、发布链或脚本本身，错会静默放行，只能全量验',
    cmds: ['node --check <改到的 .mjs>', 'node scripts/gate-coverage.mjs', 'node scripts/gate-selftest.mjs', 'node scripts/healthcheck.mjs --quick（跑两次：首次升版本会红于体检记录）'],
    sec: { linux: 120, win: 210 },
  },
  B: {
    name: '结构',
    why: '改的是正文、登记表、文档，结构一致性要验，但门禁逻辑没动',
    cmds: ['node scripts/gate-coverage.mjs', 'node scripts/check-registry.mjs', 'powershell -File scripts/audit-skill.ps1 -Quick'],
    sec: { linux: 10, win: 8 },
  },
  C: {
    name: '文案',
    why: '只改了说明文字，审计一轮就够',
    cmds: ['powershell -File scripts/audit-skill.ps1 -Quick（云主机 bash scripts/audit-skill.sh --quick）'],
    sec: { linux: 4, win: 5 },
  },
};

function classify(f) {
  const p = f.replace(/\\/g, '/');
  if (/^(scripts\/|\.github\/|install\.ps1$|update\.ps1$|\.gitattributes$)/.test(p)) return ['A', '门禁/发布链本体'];
  if (/^(SKILL\.md$|versions\.json$|CHANGELOG\.md$|README\.md$|references\/)/.test(p)) return ['B', '正文/登记表/文档'];
  // docs/ 里也可能躺图片、安装包、压测数据：只有纯文本才算「文档」，别按目录名一律放行
  if (/^docs\//.test(p)) return /\.(md|json|css|txt)$/.test(p) ? ['B', '文档'] : ['A', 'docs 里的非文本文件'];
  if (/\.(md|css)$/.test(p)) return ['C', '说明文字'];
  // fail-safe: unknown path counts as tier A —— 新类型的文件没人给它定分级，就当它能让门禁失效
  return ['A', '没见过的路径，按全量算'];
}

// 三档耗时写死就只能靠回忆，实际机器上差一倍很常见（本机 210s / 云主机 120s）。
// 跑过一轮之后用 `--record A=92 C=6` 记下真值，存在 _state/gate-timing.json（本机产物，不进仓库），
// 下次建议里就用实测值；没有实测就退回内置默认值。
const TIMING_FILE = path.join(root, '_state', 'gate-timing.json');
function loadTiming() {
  try { return JSON.parse(fs.readFileSync(TIMING_FILE, 'utf8')) || {}; } catch { return {}; }
}
const ri = argv.indexOf('--record');
if (ri >= 0 && argv[ri + 1]) {
  const got = loadTiming();
  for (const kv of argv[ri + 1].split(',')) {
    const [k, v] = kv.split('=');
    const tier = (k || '').trim().toUpperCase();
    const sec = Number((v || '').trim());
    if (!TIERS[tier] || !Number.isFinite(sec) || sec <= 0) {
      console.error(`[FAIL] 记录格式不对：${kv}（用法 --record A=92,C=6）`);
      process.exit(1);
    }
    got[tier] = { sec, at: new Date().toISOString() };
  }
  fs.mkdirSync(path.dirname(TIMING_FILE), { recursive: true });
  fs.writeFileSync(TIMING_FILE, JSON.stringify(got, null, 2) + '\n');
  console.log('[OK] 已记录实测耗时：' + Object.keys(got).map((k) => `${k}=${got[k].sec}s`).join(', '));
  process.exit(0);
}
const measured = loadTiming();
const isWin = process.platform === 'win32';
const secOf = (tier) => {
  const m = measured[tier];
  if (m && Number.isFinite(m.sec)) return m.sec;
  return isWin ? TIERS[tier].sec.win : TIERS[tier].sec.linux;
};
const secSrc = (tier) => (measured[tier] ? '实测' : '默认');

const ORDER = ['C', 'B', 'A'];

// --check：分级器自己也要被验，否则「把 scripts/ 判成文案档」这种改动本机全绿、只在省了测试时才疼。
// 用例写死成路径 + 期望档位，跑一遍比对；任何一条不符就退出 10。
if (check) {
  const CASES = [
    ['scripts/gate-coverage.mjs', 'A'], ['scripts/plan-gates.mjs', 'A'],
    ['install.ps1', 'A'], ['update.ps1', 'A'], ['.gitattributes', 'A'],
    ['.github/workflows/ci.yml', 'A'], ['scripts/vp-fixtures/a.sh', 'A'],
    ['docs/setup.bin', 'A'], ['tools/whatever.py', 'A'],
    ['SKILL.md', 'B'], ['versions.json', 'B'], ['CHANGELOG.md', 'B'],
    ['references/file-map.md', 'B'], ['docs/testing.md', 'B'],
    ['notes.md', 'C'], ['references/apple-style.css', 'B'],
  ];
  // 夹具表跟着目录走：references/ 新加一篇就必须能判成 B、scripts/ 新加一个就必须是 A。
  // 只靠手工维护夹具表，新文件永远没人给它写夹具——「改了源码被降成文案档」这种回归，
  // 要等到真的省掉测试那天才疼。
  const AUTO_DIRS = ['references', 'scripts', 'scripts/vp-fixtures'];
  const seen = new Set(CASES.map(([f]) => f));
  const auto = [];
  const scan = (rel, want, re) => {
    let ents = [];
    try { ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { ents = []; }
    for (const e of ents) {
      if (e.isDirectory()) continue;
      if (re && !re.test(e.name)) continue;
      const f = rel + '/' + e.name;
      if (seen.has(f)) continue;
      seen.add(f);
      auto.push([f, want]);
    }
  };
  if (AUTO_DIRS.includes('references')) scan('references', 'B');
  if (AUTO_DIRS.includes('scripts')) scan('scripts', 'A', /\.(mjs|sh|ps1)$/);
  if (AUTO_DIRS.includes('scripts/vp-fixtures')) scan('scripts/vp-fixtures', 'A');
  const CASES_ALL = CASES.concat(auto);
  if (!auto.length) {
    console.log('[FAIL] 分级器没跟着目录自动扩充夹具（AUTO_DIRS 空了？）：新文件会没有夹具可判');
    process.exit(10);
  }
  const bad = [];
  for (const [f, want] of CASES_ALL) {
    const [got] = classify(f);
    if (got !== want) bad.push(`${f}：期望 ${want}，实际 ${got}`);
  }
  if (bad.length) {
    console.log('[FAIL] 分级器把改动判轻了（等于悄悄省掉测试）：');
    for (const b of bad) console.log('  ' + b);
    process.exit(10);
  }
  console.log(`[ OK ] 分级器自证通过：${CASES_ALL.length} 条夹具（手写 ${CASES.length} + 目录自动 ${auto.length}），门禁类路径一律全量档，未知路径不降级。`);
  process.exit(0);
}

const rows = files.map((f) => {
  const [t, why] = classify(f);
  return { file: f, tier: t, why };
});
const top = rows.reduce((acc, r) => (ORDER.indexOf(r.tier) > ORDER.indexOf(acc) ? r.tier : acc), 'C');
const t = TIERS[top];

if (json) {
  console.log(JSON.stringify({ tier: top, name: t.name, files: rows, cmds: t.cmds, seconds: secOf(top), secondsSource: secSrc(top) }, null, 2));
  process.exit(0);
}

console.log(`改动 ${rows.length} 个文件 → 测试档位 ${top}（${t.name}）：${t.why}`);
for (const r of rows) console.log(`  [${r.tier}] ${r.file} — ${r.why}`);
console.log(`\n跑这些（约 ${secOf(top)}s，${secSrc(top)}）：`);
for (const c of t.cmds) console.log('  ' + c);
if (top !== 'A') console.log(`\n全量档约 ${secOf('A')}s（外加 CI 等 3-5 分钟）。发布前一律走全量，本建议只管中间迭代。实测过就用 node scripts/plan-gates.mjs --record A=92,C=6 记下来。`);
if (!fs.existsSync(path.join(root, 'SKILL.md'))) console.log('\n[WARN] 不在技能根目录，命令请按实际路径调整。');
