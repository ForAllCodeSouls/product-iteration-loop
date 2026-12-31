#!/usr/bin/env node
// 门禁自检：确认 audit-skill 真的会拦错，而不是「看起来在检查」。
// 做法是把本技能复制到临时目录，逐个造已知错误，断言审计非零退出；最后跑一次干净副本当对照。
// 每个用例都从干净副本重新开始，用例之间不会互相污染。
// 用法：node scripts/gate-selftest.mjs        （CI 与发布前跑一次，约 12 秒）
// 退出码：0 所有造错都被拦住；1 有门禁漏判；2 环境问题（找不到 bash/powershell）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const isWin = process.platform === 'win32';
const TMP_NAME = 'pil-gate-selftest';
const tmp = path.join(os.tmpdir(), TMP_NAME);

if (path.basename(tmp) !== TMP_NAME || !path.resolve(tmp).startsWith(path.resolve(os.tmpdir()))) {
  console.error('[FAIL] 临时目录路径不合预期，拒绝继续：' + tmp);
  process.exit(2);
}

function dropTmp() {
  // Windows 上杀毒/索引器偶尔占用刚写完的文件，unlink 会 EBUSY/EPIPE，带重试再删
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}

function copyTree() {
  const opts = {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(root, src).split(path.sep)[0];
      return rel !== '.git' && rel !== '_state' && rel !== 'node_modules';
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

function runAudit() {
  const r = isWin
    ? spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(tmp, 'scripts', 'audit-skill.ps1'), '-Quick'], { cwd: tmp, encoding: 'utf8' })
    : spawnSync('bash', [path.join(tmp, 'scripts', 'audit-skill.sh'), '--quick'], { cwd: tmp, encoding: 'utf8' });
  if (r.error) return { code: 2, out: String(r.error.message) };
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

const cases = [];
function addCase(name, mutate, expectFail) {
  cases.push({ name, mutate, expectFail });
}

addCase('干净副本应当通过', () => {}, false);
addCase('versions.json 与正文版本不一致', () => {
  fs.writeFileSync(path.join(tmp, 'versions.json'), '{"local":"9.9.9","vm":"9.9.9","updated":"2000-01-01"}\n');
}, true);
addCase('CHANGELOG 顶段版本不对', () => {
  const p = path.join(tmp, 'CHANGELOG.md');
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/(^##\s*)([\d.]+)(\s*[—–-])/m, '$19.9.9$3'));
}, true);
addCase('hub 里直接写经验条目', () => {
  fs.appendFileSync(path.join(tmp, 'references', 'lessons-learned.md'), '\n## 99. 造错用的条目\n');
}, true);
addCase('hub 撑过 8000 字符', () => {
  fs.appendFileSync(path.join(tmp, 'references', 'lessons-learned.md'), '\n' + '填充'.repeat(3000) + '\n');
}, true);
addCase('references 未在分工表登记', () => {
  fs.writeFileSync(path.join(tmp, 'references', 'gate-selftest-tmp.md'), '# 造错用的未登记文件\n');
}, true);
addCase('必检脚本缺失', () => {
  fs.rmSync(path.join(tmp, 'scripts', 'contrast.mjs'), { force: true });
}, true);
addCase('根目录多出来路不明的文件', () => {
  fs.writeFileSync(path.join(tmp, 'stray-copy.md'), '# 复制时掉到根目录的副本\n');
}, true);
addCase('SKILL.md 涨过字符预算', () => {
  fs.appendFileSync(path.join(tmp, 'SKILL.md'), '\n' + '超预算'.repeat(2000) + '\n');
}, true);

let bad = 0;
for (const c of cases) {
  copyTree();
  let mutateError = '';
  try {
    c.mutate();
  } catch (e) {
    mutateError = String(e && e.message);
  }
  const res = runAudit();
  // 只有真的缺依赖才算跳过：审计脚本语法被改坏、直接崩掉这类硬故障必须算失败，
  // 否则写坏的脚本会被当成「环境缺依赖」悄悄放行（本轮真踩到：sh 里混进 CR 导致语法错，9 条用例全绿）。
  if (res.code === 2 && /command not found|No such file or directory|not recognized as an internal or external command|Permission denied/i.test(res.out)) {
    console.log(`[SKIP] ${c.name}：环境缺少运行审计的依赖（${res.out.trim().split('\n')[0]}）`);
    continue;
  }
  const caught = res.code !== 0;
  const ok = mutateError ? false : caught === c.expectFail;
  if (!ok) bad++;
  const verdict = c.expectFail ? (caught ? '拦住' : '漏判') : (caught ? '误报' : '通过');
  console.log(`[${ok ? 'OK' : 'FAIL'}] ${c.name} → ${verdict}（审计退出码 ${res.code}）`);
  if (!ok || (c.expectFail && !caught)) console.log(res.out.trim().split('\n').slice(0, 6).map((l) => '       ' + l).join('\n'));
}

dropTmp();
if (bad) {
  console.log(`\n[FAIL] ${bad} 条门禁用例没拦住：审计脚本被改坏了，先修审计再继续其它改动。`);
  process.exit(1);
}
console.log(`\n[ OK ] 门禁自检通过：${cases.length} 条用例，该拦的都拦住了，干净副本也放行。`);
