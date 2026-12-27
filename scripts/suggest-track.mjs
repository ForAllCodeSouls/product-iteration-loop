#!/usr/bin/env node
/**
 * suggest-track.mjs — 跨模型建议台账工具（零依赖，Node >= 18）
 *
 * 用途：别的模型发现本技能的缺口时提建议 → 用户转给维护者 → 维护者升级 → 台账回填；
 *      下次任何模型使用前先 --check，仍未落地就再次提醒用户。
 *
 * 用法：
 *   node scripts/suggest-track.mjs --list
 *   node scripts/suggest-track.mjs --check [--json] [--quiet] [--force]
 *   node scripts/suggest-track.mjs --add --from-file sug.txt
 *   node scripts/suggest-track.mjs --done S-0007 --version 1.12.1
 *   node scripts/suggest-track.mjs --reject S-0008 --why "与零依赖约束冲突"
 *
 * 退出码：--check 有未落地 10；全部落地/无 pending 0；参数或文件错误 1。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(HERE, '..');
const LEDGER = path.join(SKILL_ROOT, 'references', 'pending-suggestions.md');
const NAG = path.join(SKILL_ROOT, '_state', 'suggest-nag.json');
const NAG_TTL_MS = 24 * 3600 * 1000;

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : '';
};

function die(msg) {
  console.error('[ERR] ' + msg);
  process.exit(1);
}

if (has('--help') || has('-h') || argv.length === 0) {
  console.log(`suggest-track.mjs — 跨模型建议台账
  --list                              列出全部条目
  --check [--json] [--quiet] [--force] 核验 pending 的判定串（有未落地退出 10）
  --add --from-file <file>            登记新建议（PIL-SUGGESTION 块）
  --done <ID> --version <x.y.z>       标记已落地
  --reject <ID> --why <原因>          标记不采纳`);
  process.exit(0);
}

if (!fs.existsSync(LEDGER)) die('未找到台账：' + LEDGER);

// ---------- 解析台账 ----------
function parseLedger(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^###\s+(S-\d{4})\s*·\s*(\w+)\s*$/);
    if (m) {
      if (cur) blocks.push(cur);
      cur = { id: m[1], status: m[2], startLine: blocks.length, fields: {}, content: [], raw: [line] };
      continue;
    }
    if (!cur) continue;
    cur.raw.push(line);
    const fm = line.match(/^-\s*([^：:]+)[：:]\s*(.*)$/);
    if (fm) {
      cur.fields[fm[1].trim()] = fm[2].trim();
      cur.lastKey = fm[1].trim();
    } else if (line.startsWith('  ') && cur.lastKey) {
      cur.content.push(line.trim());
    }
  }
  if (cur) blocks.push(cur);
  for (const b of blocks) {
    // 状态以字段行为准（标题行只作视觉），两者不一致时字段行胜出
    if (b.fields['状态']) b.status = b.fields['状态'].trim();
    b.source = b.fields['来源'] || '';
    b.target = b.fields['目标'] || '';
    b.must = (b.fields['判定串'] || '').split('|').map((s) => s.trim()).filter(Boolean);
    b.doneVersion = b.fields['落实'] || '';
    b.note = b.fields['内容'] || b.content.join(' ');
  }
  return blocks;
}

const ledgerText = fs.readFileSync(LEDGER, 'utf8');
const blocks = parseLedger(ledgerText);

// ---------- 判定串核验 ----------
function sliceSection(text, section) {
  if (!section) return text;
  const esc = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^#{2,4}\\s*' + esc + '\\s*$', 'm');
  const m = text.match(re);
  if (!m) return null;
  // 用目标标题的级别再找同级或更高级标题，否则 h3 会把 h2 章节过早截断
  const level = (m[0].match(/^#+/) || ['##'])[0].length;
  const start = m.index + m[0].length;
  const rest = text.slice(start);
  const next = rest.search(new RegExp('^#{1,' + level + '}\\s', 'm'));
  return next === -1 ? rest : rest.slice(0, next);
}

function checkOne(b) {
  const targets = b.target
    .split(/[+；;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const missing = [];
  const notes = [];
  for (const must of b.must) {
    let hit = false;
    for (const t of targets.length ? targets : [b.target]) {
      const [file, section] = t.split('#');
      const p = path.join(SKILL_ROOT, file.trim());
      if (!fs.existsSync(p)) {
        notes.push('目标文件不存在: ' + file.trim());
        continue;
      }
      const text = fs.readFileSync(p, 'utf8');
      const scope = sliceSection(text, section && section.trim());
      if (scope === null) {
        notes.push('章节锚点未找到，按全文搜: ' + t);
        if (text.includes(must)) hit = true;
      } else if (scope.includes(must)) {
        hit = true;
      }
      if (hit) break;
    }
    if (!hit) missing.push(must);
  }
  return { id: b.id, status: b.status, must: b.must, missing, notes, target: b.target };
}

function loadNag() {
  try {
    return JSON.parse(fs.readFileSync(NAG, 'utf8'));
  } catch {
    return {};
  }
}
function saveNag(o) {
  try {
    fs.mkdirSync(path.dirname(NAG), { recursive: true });
    fs.writeFileSync(NAG, JSON.stringify(o, null, 2) + '\n');
  } catch {
    /* 状态文件写不了不影响判定 */
  }
}

