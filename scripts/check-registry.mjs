#!/usr/bin/env node
/**
 * 登记反向核对（零依赖）
 *
 * 为什么需要它：`file-map.md` 是「这个仓库里每个文件是干什么的」的唯一清单，
 * 但它是人手写的——新加一个脚本忘了写一行，或者删了文件却留着旧行，
 * 审计（size-budget / scripts-present / refs-registered）都查不到，
 * 因为那几条都是「清单里的东西存不存在」，方向是反的。
 * 本脚本把方向倒过来：**磁盘上有什么，清单里就必须有什么**。
 *
 * 判定（任一不满足即退出码 1）：
 *   1. `scripts/` 下每个文件都能在 `references/file-map.md` 里找到 `scripts/<文件名>`；
 *   2. `references/` 下每个文件都能在 file-map 里找到 `references/<文件名>`；
 *   3. file-map 里出现的 `scripts/x` / `references/y` 都真的存在（防删文件留旧行）。
 *
 * 有意不查：根目录文件（由审计的 stray-root 负责）、SKILL.md / CHANGELOG.md（正文自述）。
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MAP = join(ROOT, 'references', 'file-map.md');
const problems = [];

if (!existsSync(MAP)) {
  console.log('[FAIL] 找不到 references/file-map.md，无法做登记反向核对。');
  process.exit(1);
}
const map = readFileSync(MAP, 'utf8');

const listDir = (d) => {
  const abs = join(ROOT, d);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
};

// 1+2：磁盘 → 清单
const unregistered = [];
for (const [dir, files] of [['scripts', listDir('scripts')], ['references', listDir('references')]]) {
  for (const f of files) {
    const key = `${dir}/${f}`;
    if (!map.includes(key)) unregistered.push(key);
  }
}
if (unregistered.length) problems.push(`这些文件没在 file-map.md 登记：${unregistered.join(', ')}`);

// 3：清单 → 磁盘（只认 file-map 里反引号包起来的路径，避免误伤散文里的词）
const claimed = new Set();
for (const m of map.matchAll(/`((?:scripts|references)\/[^`\s]+)`/g)) claimed.add(m[1]);
const missing = [...claimed].filter((rel) => !existsSync(join(ROOT, rel)));
if (missing.length) problems.push(`file-map.md 里写着的文件不存在（删了没改清单）：${missing.join(', ')}`);

const nScripts = listDir('scripts').length;
const nRefs = listDir('references').length;

// 4：场景索引覆盖。`scene-index.md` 是「遇到什么事读哪个文件」的唯一入口，
// 但没人引用过的 references 就等于永远没人会读到——那还不如删掉。
// 例外：`scene-index.md` 自己（表里不可能拿它当索引）与 `apple-style.css`（由 apple-design.md 引用，
// 属于资产不是阅读材料）。其余每个 references 文件都必须在 scene-index 里出现。
const SCENE = join(ROOT, 'references', 'scene-index.md');
const SCENE_EXEMPT = new Set(['scene-index.md', 'apple-style.css']);
if (!existsSync(SCENE)) {
  problems.push('缺 references/scene-index.md（场景索引：遇到什么事读哪个文件）');
} else {
  const scene = readFileSync(SCENE, 'utf8');
  // 认文件名本身即可（表里写 `ui-checklist.md` 不带 references/ 前缀也算引用）
  const unref = listDir('references').filter((f) => !SCENE_EXEMPT.has(f) && !scene.includes(f));
  if (unref.length) problems.push(`这些 references 没被场景索引引用（永远没人会读到）：${unref.join(', ')}`);
  const sceneClaimed = [...new Set([...scene.matchAll(/`((?:scripts|references)\/[^`\s*]+)`/g)].map((m) => m[1]))];
  const sceneMissing = sceneClaimed.filter((rel) => !existsSync(join(ROOT, rel)));
  if (sceneMissing.length) problems.push(`scene-index.md 里写的文件不存在：${sceneMissing.join(', ')}`);
  if (!unref.length && !sceneMissing.length) console.log(`[OK] 场景索引覆盖 ${listDir('references').length - SCENE_EXEMPT.size}/${listDir('references').length - SCENE_EXEMPT.size} 个待索引文件，引用路径全部存在`);
}

// 5：跨引用不悬空。file-map 只管「文件登记」，但 references 之间互相指路（「细则见 x.md」）
// 才是实际被读的路径；被指的文件改名/删掉后，指着的那一行就成了死链，谁也不会发现。
// 只认反引号包起来的 `references/x`、`scripts/x`，且排除通配（`scripts/x.*`）。
{
  const dangling = [];
  for (const f of listDir('references').filter((x) => x.endsWith('.md'))) {
    const body = readFileSync(join(ROOT, 'references', f), 'utf8');
    for (const m of body.matchAll(/`((?:scripts|references)\/[^`\s*]+)`/g)) {
      const rel = m[1];
      if (rel === `references/${f}`) continue;
      // 文档里的示例占位（`references/xxx.md`、`references/<name>`）不是真路径，不算死链
      if (/xxx|\.\.\.|<|}>\{|placeholder/i.test(rel)) continue;
      if (!existsSync(join(ROOT, rel))) dangling.push(`${f} → ${rel}`);
    }
  }
  const uniq = [...new Set(dangling)];
  if (uniq.length) problems.push(`references 里有悬空指路（指的文件不存在）：${uniq.slice(0, 6).join('；')}`);
  else console.log('[OK] references 之间的指路全部有效，没有死链');
}

// 6：经验条目结构完整。经验库是本技能最值钱的资产，但一条写到一半（缺「应执行」或没标状态）
// 在机器看来与完整条目没区别，检索到它就会照着半句去做。
// 判定：分片里每个 `## N. 标题` 段必须同时出现「应执行」与「状态：已验证|待验证」。
{
  const bad = [];
  for (const f of listDir('references').filter((x) => /^lessons-.*\.md$/.test(x))) {
    const body = readFileSync(join(ROOT, 'references', f), 'utf8');
    const parts = body.split(/\n(?=## \d+\. )/);
    for (const seg of parts) {
      const m = seg.match(/^## (\d+)\.\s*([^\n]*)/);
      if (!m) continue;
      const no = m[1];
      const hasDo = seg.includes('应执行');
      const hasState = /状态：(已验证|待验证)/.test(seg);
      if (!hasDo || !hasState) bad.push(`${f} 第 ${no} 条缺${hasDo ? '' : '「应执行」'}${hasState ? '' : '「状态」'}`);
    }
  }
  if (bad.length) problems.push(`经验条目结构不全：${bad.slice(0, 6).join('；')}`);
  else console.log('[OK] 经验条目结构完整：每条都有「应执行」与合法「状态」');
}

// 7：对外文档不写死版本号。README 是给外部使用者看的第一入口，一旦钉死 `vX.Y.Z`，
// 除了每次发版都要记得改，还会出现「README 说 1.13.0、实际 1.31.x」这种把新用户直接带偏的旧值。
// 规矩：版本只在 SKILL.md 的「当前版本」行说，README 里出现 `vX.Y.Z` 直接拦。
// 顺带核对 README 里提到的 `references/x`、`scripts/x` 是否真实存在（死链对读者等于没有）。
if (existsSync(join(ROOT, 'README.md'))) {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const pinned = [...new Set([...readme.matchAll(/\bv\d+\.\d+\.\d+\b/g)].map((m) => m[0]))];
  if (pinned.length) problems.push(`README.md 里写死了版本号 ${pinned.join(', ')}（版本只在 SKILL.md 的「当前版本」行说，否则必被忘改）`);
  const links = [...new Set([...readme.matchAll(/`((?:scripts|references)\/[^`\s*]+)`/g)].map((m) => m[1]))]
    .filter((rel) => !/xxx|\.\.\.|<|placeholder/i.test(rel))
    .filter((rel) => !existsSync(join(ROOT, rel)));
  if (links.length) problems.push(`README.md 指向的文件不存在：${links.join(', ')}`);
  if (!pinned.length && !links.length) console.log('[OK] README.md 没写死版本号，指向的文件都存在');
}

// 8：磁盘上的每个脚本都必须进「必检清单」。清单一致性（gate-coverage）只保证 .sh 与 .ps1 两份列表相同，
// 但**新加一个脚本却忘了把它加进两份列表**时两边仍然一致 —— 于是 install.ps1 的 pre-flight 不要求它、
// 审计也不核对它在不在，缺了这个文件要等到真正调用时才发现。方向：磁盘 → 必检清单。
{
  const top = listDir('scripts').filter((f) => /\.(mjs|cjs|ps1|sh)$/.test(f));
  const read = (rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : '');
  const ps1 = read('scripts/audit-skill.ps1');
  const sh = read('scripts/audit-skill.sh');
  if (!ps1 || !sh) {
    problems.push('读不到 audit-skill.ps1 / audit-skill.sh，无法核对必检清单');
  } else {
    const ps1Miss = top.filter((f) => !ps1.includes(`scripts/${f}`));
    const shMiss = top.filter((f) => !sh.includes(`scripts/${f}`));
    if (ps1Miss.length) problems.push(`这些脚本没进 audit-skill.ps1 的必检清单：${ps1Miss.join(', ')}（新脚本必须同时加进两份列表）`);
    if (shMiss.length) problems.push(`这些脚本没进 audit-skill.sh 的必检清单：${shMiss.join(', ')}（新脚本必须同时加进两份列表）`);
    if (!ps1Miss.length && !shMiss.length) console.log(`[OK] 磁盘上 ${top.length} 个脚本都进了两份必检清单`);
  }
}

// 9：触发评测集不能缩水。`description` 是唯一决定「这技能会不会被调用」的东西，
// 而它的验收只能靠一批真实原话去撞；评测集被删到只剩两三条，等于没验过。
// 判定：`references/trigger-eval.md` 存在，且「触发类」「不触发类」各至少 8 条带序号的用例。
{
  const p = join(ROOT, 'references', 'trigger-eval.md');
  if (!existsSync(p)) {
    problems.push('缺 references/trigger-eval.md（触发评测集：验 description 会不会漏唤或乱用）');
  } else {
    const body = readFileSync(p, 'utf8');
    const cut = body.indexOf('## 不触发类');
    if (cut < 0) {
      problems.push('trigger-eval.md 缺「## 不触发类」段：只有该触发的用例测不出误触');
    } else {
      const count = (t) => (t.match(/^\d+\.\s/mg) || []).length;
      const hit = count(body.slice(0, cut));
      const miss = count(body.slice(cut));
      if (hit < 8) problems.push(`trigger-eval.md 的「触发类」只有 ${hit} 条，少于 8 条，说明不了会不会漏唤`);
      if (miss < 8) problems.push(`trigger-eval.md 的「不触发类」只有 ${miss} 条，少于 8 条，说明不了会不会乱用`);
      if (hit >= 8 && miss >= 8) console.log(`[OK] 触发评测集结构完整：触发类 ${hit} 条、不触发类 ${miss} 条`);
    }
  }
}
// 10：description 有长度上限。它进的是系统提示词，每个会话都常驻；只增不减会一路膨胀，
// 把真能用上的触发词埋进噪声里（长描述不等于触发准）。上限 700 字符，超了必须删旧词再加新词。
// 顺带卡「没有 description 就发版」——那等于技能不会被自动调用。
{
  const body = readFileSync(join(ROOT, 'SKILL.md'), 'utf8');
  const fm = body.split(/^---\s*$/m);
  const head = fm.length > 2 ? fm[1] : '';
  const m = head.match(/^\s*description\s*:\s*([\s\S]*?)(?:\n[a-zA-Z_-]+\s*:|$)/m);
  if (!m || !m[1].trim()) {
    problems.push('SKILL.md 顶部 frontmatter 没有 description：技能不会被自动调用');
  } else {
    const desc = m[1].replace(/\s+/gs, ' ').trim();
    if (desc.length > 700) {
      problems.push(`description 有 ${desc.length} 字符，超过 700 上限（它每个会话都常驻系统提示词，只增不减会变噪声）——先删旧词再加新词`);
    } else {
      console.log(`[OK] description 长度 ${desc.length} / 700 字符`);
    }
  }
}
// 11：触发词表必须与 description 对得上。词表存在的意义是「每个词都能追到一条真实原话」，
// 但删描述里的旧词时最常忘的就是同步删表——表里留着已经不在描述里的词，下一个维护者会以为它还在生效。
// 判定：`trigger-eval.md` 的「词表」段里每个反引号词，都必须真的出现在 description 里（大小写不敏感）。
{
  const tp = join(ROOT, 'references', 'trigger-eval.md');
  if (existsSync(tp)) {
    const tbody = readFileSync(tp, 'utf8');
    const start = tbody.indexOf('## 词表');
    const end = tbody.indexOf('## 触发类');
    if (start >= 0 && end > start) {
      const desc = (readFileSync(join(ROOT, 'SKILL.md'), 'utf8').split(/^---\s*$/m)[1] || '').toLowerCase();
      const words = [...new Set([...tbody.slice(start, end).matchAll(/`([^`\n]+)`/g)].map((m) => m[1]))]
        .filter((w) => !/trigger-eval|check-registry|-{2,}/.test(w));
      const stale = words.filter((w) => !desc.includes(w.toLowerCase()));
      if (stale.length) problems.push(`触发词表里这些词已不在 description 里（删词没同步删表）：${stale.join(', ')}`);
      else if (words.length) console.log(`[OK] 触发词表 ${words.length} 个词全部能在 description 里找到`);
    } else {
      problems.push('trigger-eval.md 缺「## 词表」段：触发词必须能追到是哪条原话要求的');
    }
  }
}
// 12：CHANGELOG 每个「## 版本 — 日期」标题必须独占一行。
// 1.31.42 打补丁时漏了换行，6 个标题被压进上一段正文的同一行：`。              ## 1.31.41 — ...`
// 肉眼看着还有分级，脚本却再也不能按行首 `## ` 切段落——`changelog-top` 只认第一段，后面全废。
// 判定：全文不允许出现「行内非换行字符 + ## 版本号」；前面紧贴反引号的不算（那是文档里把错误样例原样引出来）。
{
  const cp = join(ROOT, 'CHANGELOG.md');
  if (existsSync(cp)) {
    const body = readFileSync(cp, 'utf8');
    const glued = [...body.matchAll(/[^\r\n`]## \d+\.\d+\.\d+/g)].map((m) => m[0].slice(1, 14));
    if (glued.length) problems.push(`CHANGELOG 有 ${glued.length} 个版本标题和正文粘在同一行（打补丁漏换行），按 ## 切段会失效：${glued.slice(0, 3).join(
)}`);
    else console.log('[OK] CHANGELOG 每个版本标题都独占一行');
  }
}
// 13：references 里写的 `check:<id>` 必须是审计里真实存在的校验 id。
// rule-coverage 有自己的一条反向核对，但别的 references 也会顺手引用校验 id
// （「这条规矩由 check:xxx 守」）——写错一个字母或改了 id 忘了跟，文档就成了假承诺。
{
  const ap = join(ROOT, 'scripts', 'audit-skill.ps1');
  if (existsSync(ap)) {
    const m = readFileSync(ap, 'utf8').match(/\$checkIds\s*=\s*@\(([\s\S]*?)\)/);
    const ids = m ? new Set([...m[1].matchAll(/'([a-z0-9-]+)'/g)].map((x) => x[1])) : null;
    if (!ids || !ids.size) problems.push('audit-skill.ps1 里找不到 $checkIds，无法核对 check: 引用');
    else {
      const bad = [];
      for (const f of readdirSync(join(ROOT, 'references')).filter((x) => x.endsWith('.md'))) {
        const body = readFileSync(join(ROOT, 'references', f), 'utf8');
        for (const c of new Set([...body.matchAll(/`check:([a-z0-9-]+)`/g)].map((x) => x[1]))) {
          if (!ids.has(c)) bad.push(`${f} → check:${c}`);
        }
      }
      if (bad.length) problems.push(`references 引用了不存在的校验 id：${bad.join(', ')}（改 id 要同步文档）`);
      else console.log(`[OK] references 里的 check: 引用全部对应真实校验（${ids.size} 个 id）`);
    }
  }
}
if (!problems.length) {
  console.log(`[OK] 登记反向核对通过：scripts ${nScripts}/${nScripts}、references ${nRefs}/${nRefs} 双向都对得上（清单里 ${claimed.size} 条路径全部存在）`);
} else {
  for (const p of problems) console.log(`[FAIL] ${p}`);
  console.log('\n[FAIL] 登记反向核对未通过：文件与 file-map.md 不同步。');
  process.exit(1);
}
