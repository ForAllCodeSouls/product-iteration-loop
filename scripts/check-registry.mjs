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

if (!problems.length) {
  console.log(`[OK] 登记反向核对通过：scripts ${nScripts}/${nScripts}、references ${nRefs}/${nRefs} 双向都对得上（清单里 ${claimed.size} 条路径全部存在）`);
} else {
  for (const p of problems) console.log(`[FAIL] ${p}`);
  console.log('\n[FAIL] 登记反向核对未通过：文件与 file-map.md 不同步。');
  process.exit(1);
}