// ---------- 子命令 ----------
if (has('--list')) {
  if (!blocks.length) console.log('台账为空。');
  for (const b of blocks) {
    const mark = b.status === 'done' ? '[OK  ]' : b.status === 'pending' ? '[WAIT]' : '[SKIP]';
    console.log(`${mark} ${b.id} ${b.status.padEnd(9)} ${b.target}${b.doneVersion ? '  -> ' + b.doneVersion : ''}`);
    if (b.status === 'pending') console.log(`        判定串: ${b.must.join(' | ') || '(空，无法核验)'}`);
  }
  process.exit(0);
}

if (has('--check')) {
  const pending = blocks.filter((b) => b.status === 'pending');
  const results = pending.map(checkOne);
  const notLanded = results.filter((r) => r.missing.length > 0);
  const alreadyIn = results.filter((r) => r.missing.length === 0);

  if (has('--json')) {
    console.log(JSON.stringify({ total: blocks.length, pending: pending.length, results }, null, 2));
  } else if (!has('--quiet')) {
    if (!pending.length) console.log('[OK] 台账无 pending 条目。');
    for (const r of alreadyIn) console.log(`[OK  ] ${r.id} 判定串全中 —— 正文已含，请维护者标记 done（${r.target}）`);
    for (const r of notLanded) console.log(`[MISS] ${r.id} 缺: ${r.missing.join(' | ')}  （${r.target}）`);
    for (const r of results) for (const n of r.notes) console.log(`[WARN] ${r.id} ${n}`);
  }

  if (notLanded.length) {
    const nag = loadNag();
    const now = Date.now();
    const fresh = has('--force')
      ? notLanded
      : notLanded.filter((r) => !nag[r.id] || now - nag[r.id] > NAG_TTL_MS);
    if (fresh.length && !has('--quiet') && !has('--json')) {
      console.log('');
      console.log('=== PIL-REMIND ===');
      for (const r of fresh) {
        const b = blocks.find((x) => x.id === r.id);
        console.log(`${r.id} 仍未落地（判定串缺：${r.missing.join(' | ')}）`);
        console.log(`原建议（提出于 ${b.source}）：${b.note}`);
        console.log('>>> 请把上面这段再发给维护者，否则这条改进等于没提。');
        console.log('');
      }
      console.log('=== END ===');
      for (const r of fresh) nag[r.id] = now;
      saveNag(nag);
    }
    process.exit(10);
  }
  process.exit(0);
}

