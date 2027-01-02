#!/usr/bin/env node
// 门禁基线守护：审计校验清单与自检用例「只增不减」。
// 起因：审计脚本和 gate-selftest 都是我自己在改，删掉一条校验、删掉一个用例都不会报错——门禁悄悄变松也没人知道。
// 做法：两份审计脚本各自声明一份校验清单（.ps1 的 $checkIds / .sh 的 $CHECK_IDS），这里做三件事：
//   1) 两份清单必须完全一致（跨平台同一套判定，别只改一边）；
//   2) 与 references/gate-registry.md 登记的清单比对（少了 = 门禁削弱 = FAIL，多了 = 忘了登记 = WARN）；
//   3) 自检用例数不得低于基线。
// 只读源文件、不启动子进程，所以 Windows 上也能校验 sh 那一侧。
// 退出码：0 正常；1 门禁被削弱或清单不一致。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// .ps1：$checkIds = @('a', 'b', ...)
function ps1Ids() {
  const m = read('scripts/audit-skill.ps1').match(/\$checkIds\s*=\s*@\(([\s\S]*?)\)/);
  if (!m) return null;
  return [...m[1].matchAll(/'([a-z0-9-]+)'/g)].map((x) => x[1]);
}
// .sh：CHECK_IDS="a b c"
function shIds() {
  const m = read('scripts/audit-skill.sh').match(/^CHECK_IDS="([^"]+)"/m);
  if (!m) return null;
  return m[1].trim().split(/\s+/).filter(Boolean);
}
// 登记表：- audit-checks: a, b, c
function regIds() {
  const m = read('references/gate-registry.md').match(/^-\s*audit-checks:\s*(.+)$/m);
  if (!m) return null;
  return m[1].split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
}
function regNumber(key) {
  const m = read('references/gate-registry.md').match(new RegExp('-\\s*' + key + ':\\s*(\\d+)'));
  return m ? Number(m[1]) : null;
}

const problems = [];
const warns = [];

const a = ps1Ids();
const b = shIds();
const r = regIds();
if (!a) problems.push('audit-skill.ps1 里找不到 $checkIds 清单');
if (!b) problems.push('audit-skill.sh 里找不到 CHECK_IDS 清单');
if (!r) problems.push('references/gate-registry.md 里找不到 `- audit-checks:` 登记行');

if (a && b) {
  const onlyPs1 = a.filter((x) => !b.includes(x));
  const onlySh = b.filter((x) => !a.includes(x));
  if (onlyPs1.length || onlySh.length) {
    problems.push(`两份审计脚本的校验清单不一致：只在 .ps1（${onlyPs1.join(', ') || '无'}），只在 .sh（${onlySh.join(', ') || '无'}）`);
  } else {
    console.log(`[OK] 两份审计脚本校验清单一致：${a.length} 条`);
  }
}

if (b && r) {
  const missing = r.filter((x) => !b.includes(x));
  const added = b.filter((x) => !r.includes(x));
  if (missing.length) problems.push(`门禁被削弱：登记在案但脚本里已不存在——${missing.join(', ')}`);
  if (added.length) warns.push(`新增校验未登记：${added.join(', ')}——把 gate-registry.md 的 audit-checks 行补上，写进 CHANGELOG`);
  if (!missing.length) console.log(`[OK] 已登记 ${r.length} 条校验，脚本里都在`);
}

