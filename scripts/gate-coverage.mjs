#!/usr/bin/env node
// 门禁基线守护：审计校验与自检用例「只增不减」。
// 起因：审计脚本和 gate-selftest 都是我自己在改，改的时候顺手删掉一条旧校验、或删掉一个用例，
// 都不会有任何报错——门禁悄悄变松了也没人知道。这里把当前规模记成基线，低于基线直接 FAIL。
// 退出码：0 正常；1 有指标低于基线（门禁被削弱）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const regPath = path.join(root, 'references', 'gate-registry.md');
const reg = fs.readFileSync(regPath, 'utf8');
const baselineOf = (key) => {
  const m = reg.match(new RegExp('-\\s*' + key + ':\\s*(\\d+)'));
  return m ? Number(m[1]) : null;
};
const countOf = (rel, re) => (fs.readFileSync(path.join(root, rel), 'utf8').match(re) || []).length;

const metrics = [
  { key: 'audit-fail-sites-ps1', label: 'audit-skill.ps1 的 [FAIL] 校验点', actual: countOf('scripts/audit-skill.ps1', /\[FAIL\]/g) },
  { key: 'audit-fail-sites-sh', label: 'audit-skill.sh 的 [FAIL] 校验点', actual: countOf('scripts/audit-skill.sh', /\[FAIL\]/g) },
  { key: 'gate-cases', label: 'gate-selftest 的用例数', actual: countOf('scripts/gate-selftest.mjs', /^addCase\(/gm) },
];

let bad = 0;
for (const m of metrics) {
  const base = baselineOf(m.key);
  if (base === null) {
    bad++;
    console.log(`[FAIL] ${m.key} 未在 references/gate-registry.md 里登记基线`);
    continue;
  }
  if (m.actual < base) {
    bad++;
    console.log(`[FAIL] ${m.label}：实际 ${m.actual} < 基线 ${base}——门禁被削弱了，把校验/用例加回来，或说明理由后下调基线`);
  } else if (m.actual > base) {
    console.log(`[WARN] ${m.label}：实际 ${m.actual} > 基线 ${base}——新增了就把基线改大并写进 CHANGELOG`);
  } else {
    console.log(`[OK] ${m.label} ${m.actual} 条，与基线一致`);
  }
}

if (bad) {
  console.log('\n[FAIL] 门禁基线守护未通过：有指标低于基线或未登记。');
  process.exit(1);
}
console.log('\n[ OK ] 门禁基线守护通过：校验点与用例数都没有被削弱。');
