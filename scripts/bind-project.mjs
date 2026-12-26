#!/usr/bin/env node
/**
 * 项目绑定：让「已经在用本技能」这件事跨会话不丢失（零依赖，Node >= 21）
 *
 * 用法：
 *   node scripts/bind-project.mjs [--dir <项目根>] [--check] [--json] [--force]
 * 选项：
 *   --dir <path>   项目根目录，默认当前工作目录
 *   --check        只读检查：已绑定退出码 0，未绑定退出码 1（供 CI / 门禁使用）
 *   --json         结构化输出
 *   --force        已绑定也重写托管区块（版本升级后刷新说明时用）
 *
 * 干两件事（都是幂等的）：
 *   1. 在项目根 `.pil-state.json` 写入绑定事实（技能版本、绑定时间、根路径）——
 *      机器读，供第 0 步自检判断「这个项目已经在用本技能」。
 *   2. 在 `AGENTS.md` 写一段托管区块（begin/end 标记包住，可反复执行不会重复追加）——
 *      人读，也供任何 Agent 进入项目时第一时间看到「必须按本技能闭环推进」。
 *
 * 不绑定就别假装绑定：没有显式调用，绝不往用户仓库写任何文件。
 */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const STATE_NAME = '.pil-state.json';
const AGENTS_NAME = 'AGENTS.md';
const BEGIN = '<!-- product-iteration-loop:begin (managed, do not edit by hand) -->';
const END = '<!-- product-iteration-loop:end -->';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const flag = (k) => argv.includes('--' + k);
const asJson = flag('json');
const checkOnly = flag('check');
const force = flag('force');

const VRE = /当前版本[：:]\s*(\d+\.\d+\.\d+)/;
function skillVersion() {
  try { const m = readFileSync(join(ROOT, 'SKILL.md'), 'utf8').match(VRE); return m ? m[1] : 'unknown'; } catch { return 'unknown'; }
}

const start = resolve(opt('dir', process.cwd()));

/** 向上最多 4 层找已有绑定，避免同一仓库出现多份 state */
function findBound(from) {
  let cur = from;
  for (let i = 0; i < 5; i++) {
    const p = join(cur, STATE_NAME);
    try {
      if (existsSync(p) && statSync(p).isFile()) {
        let st = {};
        try { st = JSON.parse(readFileSync(p, 'utf8')); } catch { /* 坏 JSON 也当作已绑定，后面会被重写 */ }
        return { dir: cur, path: p, state: st };
      }
    } catch { /* 权限问题忽略 */ }
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

const found = findBound(start);

if (checkOnly) {
  const out = found
    ? { bound: true, dir: found.dir, state: found.state, skillVersion: skillVersion() }
    : { bound: false, checkedFrom: start, skillVersion: skillVersion() };
  if (asJson) console.log(JSON.stringify(out, null, 2));
  else if (found) console.log(`[BIND] bound   ${found.state.version ? 'v' + found.state.version + '  ' : ''}root=${found.dir}  bound_at=${found.state.bound_at || '未知'}`);
  else console.log(`[BIND] unbound  ${start} 及其上 4 层都没有 ${STATE_NAME}`);
  process.exit(found ? 0 : 1);
}

// ---------- 写入 ----------
const target = found ? found.dir : start;
const version = skillVersion();
const now = new Date().toISOString();

const state = {
  skill: 'product-iteration-loop',
  version,
  root: target,
  bound_at: (found && found.state.bound_at) || now,
  updated_at: now,
};
writeFileSync(join(target, STATE_NAME), JSON.stringify(state, null, 2) + '\n');

const block = [
  BEGIN,
  '## 本项目已绑定 product-iteration-loop',
  '',
  `- 绑定时间：${state.bound_at}　技能版本：v${version}`,
  '- **每轮开始先自检**：`bash scripts/audit-skill.sh --quick`（Windows 用 `scripts/audit-skill.ps1 -Quick`），再跑 `node scripts/check-update.mjs`（GitHub 不可达就跳过，不阻塞）。',
  '- **改动一律按闭环推进**：改代码 → 真实验证 → 交付 → 沉淀；交付必须带修改清单、风险、验证证据和回滚方式。',
  '- **不许跳步**：不能只凭判断宣称修好；UI 改动要有真机/多视口截图；接口与上线批次要先过安全体检。',
  '- 门禁细节见技能目录的 `SKILL.md` 与 `references/`；绑定信息见本目录 `.pil-state.json`。',
  END,
].join('\n');

const agentsPath = join(target, AGENTS_NAME);
const agentsExisted = existsSync(agentsPath);
let agents = agentsExisted ? readFileSync(agentsPath, 'utf8') : '';
const re = new RegExp(BEGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
let action;
if (re.test(agents)) {
  if (!force && found && found.state.version === version) { action = 'unchanged'; }
  else { agents = agents.replace(re, block); action = 'refreshed'; }
} else {
  const head = agents.trim() ? agents.replace(/\s*$/, '\n\n') : '# AGENTS\n\n';
  agents = head + block + '\n';
  action = agentsExisted ? 'appended' : 'created';
}
if (action !== 'unchanged') writeFileSync(agentsPath, agents);

const result = { ok: true, dir: target, action, version, state: join(target, STATE_NAME), agents: agentsPath };
const actionText = { created: '随文件创建', appended: '追加到现有文件末尾', refreshed: '已刷新为当前版本', unchanged: '未改动（已是最新）' }[action] || action;
if (asJson) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`[BIND] ${action}  root=${target}  v${version}`);
  console.log(`[BIND] 已写 ${STATE_NAME}；AGENTS.md 托管区块 ${actionText}`);
  console.log('[NEXT] 之后任何会话进入本项目，先跑第 0 步自检即可继续按本技能推进');
}