const casesNow = (read('scripts/gate-selftest.mjs').match(/^addCase\(/gm) || []).length;
const casesBase = regNumber('gate-cases');
if (casesBase === null) problems.push('gate-registry.md 里找不到 `- gate-cases:` 基线');
else if (casesNow < casesBase) problems.push(`自检用例被删：实际 ${casesNow} < 基线 ${casesBase}`);
else if (casesNow > casesBase) warns.push(`自检用例新增到 ${casesNow} 条（基线 ${casesBase}）——把基线改大并写进 CHANGELOG`);
else console.log(`[OK] 自检用例 ${casesNow} 条，与基线一致`);

// 行尾 CR 巡检：只管 .sh。bash 见到行尾 CR 会把它当成命令的一部分，直接 syntax error，
// 而 Windows 上改文件极容易带进 CRLF（本轮真踩到：一处替换写回带了 CRLF，云主机 bash 直接
// syntax error，9 条自检用例却全绿）。.md/.mjs/.ps1 容忍 CRLF，不做这条，免得天天误报。
const crFiles = [];
const walk = (rel) => {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return;
  if (fs.statSync(p).isDirectory()) {
    for (const e of fs.readdirSync(p)) walk(path.join(rel, e));
    return;
  }
  if (!rel.endsWith('.sh')) return;
  if (fs.readFileSync(p, 'utf8').includes('\r')) crFiles.push(rel.split(path.sep).join('/'));
};
walk('scripts');
if (crFiles.length) problems.push(`.sh 行尾混入 CR（bash 会直接 syntax error）：${crFiles.join(', ')}`);
else console.log('[OK] .sh 行尾全是 LF，没有混进 CR');

// 继承块串味巡检：.sh 里用 `python3 - <<'PYEOF'` 嵌 Python，Windows 上跑不了 bash，
// 把 shell 语句插到 PYEOF 之前（写进 Python 里）本机完全看不出来，要到云主机才 syntax error。
// 本轮真踩到：收尾的 printf 汇总被插进 Python 块，云主机 `SyntaxError: invalid syntax`。
// 判定：heredoc 内部出现以 shell 关键字开头的行 → FAIL。
{
  const sh = read('scripts/audit-skill.sh').split('\n');
  let inBlock = null;
  const bleed = [];
  sh.forEach((line, i) => {
    const open = line.match(/<<'([A-Z_]+)'/);
    if (open && !inBlock) {
      inBlock = open[1];
      return;
    }
    if (inBlock) {
      if (line.trim() === inBlock) {
        inBlock = null;
        return;
      }
      // 只认 Python 里绝不可能出现的 shell 形态，避免把 Python 自己的 if/for 当误报
      if (/^\s*(if\s+\[|fi\s*$|done\s*$|esac\s*$|printf\s+['"]|[A-Za-z_]\w*=\$\()|;\s*then\s*$|^\s*`/.test(line)) {
        bleed.push(`${i + 1}: ${line.trim().slice(0, 40)}`);
      }
    }
  });
  if (inBlock) problems.push(`.sh 的 heredoc <<'${inBlock}' 没有闭合`);
  else if (bleed.length) problems.push(`shell 语句被插进了 .sh 的 heredoc（云主机 bash 会 syntax error）：${bleed.join(' | ')}`);
  else console.log('[OK] .sh 的 heredoc 块内没有混进 shell 语句');
}


// 拼接漏换行巡检：往 heredoc 里的 Python 追加整块代码时，片段末尾若没带换行，
// 就会和原来的下一行粘成一行（`ver_bad = True    allow_root_q = (...)`）。
// Windows 没有 bash/python，本机所有门禁都看不见，要到云主机 bash 才 SyntaxError。
// 判定：Python 语句中间夹着三个以上空格又接一个赋值 —— 正常代码不会这么写。
{
  const sh = read('scripts/audit-skill.sh').split('\n');
  let inBlock = null;
  const glued = [];
  sh.forEach((line, i) => {
    const open = line.match(/<<'([A-Z_]+)'/);
    if (open && !inBlock) {
      inBlock = open[1];
      return;
    }
    if (inBlock) {
      if (line.trim() === inBlock) {
        inBlock = null;
        return;
      }
      if (/(?:True|False|\)|\])\s{3,}[a-z_]\w*\s*=\s*/.test(line)) glued.push(`${i + 1}: ${line.trim().slice(0, 40)}`);
      // 同类第二种形态：`)` 后紧跟小写标识符，中间连空格都没有（`...health.json')if os.path.exists(hjp)`）
      else if (/\)[a-z_]\w*\s*(?:=|\()/.test(line)) glued.push(`${i + 1}: ${line.trim().slice(0, 40)}`);
    }
  });
  if (glued.length) problems.push(`.sh 的 heredoc 里有粘连行（拼接片段漏了尾换行，云主机会 SyntaxError）：${glued.join(' | ')}`);
  else console.log('[OK] .sh 的 heredoc 里没有粘连行');
}

// 编码守护：BOM 与行尾。
// 这一条是给「中文文件被写坏」这个反复出现的坑装的保险：.ps1 少 BOM 又含中文 → PowerShell 5.1 按 GBK 读，
// 中文变乱码再写回，整份脚本语法崩（真踩过两次大事故）；.sh 多 BOM → `#!/bin/bash` 失效。
// 这两种错本机都跑不出来（Windows 没 bash、ps1 崩了才看得见），只能靠静态体检。
// 判定：含非 ASCII 的 .ps1 必须带 BOM（纯 ASCII 的 .ps1 不强制，但一旦加了中文就会在这里被拦）；
// 其余文本文件一律不许带 BOM。
{
  const TEXT = new Set(['.ps1', '.sh', '.mjs', '.js', '.json', '.md', '.css', '.yml', '.yaml', '.txt']);
  const SKIP = new Set(['.git', 'node_modules', '_state', '_archive', 'sec-report']);
  const noBom = [];
  const extraBom = [];
  let ps1Checked = 0;
  const walkAll = (rel) => {
    const abs = path.join(root, rel);
    let st;
    try { st = fs.statSync(abs); } catch { return; }
    if (st.isDirectory()) {
      if (SKIP.has(path.basename(rel))) return;
      for (const e of fs.readdirSync(abs)) walkAll(path.join(rel, e));
      return;
    }
    const ext = path.extname(rel).toLowerCase();
    if (!TEXT.has(ext)) return;
    const buf = fs.readFileSync(abs);
    const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
    const body = hasBom ? buf.subarray(3) : buf;
    const nonAscii = body.some((c) => c >= 0x80);
    const show = rel.split(path.sep).join('/');
    if (ext === '.ps1') {
      ps1Checked++;
      if (nonAscii && !hasBom) noBom.push(show);
    } else if (hasBom) extraBom.push(show);
  };
  walkAll('.');
  if (noBom.length) problems.push(`.ps1 含中文却没有 UTF8 BOM（PowerShell 5.1 会按 GBK 读成乱码并崩）：${noBom.join(', ')}`);
  if (extraBom.length) problems.push(`不该带 BOM 的文本文件带了 BOM（.sh 会让 shebang 失效）：${extraBom.join(', ')}`);
  // 1.31.44：update.ps1 被一次补丁混进了 238 个 CRLF（原本全 LF）。两个发布脚本刻意写成全文 ASCII + 无 BOM，
  // 行尾也必须统一，否则每次 diff 都是整文件重写，看不出真改了什么。
  const crInRelease = [];
  for (const rel of ['install.ps1', 'update.ps1']) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    if (fs.readFileSync(abs, 'utf8').includes('\r')) crInRelease.push(rel);
  }
  if (crInRelease.length) problems.push(`发布脚本必须纯 LF，这些含 CRLF：${crInRelease.join(", ")}`);
  // 1.31.54：只守两个发布脚本不够——这次给 audit-skill.ps1 打补丁混进了 CRLF，
  // 提交时 git 悄悄归一化、本机门禁全绿，别处检出又是另一份行尾。脚本目录一并守住
  // （vp-fixtures 例外：那里故意放了带 CR 的样本，用来验证别的检查）。
  const crElsewhere = [];
  for (const dir of ['', 'scripts']) {
    for (const f of fs.readdirSync(path.join(root, dir))) {
      if (!/\.(ps1|sh|mjs)$/i.test(f)) continue;
      const rel = dir ? dir + '/' + f : f;
      if (fs.readFileSync(path.join(root, rel), 'utf8').includes('\r')) crElsewhere.push(rel);
    }
  }
  if (crElsewhere.length) problems.push(`脚本必须纯 LF（CRLF 会在提交时被静默归一化，本机看不出差异）：${crElsewhere.join(", ")}`);
  // 1.31.45 的教训：门禁要求「发布脚本纯 LF」，但 core.autocrlf 会在检出时改成 CRLF——
  // 规则必须写进仓库（.gitattributes eol=lf），否则换台机器检出就等于门禁假红。
  const ga = path.join(root, '.gitattributes');
  if (!fs.existsSync(ga)) problems.push("缺 .gitattributes：行尾规则没锁进仓库，别的机器检出会被 autocrlf 改成 CRLF（发布脚本 LF 门禁直接假红）");
  else if (!/eol=lf/i.test(fs.readFileSync(ga, 'utf8'))) problems.push('.gitattributes 没有 eol=lf：只写 text=auto 等于没锁行尾');
  else console.log('[OK] .gitattributes 把行尾锁成 LF（换机器检出不会被 autocrlf 改写）');
  // 只写 `* text=auto eol=lf` 不够：通配规则会连图片、压缩包一起当文本做行尾转换，直接损坏文件。
  // 这里要求已知二进制后缀显式 binary —— 加新资源类型时顺手补一行，比事后查出「下载的图打不开」便宜。
  // 1.31.48：固定白名单会漏。改成扫仓库里真实存在的后缀——凡是文本类之外的，
  // 都必须在 .gitattributes 里有 `*.ext binary`，以后加个 .wasm/.7z 也不会被悄悄当文本转换。
  if (fs.existsSync(ga)) {
    const gaBody = fs.readFileSync(ga, 'utf8');
    // 靠后缀白名单判断「哪些是二进制」会误伤：fixture 里的 .env/.map/.php 都是纯文本。
    // 直接看内容——含 NUL 字节、或前 8 KB 不是合法 UTF-8，就算二进制，再去要求 .gitattributes 声明。
    const seen = new Set();
    const isBinary = (abs) => {
      let buf;
      try { buf = fs.readFileSync(abs); } catch { return false; }
      // 注意：不能在 8 KB 处截断再解码——截在多字节字符中间会误判成「非法 UTF-8」，
      // 结果把纯文本的 .md 当成二进制。整文件解码，体积都很小，代价可以忽略。
      if (buf.subarray(0, 8192).includes(0)) return true;
      try { new TextDecoder('utf-8', { fatal: true }).decode(buf); return false; } catch { return true; }
    };
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['.git', '_state', '_archive', 'node_modules'].includes(ent.name)) continue;
        const abs = path.join(dir, ent.name);
        if (ent.isDirectory()) { walk(abs); continue; }
        const dot = ent.name.lastIndexOf('.');
        if (dot < 1) continue;
        const ext = ent.name.slice(dot + 1).toLowerCase();
        if (isBinary(abs)) seen.add(ext);
      }
    };
    walk(root);
    const binLost = [...seen].filter((e) => !new RegExp(`\\*\\.${e}\\s+binary`, "i").test(gaBody));
    if (binLost.length) problems.push(`.gitattributes 没把仓库里真实存在的二进制后缀标 binary：${binLost.join(", ")}（通配 eol 规则会把它们当文本转换，文件损坏）`);
    else console.log(`[OK] .gitattributes 覆盖了仓库里 ${seen.size} 种二进制后缀，不会被行尾规则损坏`);
  }
  if (!noBom.length && !extraBom.length) console.log(`[OK] 编码分工正确：${ps1Checked} 个 .ps1 该带 BOM 的都带了，其余文本无 BOM；发布脚本纯 LF`);
}

