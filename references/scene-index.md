# 场景索引（先查这里，再决定读哪个文件）

`references/` 有 22 个文件，全读一遍是浪费。**遇到事就按这张表查一行**，只读命中的那几个。
表里没命中的情况：先看 `file-map.md` 找同义词，仍没有就按「改动分级」当普通改动处理，并把新场景补进本表。

| 什么时候（触发句） | 读这些 |
| --- | --- |
| 开工接一个新任务、要按 50 条章程巡检 | `iteration-charter-50.md`（+ 本表、`file-map.md` 各看一眼） |
| 想知道这次改动该走多重流程、测到哪一步 | `skill-evolution.md` 的改动分级段 + `delivery-checklist.md` |
| 交付前自查、定交付格式（列修改清单/零值不写） | `delivery-checklist.md` |
| 要改动 `scripts/` 或 `references/` 里的文件、加校验 | `gate-registry.md`（改数字四条规矩）+ `gate-chain.md` |
| 门禁红了、想知道该修哪一道 | `gate-chain.md` 的排错入口 + `gate-registry.md` |
| 想知道某条规矩由谁校验、能不能机器拦 | `rule-coverage.md` |
| 不知道仓库里某个文件是干什么的 | `file-map.md` |
| 技能没被想起来用、或看起来被乱用 | `trigger-eval.md` |
| 做 UI：布局、配色、组件、动效、暗色、苹果风 | `ui-checklist.md` + `apple-design.md` + `apple-style.css` |
| 验交互：按钮/菜单/弹窗点得动吗、右键与键盘、连点与慢网 | `interaction-sweep.md`（+ `ui-checklist.md` 状态矩阵） |
| 多端/跨系统验收：手机、平板、电脑、不同浏览器内核、Windows/Linux/Android | `env-matrix.md`（+ `ui-checklist.md` 的视口段） |
| 安全审计：路径穿越、越权、泄露、上传、日志脱敏 | `security-checklist.md` |
| 写盘/安装/升级/编码（BOM、LF、权限）出问题 | `lessons-write-install.md` |
| 数据、接口、存储、后端逻辑出问题 | `lessons-data-backend.md` |
| 环境、发布、部署、CI、两侧不同步出问题 | `lessons-env-ship.md` |
| 门禁红、UI 验收、截图比对这类问题 | `lessons-gates-ui.md` |
| 想查历史踩坑总入口、按症状找 | `lessons-learned.md`（再按上面四条分片深读） |
| 别的大模型给了改进建议、要回流升级 | `cross-model-feedback.md` + `pending-suggestions.md` |
| 不知道下一步做什么、找候选功能 | `feature-backlog-catalog.md` + `pending-suggestions.md` |
| 要搭建/参考项目结构、常见工程模式 | `project-patterns.md` |
| 要给某个项目挂多个 agent、分工写作 | `project-agents-template.md` |
| 技能自己怎么升版、怎么避免膨胀 | `skill-evolution.md` |
| 本表怎么维护、加了新文件忘了登记 | `file-map.md` + `scripts/check-registry.mjs`（会硬拦） |

| 做性能/稳定性/灾备/日志与告警改造 | `perf-security-playbook.md` |
| 设计或修改接口、多页面数据同步、模块解耦 | `web-contract.md` |
## 维护规矩

1. 新增任何 `references/` 文件，必须在上表加一行；`gate-coverage` 第 10 项会拦没被任何场景引用的文件。
2. 表里写的路径必须真实存在，删文件要同步删行。
3. 一行只回答「什么情况下读」，不写内容摘要——摘要在各自文件里，重复写就会漂。

---

# 附录：按发生的事找入口（从 SKILL.md 下沉）

### 场景速查：按发生的事找入口

上面五形态是按「意图」分的；实际请求往往是「某类事」，先在下表找到最像的一行，拿到形态和该读的文件，再动手。

