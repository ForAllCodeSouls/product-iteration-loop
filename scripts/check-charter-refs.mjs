// 章程 50 条落点核验：表格里指向的章节名与文件必须真实存在
// 用法：在技能根目录执行 node scripts/check-charter-refs.mjs
import fs from 'node:fs';

const SKILL = 'SKILL.md';
const CHARTER = 'references/iteration-charter-50.md';
const fails = [];

if (!fs.existsSync(SKILL) || !fs.existsSync(CHARTER)) {
  console.log('[FAIL] 缺少 SKILL.md 或 references/iteration-charter-50.md');
  process.exit(1);
}

const norm = (s) =>
  s.replace(/[「」『』]/g, '')
    .replace(/[（(][^)）]*[)）]/g, '')
    .trim();

const heads = [...fs.readFileSync(SKILL, 'utf8').matchAll(/^#{2,4} (.+)$/gm)].map((m) => norm(m[0].replace(/^#{2,4}\s*/, '')));
const charter = fs.readFileSync(CHARTER, 'utf8');

// 1) 正文「章节名」必须能对上一个真实标题
for (const m of charter.matchAll(/正文[「『]([^」』]+)[」』]/g)) {
  const name = norm(m[1]);
  const hit = heads.some((h) => {
    const main = norm(h.split('：')[0]);
    return h.includes(name) || name.includes(main);
  });
  if (!hit) fails.push(`章程指向不存在的章节：「${m[1]}」`);
}

// 2) references/ 与 scripts/ 路径必须存在
for (const m of charter.matchAll(/`?(references\/[A-Za-z0-9_\-.]+\.md|scripts\/[A-Za-z0-9_\-.]+\.(?:mjs|ps1|sh))`?/g)) {
  if (!fs.existsSync(m[1])) fails.push(`章程指向不存在的文件：${m[1]}`);
}

if (fails.length) {
  fails.forEach((f) => console.log(`[FAIL] ${f}`));
  process.exit(1);
}
console.log('[OK] 章程落点全部有效');