// 注释吞命令巡检：`.sh` 里把一行命令写到行尾 `#` 注释之后，shell 只会当注释丢掉，脚本照常「跑通」，
// 只是那句命令从来没执行过。本轮真踩到：给 `NEED_SCRIPTS=` 追加 `export PIL_NEED_SCRIPTS=...` 时两行
// 拼成了一行，export 落进注释里——结果 `--quick` 读不到清单，Linux 上「缺脚本」整条校验静默失效，
// Windows 侧全绿。判定：行内 `#` 之后出现 `export ` 这类命令词 → FAIL（正常注释不会这么写）。
{
  const hits = [];
  read('scripts/audit-skill.sh').split('\n').forEach((line, i) => {
    const h = line.indexOf('#');
    if (h < 0) return;
    const tail = line.slice(h + 1);
    if (/(^|\s)(export|set -|if |for |while |source|\.)\s/.test(tail) || /^\s*export\s/.test(tail)) {
      hits.push(`${i + 1}: ${line.trim().slice(0, 60)}`);
    }
  });
  if (hits.length) problems.push(`.sh 里有命令被写进行尾注释（那句命令从没执行过）：${hits.join(' | ')}`);
  else console.log('[OK] .sh 的行尾注释里没有吞掉命令');
}

// CI 两侧覆盖守护：`.sh` 与 `.ps1` 都得按同一套用例被验过。
// 具体是 CI 里两个 gate selftest 步骤各带一个 PIL_AUDIT_IMPL。谁哪天把其中一个步骤删了、或者只留一侧，
// 本机和云主机都不会报（它们各自只跑得动一侧），只有这里能看出「有一侧悄悄没人验了」。
{
  const ci = read('.github/workflows/ci.yml');
  const miss = [];
  for (const impl of ['sh', 'ps1']) {
    if (!ci.includes(`PIL_AUDIT_IMPL: ${impl}`)) miss.push(impl);
  }
  if (miss.length) problems.push(`CI 没有用 PIL_AUDIT_IMPL=${miss.join('/')} 跑整套自检用例（有一侧没人验了）`);
  else console.log('[OK] CI 两侧都跑了整套用例：sh 与 ps1 各跑同一套用例');
}

