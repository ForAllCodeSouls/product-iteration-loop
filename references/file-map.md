# 文件分工表（什么放哪、什么时候读）

`SKILL.md` 只放**工作流、门禁、判断标准和禁止事项**；体量大的清单与案例放 `references/`，按需读取，不要每轮全读。本表从 SKILL.md 下沉，开工时读一次，之后按触发条件取用。

| 文件 | 放什么 | 什么时候读 |
|---|---|---|
| `SKILL.md` | 目标、适用范围、授权边界、工作方式、迭代闭环、UI/性能/契约原则、Bug 判定标准、自我迭代机制 | 每次任务开始 |
| `references/lessons-learned.md` | 经验库**索引 hub**：32 条症状速查表 + 4 个分片的索引与检索口诀 + 本库自身的坑 | 遇到同类问题先读它，按表跳分片；别指望在这里读条目全文 |
| `references/lessons-write-install.md` | 分片：写盘原子性、安装升级、UTF-8 BOM、模板外移、文件名解析、发布后仍装旧版、整章替换丢行（第 1,2,6,13,14,15,18,24,26 条） | 改文件写入、打包安装、跨平台编码相关工作时读 |
| `references/lessons-data-backend.md` | 分片：SQLite 写入契约、删除条件、事务语义、Fake 数据源一致性、对外错误响应（第 7,8,9,10,21 条） | 动数据库、接口返回、测试替身时读 |
| `references/lessons-env-ship.md` | 分片：真机验证、多会话多项目、多环境副本同步与回滚、安全体检白名单、跨环境假成功、预压缩资源没更新（第 11,16,17,19,22,25,28,31 条） | 部署、同步、发布前后核对时读 |
| `references/lessons-gates-ui.md` | 分片：体积门禁、部署路径一致断言、快照文档、章程轮转、门禁要造失败、按钮点得到、撤销还原完整、随机现象先查并发（第 3,4,5,12,20,23,27,29,30,32 条） | 改 UI、加门禁、查「偶尔才出现」的问题时读 |
| `references/ui-checklist.md` | 多端 UI / 深色模式 / 无障碍 / 状态矩阵验收清单；第 9 节是平台与验收专项 | 任何 UI 批次 |
| `references/interaction-sweep.md` | 人为行为全遍历：每个可交互元素的动作清单（hover / 左键 / 右键 / 双击 / 长按 / Tab+Enter / Esc / 遮罩 / 中文与 emoji / 超长粘贴 / 连点 / 慢网 / 断网）、按控件类型的期望、记录格式、什么改动必须整轮走 | 任何 UI 批次，改事件绑定或交互时必读 |
| `references/delivery-checklist.md` | 构建→测试→产物→部署→文档→打包→交付的逐项门禁表；第 9、10 节是判断与确认、风险与可逆细则 | 任一可交付版本 |
| `references/project-patterns.md` | 单文件网页、Python 标准库面板、Go 单二进制、小程序、App、桌面端、设备端各自的起步约束与常见翻车点 | 新项目摸底或换端时 |
| `references/project-agents-template.md` | 项目级 `AGENTS.md` 模板 | 项目缺 AGENTS 文件时 |
| `references/skill-evolution.md` | 本技能的自我迭代细则：经验分级、升级方式、版本回滚、审计命令与结构约定 | 修改本技能时 |
| `references/feature-backlog-catalog.md` | 候选功能方向清单与建议格式 | 需要产出下一轮建议池时 |
| `references/iteration-charter-50.md` | 长期迭代章程 50 条的落地索引（每条：落点 + 首个动作 + 交付物）、11 条缺口收敛做法、巡检轮规则 | 无人提问时主动推进；接「长期打磨」类需求时 |
| `references/security-checklist.md` | 网页安全加固清单：响应头、防批量扫描与枚举、认证与会话、限速反爬、输入输出与上传、暴露面与监控，每条带验法 | 任何上线/改接口/改后台的批次 |
| `references/apple-design.md` | Apple HIG 迁移来的设计评审标准：八原则、五透镜（无障碍/平台/视觉工艺/交互/文案）、可迁移数值 token、模板感六问、报告格式；含 MIT 来源标注 | 做 UI 评审、用户说「更好看/像苹果」、判定设计是否合格时 |
| `references/apple-style.css` | 苹果质感 token + 组件样式，可直接整段粘进 `<style>`：浅色默认 / 深色走 `prefers-color-scheme` / `.glass` 浮层，圆角·间距·字号·动效 token 齐全（原文件注释已剥离，数值未改，MIT 来源） | 要「苹果风/原生感」的前台页面，复制起点 |
| `references/env-matrix.md` | 环境矩阵：11 个技术维度（OS / 运行时版本 / 浏览器内核 / 视口 / 网络 / 反代部署 / 编码时区 / 输入 / 权限会话 / 无障碍 / 资源）+ 10 类使用者场景，每格带炸点与验法；P0/P1/P2 分层与交付声明块模板 | 开工定覆盖范围、改样式或改部署、发版前 |
| `references/cross-model-feedback.md` | 跨模型建议回流：`PIL-SUGGESTION` 块字段、`PIL-REMIND` 提醒块、三方分工、核验算法、维护者回填步骤 | 别的大模型提建议时；本轮要核验或落实建议时 |
| `references/pending-suggestions.md` | 未落实建议台账（唯一清单）：`S-xxxx` 条目、状态、判定串、落实版本 | 每次调用附带核验；收到建议或落实后回填 |
| `references/perf-security-playbook.md` | 性能、稳定性与数据安全细则（从 SKILL.md 下沉）：启动/内存/日志/并发/超时、灾备与状态恢复、日志分级与脱敏、告警分级、依赖风险、可观测性 | 做性能或稳定性排查、灾备设计、日志与告警改造时 |
| `references/web-contract.md` | 前后端契约与可维护性细则（从 SKILL.md 下沉）：接口方法与入参校验、返回结构与错误码、状态同步、解耦与插件化、冗余抽离、国际化预留、时间时区统一 | 设计/改接口、跨页面数据同步、模块解耦时 |
| `references/scene-index.md` | 场景索引：遇到什么事读哪个文件。22 个 references 里除自己和样式资产外，每个都必须被某一行引用（`check-registry.mjs` 硬拦），表里写的路径必须真实存在 | 每次开工先扫一眼；不知道该读哪个文件时 |
| `references/file-map.md`（本文件） | 全部文件的分工与触发条件 | 开工时读一次 |
| `scripts/suggest-track.mjs` | 台账工具：`--list / --check / --add / --done / --reject`；有未落地退出 10 | 第 0 步附带；收到或落实建议时 |
| `scripts/audit-skill.ps1` / `.sh` | 本技能自检：体积预算与余量告警、悬空引用、references 登记完整性、经验索引一致、两侧版本一致、CHANGELOG 顶段标题存在 + 顶段版本（拆成两条独立校验，出红能分清是哪一种）、未决标记 | 改完本技能后 |
| `scripts/check-charter-refs.mjs` | 章程落点核验：50 条表里指向的章节名与 references/scripts 路径必须真实存在；由 audit 在末尾自动调用 | 改章程或改章节标题后必跑 |
| `scripts/viewport-check.mjs` | 网页多视口自主检查（零依赖 CDP），产出 `report.md` + 逐视口截图 | 任何网页 UI 批次 |
| `scripts/security-check.mjs` | 网页安全体检：安全头、敏感路径、目录列表、错误页泄露、指纹、限速，产出 `report.md` + `report.json` | 任何网页/接口批次，上线前必跑 |
| `scripts/contrast.mjs` | 对比度实算（WCAG 2.1，零依赖）：`--fg/--bg` 单对或 `--pairs` 批量，半透明前景自动叠加，不达标退出 10 | 任何要报「4.5:1 达标没」的 UI 批次 |
| `scripts/gate-selftest.mjs` | 门禁自检：把技能复制到临时目录，造 20 种已知错误（版本不一致 / CHANGELOG 顶段错 / versions.json 日期与 CHANGELOG 不一致 / hub 写条目 / hub 超 8k / references 未登记 / references 名字拼错 / 必检脚本缺失 / 根目录多余文件 / 超字符预算 / 体检单不报失败 ×2 / 干净副本对照），断言审计该拦的都拦住；环境变量 `PIL_AUDIT_IMPL=sh|ps1` 可强制验哪一侧，CI 两侧各跑一整套 | 改完 udit-skill.* 后、发布前、CI |
| `scripts/healthcheck.mjs` | 一页体检单：审计（全量/--quick）+ 门禁基线守护 + 门禁自检 串起来跑，输出「步骤/结果/耗时/备注」表并落 `_state/health.json` 体检记录，任一硬门禁不过退出码 1；离线第七步「副本一致」：同一台机器上多份 `user_skills` 运行时副本逐文件比对（CRLF 归一后比内容，不按字节），点名哪一份落后（平台回滚副本就靠它发现）；`--online` 追加：联网版本核对、内容漂移、CI 两侧同判（读最近一次 CI，打「✓ bash 20/20 · ✓ pwsh 20/20」，查不到就跳过）——副本一致与后三项都是参考项，不影响退出码 | 发布前、想一眼看全门禁状态时 |
| `scripts/check-drift.mjs` | 内容漂移核对：拉 GitHub `main` 的 tar.gz 在内存里解析，跟本地目录逐文件比 sha256（文本按 LF 归一），列出 [DIFF] / [LOCAL-ONLY] / [REMOTE-ONLY]；只比版本号会漏掉「正文改了一侧没同步」。联网失败打 [SKIP] 退出码 0 | `healthcheck --online`、发布前后怀疑两侧不同步时 |
| `scripts/check-registry.mjs` | 登记反向核对（13 条：含触发评测集 ≥8+8 条、description ≤700 字符、触发词表与 description 不脱节、CHANGELOG 版本标题必须独占一行、references 里的 `check:<id>` 必须对应真实校验 id）：磁盘上每个 `scripts/` 与 `references/` 文件都必须在 file-map.md 里有行，file-map 里写的路径也必须真实存在（防「加了文件没登记」「删了文件留旧行」）；磁盘上的每个脚本还必须同时进 `audit-skill.ps1`/`audit-skill.sh` 的必检清单（防「新加脚本忘了挂检查」）；由 `gate-coverage` 第 11 项调用 | 加/删任何脚本或 references 后、发布前、CI |
| `scripts/parity-check.mjs` | 两侧判定对照：把技能复制到临时目录，造 6 种已知错（版本不一致 / CHANGELOG 顶段 / 伪参数 / 纪律表坏 id / 必填脚本缺失 / 干净副本），`.sh` 与 `.ps1` 各跑一遍，要求退出码相同；缺 bash 或 PowerShell 时打 SKIP 退 0 | CI（Linux runner 两者都有）；本机与云主机各缺一侧，会 SKIP |
| `scripts/gate-coverage.mjs` | 门禁基线守护（逐项块，只增不减）：比对审计 [FAIL] 校验点与自检用例数、.sh 里 CR 与 heredoc 串味/粘连行、编码/BOM/行尾（发布脚本与 scripts 目录一律纯 LF）、`.gitattributes` 与二进制嗅探、CI 两侧覆盖、plan-gates 兜底与自动夹具、audit 的 changelog 拆分、update.ps1 轮询次数预算、install.ps1 装前查磁盘，低于 `references/gate-registry.md` 基线就 FAIL——防止删校验、删用例把门禁悄悄改松 | 改完审计脚本或自检用例后、发布前、CI |
| `scripts/plan-gates.mjs` | 测试分级器+自证：按改动文件给出「这轮最少跑哪几道门 + 各步耗时」，未知路径一律按全量（fail-safe），`--files` 显式给清单、`--json` 给脚本消费、`--check` 断言分级没被改松（16 条手写夹具 + 扫描 references/、scripts/、scripts/vp-fixtures 自动扩充的夹具；不符或自动夹具为空则退出 10，CI 里跑）；只建议不拦人，发布前仍走全量 | 每一轮改完、决定要不要跑全量前 |
| `references/gate-registry.md` | 门禁基线数字（审计校验点数、自检用例数）与「只增不减」的改数字规矩 | 加/删校验点或用例时 |
| `references/gate-chain.md` | 门禁链一页说明：五道门的分工表（拦什么 / 拦不住什么 / 误报怎么处理）、红灯先看哪一行、每条门是怎么被真实事故逼出来的 | 第一次接手门禁、或某道门亮红却不知道信哪行时 |
| `references/rule-coverage.md` | 纪律 vs 校验对照表：每条硬规矩落到 `check:<id>` 或 `manual`（人工的必须写清为什么机器拦不住）；加规矩/加校验前必须更新 | 加或删规矩、加校验、怀疑「这条规矩其实没人查」时 |
| `scripts/check-update.mjs` | 版本新鲜度检查：本地版本 vs GitHub 上游版本，四态（UP_TO_DATE / NEWER / LOCAL_AHEAD / UNKNOWN），24h 缓存（本地版本一变即作废，避免发版后误报「有未发布改动」），不可达即跳过；另附「本机各副本版本对照」（LOCALAPPDATA / USERPROFILE / 本仓库，离线读、软链去重、点名哪份落后）与「两侧版本对照」（读 `versions.json` 的 local/vm，本机与云主机差版立刻打 `[SIDES]`） | 每次调用（第 0 步附带） |
| `scripts/bind-project.mjs` | 项目绑定：写 `.pil-state.json` + `AGENTS.md` 托管区块，让「这个项目在用本技能」跨会话不丢；`--check` 只读探测 | 每个项目绑一次；之后每轮 `--check` |
| `versions.json` | 两侧版本登记：`local`（Windows 本机）/ `vm`（云主机），两侧不一致时审计告警 | 每次发布或同步后更新 |
| `CHANGELOG.md` | 本技能自身的版本变更、原因、影响范围、回滚方式 | 修改本技能前后 |
| `_state/last-call.json` | 自检基线（上次核对的版本与字数），用于版本漂移提示 | 自动读写，无需人工维护 |
| `references/trigger-eval.md` | 触发评测集：10 条「该触发」+ 10 条「不该触发」的原话，用来验 description 会不会漏唤或乱用 | 改 description、加章节、或发现该用时没被用起来 |
| `_state/charter-cursor.json` | 巡检轮指针（上次检查到 50 条章程的第几条） | 巡检轮自动读写 |
| `_state/update-check.json` | 版本检查缓存（上次联网结果与时间，24h 有效） | `check-update.mjs` 自动读写 |

正文体积预算：`SKILL.md` ≤ 40000 字符，超过 37000 触发余量告警。新增规则时先在 SKILL.md 与 `references/` 检索是否已有同类，能合并就合并，能做成清单项或命令就不写成口号；超预算时把细节下沉到 `references/`，并同步登记到本表。自检用 `scripts/audit-skill.sh`（Windows 用 `scripts/audit-skill.ps1`）。