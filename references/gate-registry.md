# 门禁基线（gate-registry）

`scripts/gate-coverage.mjs` 读这里跟两份审计脚本的实际清单比对：**少了 FAIL、多了 WARN、两份脚本不一致 FAIL**。

为什么要有这个：审计脚本和自检用例都是我自己在改。删掉一条校验、删掉一个用例，跑起来毫无异常——门禁悄悄变松了也没人发现。这里把「门禁现在到底有哪些条」记下来，只增不减。

- audit-checks: size-budget, dangling-ref, refs-registered, lessons-count, lessons-numbering, lessons-range, hub-no-entry, hub-size, todo-marker, scripts-present, versions-local, versions-vm, changelog-top, changelog-version, versions-date, health-record, doc-flags, stray-root, charter-landing, rule-coverage
- gate-cases: 59

## 改这里的规矩

- **新增**校验：先同时改 `scripts/audit-skill.ps1` 的 `\` 与 `scripts/audit-skill.sh` 的 `CHECK_IDS`（两份必须一样，否则守护直接 FAIL），再往上面的 audit-checks 行追加，并在 `CHANGELOG.md` 写明加了哪条。
- **删减**校验：必须先在提交信息里写清为什么删、由什么替代；否则 CI 的 `gate coverage` 步骤会红。
- **加校验就要加用例**：只加审计校验不加 `gate-selftest` 用例，等于新门禁没被验证过真能拦住；加完用例把 `gate-cases` 改大。
- 校验 id 用短横线小写英文，起名按「拦的是什么」，不按实现方式（改实现不用改 id）。