// 登记反向核对：磁盘上有什么，file-map.md 就必须有什么。
// 以前所有与 file-map 相关的校验都是「清单里的东西存不存在」（方向反的），
// 于是新加一个脚本忘了写一行、删了文件却留着旧行，全都查不出来。这里把方向倒过来。
{
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'check-registry.mjs')], { cwd: root, encoding: 'utf8' });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  if (r.error) problems.push(`调不起 check-registry.mjs：${r.error.message}`);
  else if (r.status !== 0) problems.push(`登记反向核对没过：${out.split('\n').filter((l) => l.includes('[FAIL]')).join('；')}`);
  else console.log(out.split('\n').filter((l) => l.includes('[OK]')).pop() || '[OK] 登记反向核对通过');
}

// 字符预算余量告警：预算 40000 是上限，但等到快撞线才想起来就晚了（这轮之前只剩 3.9k）。
// 余量掉到 4000 以下就 [WARN]，提醒该下沉段落；不 FAIL，避免正常增删字把人卡住。
{
  // PIL-NUM: budget=40000 margin-warn=4000  （机器核对：与 audit-skill.sh/.ps1 必须同值）
  const BUDGET = 40000;
  const chars = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8').length;
  const margin = BUDGET - chars;
  if (margin < 4000) warns.push(`SKILL.md 已用 ${chars}/${BUDGET} 字符，余量只有 ${margin} —— 该把成段细则下沉到 references 了`);
  else console.log(`[OK] 字符预算余量充足：${chars}/${BUDGET}（余 ${margin}）`);
}

