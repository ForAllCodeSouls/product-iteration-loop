# 纪律 vs 校验：每条硬规矩落到哪

给接手的人看：这里逐条回答「这条规矩是机器拦的，还是只能靠人」。写在正文里但没人查的规矩，等于没有——所以要有这张表。

**怎么用**：加规矩前先在这里登记；加校验也要在这里登记（反向也要覆盖）。审计的 `rule-coverage` 会查三件事：表里引用的校验 id 必须真实存在、每条校验都必须至少被一条规矩引用、标了「人工」的必须写清为什么机器拦不住。

## 一、机器拦得住（`check:<id>`）

| 规矩 | 落到哪 | 说明 |
| --- | --- | --- |
| 正文体积不超过 40,000 字符的预算 | `check:size-budget` | 超预算直接 FAIL；>37,000 先告警，留出加内容的余量 |
| 正文里引用的 `references/xxx.md` 必须真实存在 | `check:dangling-ref` | 名字拼错一位最常见，指向不存在的文件等于没写 |
| `references/` 下每个文件都必须在正文里以字面登记 | `check:refs-registered` | 防止「写了没人读」和「读了不知在哪」 |
| 经验条目数与索引行数一致 | `check:lessons-count` | 加了条目忘了加索引行，检索就找不到 |
| 经验编号 1..N 连续不重号 | `check:lessons-numbering` | 撞号会让「看第 N 条」失效 |
| 经验分片表里的编号区间与分片文件实际条目一致 | `check:lessons-range` | 分片搬动后最容易漏改 |
| hub 里不得出现条目原文 | `check:hub-no-entry` | hub 只放索引，放原文会把 8k 撑爆 |
| hub 不超过 8,000 字符 | `check:hub-size` | 逼近上限要靠精简措辞，不是调高上限 |
| 交付里不留未决标记（TODO / TBD / 待补） | `check:todo-marker` | 留着就是「以为写完了其实没写」 |
| 必检脚本齐全 | `check:scripts-present` | 清单里的脚本少一个就 FAIL；清单只在 `.ps1` 顶部与 `.sh` 头部各写一份，快速与全量都读它，不再在两个分支各写一遍 |
| 正文版本 = `versions.json` 的 `local` | `check:versions-local` | 改版本必须三处一起改 |
| 正文版本 = `versions.json` 的 `vm` | `check:versions-vm` | 另一侧没同步只 WARN，同步前别发布 |
| `CHANGELOG` 顶段版本 = 正文版本 | `check:changelog-top` | 顶段就是「这一版改了什么」的入口 |
| `versions.json` 的 `updated` = `CHANGELOG` 顶段日期 | `check:versions-date` | 只比版本号会漏掉「日期悄悄过期」 |
| 体检记录必须是当前这一版 | `check:health-record` | 改完版本没重跑体检单，会被点名 |
| 正文里写的命令行参数必须真实存在于对应脚本 | `check:doc-flags` | 「文档说 `--quick`、脚本是 `-Quick`」照抄即失败 |
| 根目录不许有未登记文件 | `check:stray-root` | 误把绝对路径写进目录会在这里被逮住 |
| 50 条章程的落点必须有效 | `check:charter-landing` | 章程条目指向的章节不能是空的 |
| 校验清单只增不减、两份脚本一致 | `case:gate-coverage` | 删校验、删用例会被基线守护拦下 |
| 新加的校验必须造得出失败 | `case:gate-selftest` | 「加了门却从没红过」等于没加 |
| 含中文的 `.ps1` 必须带 UTF8 BOM，其余文本不许带 BOM，`.sh` 只许 LF | `case:gate-coverage` | BOM 丢一次就整份脚本崩、`.sh` 多 BOM 就 shebang 失效，本机跑不出来只能静态体检 |
| `.sh` 里一行只能有一条命令：清单赋值与 `export` 必须分行，行尾注释不许吞命令 | `case:gate-coverage` | 拼成一行时 shell 只当注释丢掉，脚本「跑通」但命令从没执行，Windows 侧完全看不见 |
| `.sh` 与 `.ps1` 对同一份错必须给出同一结论 | `case:parity-check` | 两侧各跑各的会掩盖「一边拦一边放行」，只有同时有 bash 与 PowerShell 的机器能对照，所以只在 CI 硬判 |
| 每条校验都必须在纪律表里有对应规矩 | `check:rule-coverage` | 加了门却没人知道该守什么，等于隐形门；反向也拦「规矩写了没人查」 |

## 二、只能靠人（`manual`）——写清为什么机器拦不住

| 规矩 | 落到哪 | 为什么只能人工 |
| --- | --- | --- |
| 交付末尾不贴「本次花了多少分钟 / 多少 token」复盘 | `manual` | 成本复盘是对话行为，不在任何文件里，脚本无从判断 |
| 效果图必须是真实截图，不许 AI 生成 | `manual` | 图片来源在语义里，文件本身看不出是截图还是生成 |
| 小改不测、发布前必测，全量测试优先交 CI | `manual` | 「小改」的判断依赖改动语义与风险，规则只能给分级指引 |
| 每轮交付列「改了什么 / 优化点 / 风险点」并问是否满意 | `manual` | 输出格式约束，属于对话内容而非文件结构 |
| 称呼用「你」，不用敬称或昵称 | `manual` | 语气在对话里，正文文件不承载称呼 |
| 没有实质内容的小节整节不出现 | `manual` | 「有没有实质内容」要读懂语义 |
| 引用经验条目时说明引用了哪条 | `manual` | 引用行为发生在当轮回答里，不落盘 |
| 只在自己开发或已获授权的站点上跑安全体检 | `manual` | 授权关系是事实判断，脚本无法核实 |

## 三、加规矩 / 加校验的固定动作

1. 加一条机器可测的规矩 → 先在 `scripts/audit-skill.ps1` 与 `audit-skill.sh` 同时加校验、同步 `gate-registry.md` 的 `audit-checks`、在 `gate-selftest.mjs` 造一次失败，最后回到本表 `check:<新 id>`。
2. 加一条只能人工的规矩 → 在本表第二节加行，**必须**写出「为什么机器拦不住」；只写「人工」不写原因，`rule-coverage` 直接 FAIL。
3. 删规矩 → 本表对应行一起删；留着孤儿行会被 `rule-coverage` 拦下（引用了不存在的校验 id，或有校验没人引用）。