if (has('--add')) {
  const fromFile = val('--from-file');
  if (!fromFile) die('--add 需要 --from-file <文件>（PIL-SUGGESTION 块）');
  if (!fs.existsSync(fromFile)) die('文件不存在：' + fromFile);
  const blockText = fs.readFileSync(fromFile, 'utf8');
  if (!/PIL-SUGGESTION/i.test(blockText)) die('内容里找不到 PIL-SUGGESTION 块');
  const get = (k) => {
    const m = blockText.match(new RegExp('^\\s*' + k + '\\s*:\\s*(.+)$', 'mi'));
    return m ? m[1].trim() : '';
  };
  const must = get('must');
  const change = get('change');
  const target = get('target');
  if (!must || !target || !change) die('建议块缺必填字段：target / must / change');
  let next = 1;
  for (const b of blocks) next = Math.max(next, parseInt(b.id.slice(2), 10) + 1);
  const id = 'S-' + String(next).padStart(4, '0');
  const entry = [
    '',
    `### ${id} · pending`,
    `- 来源：${get('from') || 'unknown'} / ${get('date') || new Date().toISOString().slice(0, 10)}`,
    `- 目标：${target}`,
    `- 判定串：${must}`,
    `- 状态：pending`,
    `- 落实：-`,
    `- 内容：${change}`,
    '',
  ].join('\n');
  fs.appendFileSync(LEDGER, entry, 'utf8');
  console.log(`[ADD] ${id} 已登记为 pending。落实后跑 --done ${id} --version <x.y.z>`);
  process.exit(0);
}

function rewriteBlock(id, mutate) {
  const lines = fs.readFileSync(LEDGER, 'utf8').split(/\r?\n/);
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('### ' + id + ' ')) start = i;
    else if (start >= 0 && lines[i].startsWith('### ') && i > start) {
      end = i;
      break;
    }
  }
  if (start < 0) die('台账里没有 ' + id);
  const seg = lines.slice(start, end);
  const out = mutate(seg);
  lines.splice(start, end - start, ...out);
  fs.writeFileSync(LEDGER, lines.join('\n'), 'utf8');
}

if (has('--done')) {
  const id = val('--done');
  const ver = val('--version');
  if (!id || !ver) die('--done 需要 <ID> 和 --version <x.y.z>');
  rewriteBlock(id, (seg) => {
    const res = [seg[0].replace(/·\s*\w+\s*$/, '· done')];
    let verSet = false;
    for (const line of seg.slice(1)) {
      if (/^-\s*状态[：:]/.test(line)) {
        res.push('- 状态：done');
        continue;
      }
      if (/^-\s*落实[：:]/.test(line)) {
        res.push('- 落实：' + ver);
        verSet = true;
        continue;
      }
      res.push(line);
    }
    if (!verSet) res.push('- 落实：' + ver);
    return res;
  });
  console.log(`[DONE] ${id} -> done (${ver})`);
  process.exit(0);
}

if (has('--reject')) {
  const id = val('--reject');
  const why = val('--why');
  if (!id || !why) die('--reject 需要 <ID> 和 --why <原因>');
  rewriteBlock(id, (seg) => {
    const res = [seg[0].replace(/·\s*\w+\s*$/, '· rejected')];
    let noteSet = false;
    for (const line of seg.slice(1)) {
      if (/^-\s*状态[：:]/.test(line)) {
        res.push('- 状态：rejected');
        continue;
      }
      if (/^-\s*落实[：:]/.test(line)) {
        res.push('- 落实：不采纳 — ' + why);
        noteSet = true;
        continue;
      }
      res.push(line);
    }
    if (!noteSet) res.push('- 落实：不采纳 — ' + why);
    return res;
  });
  console.log(`[REJECT] ${id} 已标记不采纳`);
  process.exit(0);
}

die('未知参数，跑 --help 看用法');