// 数字型规矩三处对账：同一份规矩（字符预算、余量告警阈值……）在 .sh / .ps1 / .mjs 里各写一遍，
// 谁改了一处忘了另两处，就会出现「.sh 说余量 3000 告警、守护说 4000」这种两套口径。
// 做法：脚本里用 `PIL-NUM: key=值` 注释声明数字，本项按 key 汇总，值不一致直接拦。
// 这比从文档里抠数字可靠——注释是机器可读的锚点，不是散文。
{
  const files = fs.readdirSync(path.join(root, 'scripts')).filter((f) => /\.(mjs|sh|ps1)$/.test(f));
  const byKey = new Map();
  for (const f of files) {
    const body = fs.readFileSync(path.join(root, 'scripts', f), 'utf8');
    for (const line of body.split('\n')) {
      const m = line.match(/PIL-NUM:(.*)$/);
      if (!m) continue;
      for (const kv of m[1].matchAll(/([a-z][a-z0-9-]*)=(\d+)/g)) {
        const [, k, v] = kv;
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push({ f, v: Number(v) });
      }
    }
  }
  const drift = [];
  for (const [k, list] of byKey) {
    const vals = [...new Set(list.map((x) => x.v))];
    if (vals.length > 1) drift.push(`${k}：${list.map((x) => `${x.f}=${x.v}`).join(' / ')}`);
  }
  if (drift.length) problems.push(`同一数字规矩在不同脚本里不一致：${drift.join('；')}`);
  else if (byKey.size) {
    const desc = [...byKey].map(([k, l]) => `${k}=${l[0].v}（${l.length} 处）`).join('、');
    console.log(`[OK] 数字型规矩三处同值：${desc}`);
  } else warns.push('没有任何 PIL-NUM 数字标记，数字型规矩无法对账（预算/阈值这类值请用 PIL-NUM 声明）');
}

