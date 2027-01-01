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
| 做 UI：布局、配色、组件、动效、暗色、苹果风 | `ui-checklist.md` + `apple-design.md` + `apple-style.css` |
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

## 维护规矩

1. 新增任何 `references/` 文件，必须在上表加一行；`gate-coverage` 第 10 项会拦没被任何场景引用的文件。
2. 表里写的路径必须真实存在，删文件要同步删行。
3. 一行只回答「什么情况下读」，不写内容摘要——摘要在各自文件里，重复写就会漂。
