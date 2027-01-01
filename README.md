# product-iteration-loop

![ci](https://github.com/ForAllCodeSouls/product-iteration-loop/actions/workflows/ci.yml/badge.svg)

> 零依赖（Node >= 21 / PowerShell 5.1+）· 一份技能覆盖网页 / 小程序 / 桌面 / Android / 服务端五类形态
> **版本号只写在 `SKILL.md` 的「当前版本」行**——本文件不写死版本，免得 README 比代码旧（`check-registry.mjs` 会拦）。

一个交给 AI Agent 用的「多端产品持续迭代」Skill：把「改代码 → 验证 → 交付 → 沉淀」固化成可执行的门禁流程，而不是靠临场发挥。

## 它解决什么

- **改完不知道算不算好**：UI / 交付 / 安全三张清单，逐条带验法。
- **同类坑反复踩**：`references/lessons-learned.md` 是索引 hub（按症状查条目 + 按域分片），命中只读那几百字。
- **声称验证其实没验证**：零依赖脚本做真门禁，且每条门禁都有一条「造出失败」的自检用例兜着。
  - `scripts/audit-skill.sh` / `scripts/audit-skill.ps1` — 技能自检（字符预算 / 引用完整性 / 经验索引 / 版本一致性）
  - `scripts/gate-coverage.mjs` — 门禁基线守护（清单没被削弱、编码与 heredoc 不串味、数字规矩三处同值）
  - `scripts/gate-selftest.mjs` — 给上面两道门造错，确认它们真拦得住
  - `scripts/check-registry.mjs` — 登记反向核对（磁盘 ↔ 清单 ↔ 场景索引，悬空指路一律拦）
  - `scripts/healthcheck.mjs` — 一体体检单（审计 → 守护 → 自检 → 版本 → 漂移 → CI 两侧同判）
  - `scripts/check-update.mjs` — 版本新鲜度（本地 vs GitHub 上游；连不上就跳过，不报错）
  - `scripts/check-drift.mjs` — 本机仓库与远端逐文件内容比对
  - `scripts/bind-project.mjs` — 项目绑定（`.pil-state.json` + `AGENTS.md` 托管区块，用过一次就一直用）
  - `scripts/suggest-track.mjs` — 跨模型建议台账（别的模型提的建议到底进没进正文，`--check` 说话）
  - `scripts/viewport-check.mjs` — 多视口访问测试（电脑 / 平板 / 手机，走 CDP 真截图）
  - `scripts/security-check.mjs` — 暴露面体检（敏感路径 / 堆栈泄露 / SPA 兜底指纹）
  - `scripts/contrast.mjs` — WCAG 对比度实算；`scripts/parity-check.mjs` — 两侧脚本同判夹具（CI 才真跑）
- **不知道这一轮该花多少力气**：精力 / 额度四档（极省 / 省 / 标准 / 重），先定覆盖面再动手，档位不降低红线。
- **小改也跑大流程**：改动分级 + 测试分级（小改不测、只碰一模块选择性测、发布前必测、全量交 CI）。
- **只在自己机器上验过**：环境矩阵把 OS / 运行时 / 浏览器内核 / 视口 / 弱网 / 编码时区 / 权限 / 无障碍逐维列出，未验必须写明。
- **没人提问就停摆**：`references/iteration-charter-50.md` + 巡检轮指针，每轮 1 条做深。
- **别的模型提的好建议说完就散**：`PIL-SUGGESTION` 块 + `references/pending-suggestions.md` 台账，没落地的会被再次提醒。

## 效果图（真实截图，非 AI 生成）

下面 4 张是对一台真实运行中的 Arca Panel 实例用无头 Chromium 直接抓屏，没有 AI 生成、没有修图拼接，桌面 1440×900、手机 390×844 各明暗两版。

| 桌面 1440×900 · 浅色 | 桌面 1440×900 · 深色 |
|---|---|
| ![桌面浅色](docs/screenshots/01-panel-desktop-1440x900-light.png) | ![桌面深色](docs/screenshots/02-panel-desktop-1440x900-dark.png) |

| 手机 390×844 · 浅色 | 手机 390×844 · 深色 |
|---|---|
| ![手机浅色](docs/screenshots/03-panel-iphone-390x844-light.png) | ![手机深色](docs/screenshots/04-panel-iphone-390x844-dark.png) |

复现（同一份技能脚本即可产出同类截图）：

```bash
node scripts/viewport-check.mjs http://127.0.0.1:8799 --out ./vp-report
```

## 目录

```
SKILL.md                 主文件：触发场景、五形态路由、门禁流程、硬约束（带字符预算）
CHANGELOG.md             版本历史与回滚方式
references/              25 个文件（24 篇细则 + apple-style.css 样式资产）
scripts/                 15 个零依赖脚本（自检 / 门禁 / 体检 / 视口 / 安全 / 绑定 / 台账）
docs/screenshots/        真实截图
install.ps1 / update.ps1 Windows 一键安装与更新
```

**哪个文件什么时候读**：`references/file-map.md`（文件 ↔ 触发条件）、`references/scene-index.md`（遇到什么事读哪几个文件）。两份都由 `check-registry.mjs` 硬核：没登记的文件、没被索引的文件、指错的路径，一律拦。

## 快速开始

```bash
# 技能自检
bash scripts/audit-skill.sh --quick                 # Linux / 云主机
powershell -File scripts/audit-skill.ps1 -Quick     # Windows

# 发布前四连（顺序即依赖）
node scripts/gate-coverage.mjs    # 门禁基线有没有被削弱
node scripts/gate-selftest.mjs    # 门禁本身能不能拦住
node scripts/healthcheck.mjs      # 一体体检（--online 加版本/漂移/CI 三项）
node scripts/check-registry.mjs   # 登记与索引双向核对

# 版本新鲜度（GitHub 不可达则一行 UNKNOWN 后跳过，退出码仍为 0）
node scripts/check-update.mjs [--force] [--json]

# 项目绑定：跑一次，之后任何会话进入该项目都不会漏掉本技能
node scripts/bind-project.mjs [--check]

node scripts/suggest-track.mjs --check   # 有未落地建议退出 10；--list 看全部

# 多视口 / 安全体检（先起本地服务）
node scripts/viewport-check.mjs http://127.0.0.1:8080 --out ./vp-report
node scripts/security-check.mjs http://127.0.0.1:8080 --out ./sec-report
node scripts/security-check.mjs https://example.com --allow-host example.com
```

## 设计约束

- 零运行时依赖，只用 Node 标准库 + 系统已装 Chromium/Chrome。
- 正文预算 40,000 字符，超了往 `references/` 下沉，不靠堆规则。预算与告警阈值由 `PIL-NUM` 标记在三个脚本间对账，改一处忘另两处会被 `gate-coverage` 拦。
- 只补缺口：新增规则前先检索是否已有同类，能合并就合并。
- 不替代专业安全测试：脚本只覆盖被动响应特征，爆破 / 越权 / SSRF 等仍需手工。

## 安装

**Windows 一键安装 / 更新**（推荐，可反复执行）：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1                      # 装到默认技能目录
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Target "<技能目录>"   # 指定目录
```

本地发布用 `update.ps1`：提交 → 推送 → **等 CI 结论（失败即中止安装）** → 调用 `install.ps1`（`-NoWaitCi` 可跳过等待，`-AllowCITimeout` 可放行超时）。安装脚本会从 GitHub 拉最新 main，只覆盖 `SKILL.md` / `CHANGELOG.md` / `references/` / `scripts/`，**保留本地 `_state`（巡检指针）与 `_archive`（历史备份）**，覆盖前自动备份旧版 `SKILL.md` 并打一份整包回滚快照（`_archive/pre-*.zip`），装前先验包是否完整（缺文件直接中止、不动现有安装），装后再核一遍文件/计数/版本，不一致自动回滚。最后跑一遍自检。

**手动安装**：把本目录放进 Agent 的 skills 目录。

- Windows：`%LOCALAPPDATA%\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\`
- Linux / macOS：`~/.doubao/agent_mode/workspace/.user_skills/`

Agent 会在涉及产品迭代、网页验收、安全加固时自动加载。

## 测试与 CI 分工

- **小改不测**：错字、措辞、注释、README 文案，只跑 `--quick` 审计。
- **选择性测**：只碰一个模块时，跑该模块用例 + 上下游冒烟一条。
- **发布前必测**：走发布、动授权/安全/门禁/落盘/依赖，全量用例 + 真启动一次 + 关键路径手点。
- **CI 干什么**：`push`(main) 与 PR 自动跑 `audit-skill.sh`（bash 侧）、三个 `.ps1` 语法解析（pwsh）、门禁守护、**门禁自检两遍（bash 侧 / pwsh 侧各跑同一套用例）**、`check-update` 自检、`healthcheck --online`、两侧判定对照、`contrast` 自检。全量优先交给它，本地只跑受影响子集，发布前看徽章绿即可。