// 安装脚本的安全网不能被悄悄拆掉：install.ps1 是对外唯一入口，它一旦「先删后拷、出错不回滚」，
// 用户就会拿到半装好的技能（看着装上了，调某个脚本才发现缺）。三处锚点必须同时在。
{
  const p = path.join(root, 'install.ps1');
  if (!fs.existsSync(p)) problems.push('缺 install.ps1（对外唯一安装入口）');
  else {
    const body = fs.readFileSync(p, 'utf8');
    const anchors = [
      ['pre-flight', /pre-flight/],
      ['rollback snapshot', /rollback snapshot|CreateFromDirectory/],
      ['post-check', /post-check/],
      ['throw on bad package', /target left untouched/],
      // 1.31.35：回滚快照只增不减，_archive 会一直涨。清理必须在打新快照之前跑。
      // 锚点必须是**调用**而不是函数定义：只删调用、留下 function 声明时，裸 /Invoke-Prune/ 仍会命中。
      ['_archive 自动清理（打快照前调用）', /Invoke-Prune \$arch \$KeepSnapshots/],
      // 1.31.52：上限固定 200MB 时，剩 1GB 的盘和剩 200GB 的盘拿到同一个预算；
      // 按 LastWriteTime 排序则把「手拷进来的旧快照」当成最新，反而剪掉真最新那份。
      ['归档上限随磁盘剩余自适应', /Get-ArchiveCapMB/],
      ['快照按名字里的时间戳排序', /Get-SnapshotStamp/],
      ['剪枝结果报出实际上限与磁盘剩余', /disk free/],
      // 装到快满的盘上会半路失败，留下半份技能（比没装更坑）：打快照前必须先看剩余空间。
      ['装前检查磁盘剩余', /not enough disk space: /],
    ];
    const lost = anchors.filter(([, re]) => !re.test(body)).map(([n]) => n);
    if (lost.length) problems.push(`install.ps1 的安全网被拆了：缺 ${lost.join('、')}（半装比装失败更坑）`);
    // 拷贝清单必须含这两项：漏了它们就会留下旧版本号/旧 README（1.31.25 就是这样被抓到的）
    if (!/\$f in @\("SKILL\.md", "CHANGELOG\.md", "versions\.json", "README\.md"\)/.test(body)) {
      problems.push('install.ps1 的拷贝清单没含 versions.json + README.md（会留下旧版本号/旧 README）');
    }
    if (!lost.length) console.log('[OK] install.ps1 安全网齐全：pre-flight / 回滚快照 / post-check，拷贝清单含版本与 README');
  }
}

// 发布脚本不许「推完就装」：update.ps1 若不等 CI 结论，一个红的版本会直接落到本机成为"当前版本"。
// 这里钉住三处：按 head_sha 查 CI、失败必须中止安装、超时是否放行必须显式开关。
{
  const p = path.join(root, 'update.ps1');
  if (!fs.existsSync(p)) problems.push('缺 update.ps1（本地发布入口）');
  else {
    const body = fs.readFileSync(p, 'utf8');
    const need = [
      ['按 head_sha 查 CI', /actions\/runs\?head_sha=/],
      ['CI 失败中止安装', /CI failed: .*install aborted/],
      ['超时需显式放行', /-AllowCITimeout/],
      // 1.31.33：github.com 不可达时推送失败，脚本却照样去等 CI 并烧完超时，最后报「CI still running」误导。
      // 光看 git 的退出码不够，必须比对 HEAD 与 origin/<branch>。
      ['推送必须核对真的落地', /push did not land/],
      // 网络不可达与推送未落地必须分开报：合成一句时 1.31.35 出现过「HEAD x vs origin/main x 却说没落地」。
      ['网络不可达单独报', /cannot reach the remote/],
      // 1.31.42 的反向事故：git push 连报 9 次 exit 128 说失败，实际远端已经是我们的 sha。
      // 光报「推送失败」会让人重提交、白等一轮；失败分支必须点名「可能已落地，先 fetch 核对」。
      ['推送失败须提示可能已落地', /MAY already have it/],
      // 1.31.43：连报 5 次 push 失败，实际是链路抖动。动手推之前先 ls-remote 探一下，
      // 把「链接不通」与「推送被拒」分开，别让一次断网烧掉一整轮的重试。
      ['推送前先探远端可达', /ls-remote origin/],
      // 1.31.46：只有预检带了网络预算，两处 push 还是裸的——断网时 push 同样能挂几分钟。
      ['推送也带网络预算', /@netBudget -c credential\.helper=/],
      // 1.31.54：未登录 api.github.com 每小时只给 60 次；卡住的轮询会把额度悄悄吃光，
      // 之后所有查询都 403 却看不出原因。轮询也要有次数预算，并把花掉的请求数报出来。
      ['轮询有次数预算', /poll budget spent/],
      ['轮询报出请求数耗时', /CI poll: /],
            ];
    const lost = need.filter(([, re]) => !re.test(body)).map(([n]) => n);
    if (lost.length) problems.push(`update.ps1 的发布守门被拆了：缺 ${lost.join('、')}（推完就装 = 红版本直接上机）`);
    else console.log('[OK] update.ps1 会等 CI 且核对推送落地：按 head_sha 轮询、失败中止、超时需显式放行');
  }
}