| 你遇到的事 | 形态 | 读什么 |
|---|---|---|
| 崩溃 / 白屏 / 报错 / 数据不对 | 修 | 本页五形态表 |
| 偶发、时好时坏、并发或时序相关 | 修 | 五形态表 + `references/lessons-learned.md`（按场景跳转） |
| 卡顿、启动慢、内存涨、日志暴涨 | 验 | 「性能、稳定性与数据安全」 |
| 被扫描、被猜测路径、权限可疑 | 验 | 跑 `scripts/security-check.mjs`，再看「安全加固与暴露面收敛」 |
| 依赖有漏洞 / 版本要升级 / 组件停维护 | 做 | 「改动分级」（分批、锁版本） |
| 抽取公共模块、解耦、去重复代码 | 做 | 「改动分级」→ 小批重构 |
| 补测试、加 CI、补门禁 | 验 | 「测试分级」+ `references/delivery-checklist.md` |
| 打包、发版、部署、要交付链接 | 交付发布 | `references/delivery-checklist.md` 全表 |
| 更新 CHANGELOG / README / 部署文档 | 交付发布 | 同表「文档同步」项 |
| 刚接手一个陌生项目、不知从哪看 | 摸底 | TL;DR 第 2 条 + 「上下文与检索」 |
| 技术选型、方案对比、要不要换架构 | 审计诊断 | 「前后端契约与可维护性」 |
| 评审设计稿 / 接口契约 / 别人的代码 | 审计诊断 | `references/project-patterns.md` |
| 数据迁移、加字段、改存储结构 | 做 | 新功能形态的「契约与数据影响」 |
| 日志脱敏、告警分级、可观测性 | 验 | 「性能、稳定性与数据安全」 |
| 多端适配、深色模式、真机验收 | 做+验 | 「多端差异」+「环境矩阵」+ `references/ui-checklist.md` |
| 版本 / 系统 / 浏览器内核差异导致行为不同 | 验 | 「环境矩阵」 |
| 桌面正常、手机上或真机上不对（打不开 / 空白 / 样式乱） | 验 | 真机走 `references/lessons-learned.md` 真机验证那条 + `scripts/viewport-check.mjs`；桌面 headless 结论不能替代真机 |
| 对比度 / 字号 / 点按区域不达标，或要做无障碍评审 | 验 | `references/apple-design.md` 第二、七节 + `node scripts/contrast.mjs --fg … --bg …` 实算 |
| 证书 / 域名 / 反向代理 / 跨域 / 内网穿透 | 交付发布 | `references/env-matrix.md` 部署维度 + `references/security-checklist.md` 响应头与暴露面 |
| 技能文件莫名变少、版本号退回旧版、审计却说没问题 | 验 | `references/lessons-learned.md` 第 28 条（在 `references/lessons-env-ship.md`） + `node scripts/check-update.mjs --force`（审计只查自洽，不查是否最新） |
| 一次要动好几个模块或多个项目并行 | 交付发布 | 「批次边界」先拆批 |
| 没人提问、让我自己找活 | 巡检 | 「无人提问时的主动推进」 |
| 只贴一段报错或一张截图，没说要求 | 修 / 做 | 先按内容判形态，缺关键信息才问 |
| 说「做得更好看/更好用」 | UI 与交互 | `references/ui-checklist.md` + `references/apple-design.md` |
| 说「上线 / 上线前检查」 | 交付发布 | 交付清单 + 安全体检，两项都过才发 |
| 别的大模型给了改进建议、要回流或核验 | 迭代自身 | `references/cross-model-feedback.md` 的字段与算法 + `node scripts/suggest-track.mjs --check` |
| 要下一轮做什么、缺功能点子 | 巡检 | `references/feature-backlog-catalog.md`（含对标取法） |
| 项目里没有 `AGENTS.md`、要交接给别人 | 摸底 | `references/project-agents-template.md` |
| 改本技能自身的规则、升版本、要回滚 | 迭代自身 | `references/skill-evolution.md` + 跑完 `scripts/audit-skill.*` 与 `scripts/gate-selftest.mjs` |

**兜底**：表里没有完全对应的行时，取语义最近的一行执行，并只读不写先摸底一轮；不要因为没有现成条目就停下来反问，也不要把「找不到分类」当成可以自由发挥的理由。**一条请求可能同时落在两行**（如「加功能顺便美化」）：先按稳定性高的那行做，另一行排进下一批。

**只问三类问题**：会改变数据或安全边界的、会改变交付形态的、会改变目标含义的；一次最多问 3 个，其余用默认假设并标注。已经答过的不再问。

**降级运行**：环境不具备条件时，交付「能离线完成的那部分」——补丁、脚本、清单、配置样例、设计稿、手工验证步骤，并明确标注「这是设计/补丁，尚未执行」。不以提问代替可交付物，也不把未执行说成已执行。

形态判定完成后进入「自主迭代闭环」按 10 步执行；闭环内的每一步只服务本形态，不顺手扩到其他形态（需要跨形态时拆成下一批次）。