// 测试分级器必须「往严了猜」：它给出的是「这轮可以少跑哪几道门」，一旦把不认识的改动判成轻量档，
// 就等于替人做了一次「不用测」的决定，而这类误判本机跑不出红、只会让真错漏过去。
// 钉住三处：显式清单入口、未知路径按全量、docs 里的非文本文件不按目录名放行。
{
  const p = path.join(root, 'scripts', 'plan-gates.mjs');
  if (!fs.existsSync(p)) problems.push('缺 scripts/plan-gates.mjs（改什么→跑哪几道门的分级器）');
  else {
    const body = fs.readFileSync(p, 'utf8');
    const need = [
      ['能显式给改动清单', /--files/],
      ['未知路径按全量（fail-safe）', /fail-safe: unknown path counts as tier A/],
      ['未知路径文案', /没见过的路径，按全量算/],
      ['docs 里的非文本文件不按目录名放行', /docs 里的非文本文件/],
      // 分级器凭空给建议是不够的：必须有 --check 自证模式，且 CI 里真的跑它，否则它被改松了没人知道。
      ['自带 --check 自证模式', /--check 发现分级被改松/],
      ['自证失败退出码 10', /process\.exit\(10\)/],
      // 夹具表必须跟着目录走：references/ 或 scripts/ 里新加的文件没有夹具，被降级也没人发现。
      ['夹具跟着目录自动扩充', /const AUTO_DIRS = \['references', 'scripts', 'scripts\/vp-fixtures'\]/],
      ['自动夹具为空就失败', /AUTO_DIRS 空了？/],
    ];
    const lost = need.filter(([, re]) => !re.test(body)).map(([n]) => n);
    // 审计把「顶段标题缺失」与「顶段版本没跟」分开成两条校验，否则出红时分不清是哪一种。
    for (const [f, tag] of [['scripts/audit-skill.ps1', 'ps1'], ['scripts/audit-skill.sh', 'sh']]) {
      const ap = path.join(root, f);
      const ab = fs.existsSync(ap) ? fs.readFileSync(ap, 'utf8') : '';
      if (!/changelog-version/.test(ab)) problems.push(`${tag} 审计缺 changelog-version（顶段版本与正文不一致归它管）`);
      if (!/没有顶段标题/.test(ab)) problems.push(`${tag} 审计缺「顶段标题缺失」判定（没有顶段就切不开段落）`);
    }
    if (lost.length) problems.push(`plan-gates 的兜底被拆了：缺 ${lost.join('、')}（分级器把没见过的改动判成轻量档 = 悄悄省掉测试）`);
    else console.log('[OK] plan-gates 分级器兜底齐全：未知路径一律按全量，docs 非文本不放行，自带 --check 自证');
    const ci = path.join(root, '.github', 'workflows', 'ci.yml');
    const ciBody = fs.existsSync(ci) ? fs.readFileSync(ci, 'utf8') : '';
    if (!/plan-gates\.mjs --check/.test(ciBody)) problems.push('CI 没跑 plan-gates --check：分级器被改松只会在省掉测试时才疼');
    // 行为验一次：在没有 .git 的目录里跑 --check 必须照样通过。装到别处的副本没有仓库，
    // 上一版就是「自证跑在改动清单之后」，一到用户手里直接报错退出（1.31.50 装完即踩到）。
    const probe = spawnSync(process.execPath, [p, '--check'], { cwd: os.tmpdir(), encoding: 'utf8' });
    if (probe.status !== 0) problems.push(`plan-gates --check 在脱离 git 仓库时失败（退出 ${probe.status}）：${String(probe.stdout || probe.stderr).split('\n')[0]}`);
    else console.log('[OK] plan-gates --check 脱离 git 仓库也能自证（装在无 .git 的副本里不炸）');
  }
}

// 两侧（本机/云主机）版本对照与 CI 超时上限：这两条都属于「平时没人看、出问题才发现」的兜底。
{
  const cu = path.join(root, 'scripts', 'check-update.mjs');
  const body = fs.existsSync(cu) ? fs.readFileSync(cu, 'utf8') : '';
  if (!/\[SIDES\]/.test(body)) problems.push('check-update.mjs 不再对照本机与云主机的登记版本（一侧落后只能等装错才发现）');
  else console.log('[OK] check-update 会点出「本机 / 云主机登记版本不一致」');
  const ci = path.join(root, '.github', 'workflows', 'ci.yml');
  const ciBody = fs.existsSync(ci) ? fs.readFileSync(ci, 'utf8') : '';
  if (!/timeout-minutes:/.test(ciBody)) problems.push('CI job 没有 timeout-minutes：卡住会白占默认 6 小时，而这套门禁正常只要 4-6 分钟');
  else console.log('[OK] CI job 有超时上限，卡住会早点红而不是白占几小时');
}

// 本轮新增的三处「说得清但没人验」：分级器耗时用实测、references 的 check: 引用、
// 装完三处版本对照；再加一条「人为行为全遍历」规则必须真落到正文与参考文件上。
{
  const pg = path.join(root, 'scripts', 'plan-gates.mjs');
  const pb = fs.existsSync(pg) ? fs.readFileSync(pg, 'utf8') : '';
  if (!/--record/.test(pb) || !/gate-timing\.json/.test(pb)) problems.push('plan-gates 不能记录/使用实测耗时（三档耗时写死只会越来越不准）');
  else console.log('[OK] plan-gates 的耗时可用 --record 记实测值，没有实测才退回默认');

  const cr = path.join(root, 'scripts', 'check-registry.mjs');
  const cb = fs.existsSync(cr) ? fs.readFileSync(cr, 'utf8') : '';
  if (!/引用了不存在的校验 id/.test(cb)) problems.push('check-registry 不再核对 references 里的 `check:<id>` 引用（改了 id 忘跟，文档就成了假承诺）');
  else console.log('[OK] references 里的 check: 引用会被反向核对');

  const ip = path.join(root, 'install.ps1');
  const ib = fs.existsSync(ip) ? fs.readFileSync(ip, 'utf8') : '';
  if (!/versions: / .test(ib)) problems.push('install.ps1 装完不再打印各副本版本对照（「装了但那份还是旧版」要等跑错才发现）');
  else console.log('[OK] install.ps1 装完打印三处版本对照');

  // 人为行为全遍历：截图只能证明画对了，点得动要另验。规则必须落在正文，细则必须在参考文件里。
  const sk = fs.existsSync(path.join(root, 'SKILL.md')) ? fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8') : '';
  const isw = path.join(root, 'references', 'interaction-sweep.md');
  if (!/人为行为全遍历/.test(sk)) problems.push('SKILL.md 丢了「人为行为全遍历」这条验收判据（只截图不点，等于没验交互）');
  else if (!fs.existsSync(isw)) problems.push('缺 references/interaction-sweep.md（正文引用了但文件不在）');
  else if (!/右键/.test(fs.readFileSync(isw, 'utf8')) || !/连点/.test(fs.readFileSync(isw, 'utf8'))) problems.push('interaction-sweep 里没有右键/连点这类必测动作');
  else console.log('[OK] 人为行为全遍历：正文有判据、参考文件有右键/连点等动作清单');
}

for (const w of warns) console.log(`[WARN] ${w}`);
if (problems.length) {
  for (const p of problems) console.log(`[FAIL] ${p}`);
  console.log('\n[FAIL] 门禁基线守护未通过：校验清单被削弱/不一致，或有用例被删。');
  process.exit(1);
}
console.log('\n[ OK ] 门禁基线守护通过：校验清单两份一致、没被削弱，用例数也没少。');
