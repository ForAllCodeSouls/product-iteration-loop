# product-iteration-loop

![ci](https://github.com/ForAllCodeSouls/product-iteration-loop/actions/workflows/ci.yml/badge.svg)

> v1.13.0 · 零依赖（Node >= 21 / PowerShell 5.1+）· 一份技能，覆盖网页 / 小程序 / 桌面 / Android / 服务端五类产品形态

一个交给 AI Agent 用的「多端产品持续迭代」Skill：把「改代码 → 验证 → 交付 → 沉淀」固化成可执行的门禁流程，而不是靠临场发挥。

适用：网页 / H5 / 后台面板 / 小程序 / 桌面客户端 / Android / 服务端与前后端一体项目。

## 它解决什么

- **改完不知道算不算好**：UI 清单、交付清单、安全清单，逐条带验法。
- **同类坑反复踩**：`references/lessons-learned.md` 是索引 hub（症状速查表 + 分片索引），条目按域分到 `lessons-write-install / lessons-data-backend / lessons-env-ship / lessons-gates-ui`，查到只读命中那几百字。
- **声称验证其实没验证**：零依赖脚本做真门禁。
  - `scripts/audit-skill.*` — 技能自检（字数预算 / 引用完整性 / 经验索引一致性）
  - `scripts/check-update.mjs` — 版本新鲜度（本地 vs GitHub 上游；连不上就跳过，不报错）
  - `scripts/bind-project.mjs` — 项目绑定（`.pil-state.json` + `AGENTS.md` 托管区块，用过一次就一直用）
- `scripts/suggest-track.mjs` — 跨模型建议台账（别的模型提的建议到底进没进正文，`--check` 说话）
  - `scripts/viewport-check.mjs` — 多视口访问测试（电脑 / 平板 / 手机，走 CDP 真截图）
  - `scripts/security-check.mjs` — 暴露面体检（敏感路径 / 堆栈泄露 / SPA 兜底指纹）
- **不知道这一轮该花多少力气**：精力档位 / 额度档位四档（极省 / 省 / 标准 / 重），先定覆盖面再动手，档位不降低红线。
- **只在自己机器上验过**：环境矩阵把 OS / 运行时版本 / 浏览器内核 / 视口 / 弱网 / 编码时区 / 权限 / 无障碍逐维列出，P0 不漏，未验必须写明。
- **没人提问就停摆**：`references/iteration-charter-50.md` + 巡检轮指针，每轮 1 条做深（3 条并做容易变成 3 个半成品）。
- **别的模型提的好建议说完就散**：`PIL-SUGGESTION` 建议块 + `references/pending-suggestions.md` 台账 + `suggest-track.mjs --check`，没落地的会被再次提醒，不会因为换了模型就丢。

## 效果图（真实截图，非 AI 生成）

下面 4 张是对一台真实运行中的 Arca Panel 0.9.4 实例（`127.0.0.1:8799`）用无头 Chromium 直接抓屏，没有 AI 生成、没有修图拼接，文件带原始 SHA256。桌面 1440×900、手机 390×844 各明暗两版，正好对应技能要求的两类验收视口。

| 桌面 1440×900 · 浅色 | 桌面 1440×900 · 深色 |
|---|---|
| ![桌面浅色](docs/screenshots/01-panel-desktop-1440x900-light.png) | ![桌面深色](docs/screenshots/02-panel-desktop-1440x900-dark.png) |

| 手机 390×844 · 浅色 | 手机 390×844 · 深色 |
|---|---|
| ![手机浅色](docs/screenshots/03-panel-iphone-390x844-light.png) | ![手机深色](docs/screenshots/04-panel-iphone-390x844-dark.png) |

复现方式（同一份技能脚本即可产出同类截图）：

```bash
node scripts/viewport-check.mjs http://127.0.0.1:8799 --out ./vp-report   # 10 视口 × 明暗，全量
```

截图清单：

- `docs/screenshots/01-panel-desktop-1440x900-light.png` — 2880×1800（2x），289 KB
- `docs/screenshots/02-panel-desktop-1440x900-dark.png` — 2880×1800（2x），351 KB
- `docs/screenshots/03-panel-iphone-390x844-light.png` — 780×1688（2x），160 KB
- `docs/screenshots/04-panel-iphone-390x844-dark.png` — 780×1688（2x），188 KB

## 目录

```
SKILL.md                    主文件：触发场景、五形态路由、门禁流程、硬约束
CHANGELOG.md                版本历史与回滚方式
references/
  ui-checklist.md           UI 与交互检查清单
  delivery-checklist.md     交付前检查清单
  security-checklist.md     安全加固清单（8 节 60+ 条）
  env-matrix.md             环境矩阵（11 技术维度 + 10 类使用者场景，含 P0/P1/P2 与声明块）
  cross-model-feedback.md   跨模型建议回流（PIL-SUGGESTION / PIL-REMIND / 核验算法）
  pending-suggestions.md   未落实建议台账（唯一清单，S-xxxx）
  apple-design.md           Apple HIG 迁移来的设计评审标准（八原则 / 五透镜 / 数值 token / 报告格式）
  apple-style.css           苹果质感 token 与组件样式，整段可粘进 <style>
  file-map.md               文件分工与触发条件（开工读一次）
  lessons-learned.md        经验库索引 hub（32 条症状速查 + 分片索引 + 检索口诀）
  lessons-write-install.md  分片：写盘/安装/编码/模板（第 1,2,6,13,14,15,18,24,26 条）
  lessons-data-backend.md   分片：SQLite/事务/Fake/错误响应（第 7,8,9,10,21 条）
  lessons-env-ship.md       分片：真机/多环境同步/副本回滚/预压缩资源（第 11,16,17,19,22,25,28,31 条）
  lessons-gates-ui.md       分片：门禁/章程轮转/按钮点得到/撤销还原/并发（第 3,4,5,12,20,23,27,29,30,32 条）
  iteration-charter-50.md   长期迭代章程 50 条落地表
  project-patterns.md       项目形态识别与对应策略
  project-agents-template.md 子 Agent 分工模板
  feature-backlog-catalog.md 候选功能方向池
  skill-evolution.md        技能自我演进规则
scripts/
  audit-skill.sh / .ps1     自检（Linux / Windows）
  check-update.mjs          版本新鲜度检查（四态，24h 缓存，不可达即跳过）
  bind-project.mjs          项目绑定 / 绑定探测（--check），让技能跨会话不被忘
  suggest-track.mjs         跨模型建议台账（--check 有未落地退出 10，--add/--done/--reject 回填）
  viewport-check.mjs        多视口检查（Node >= 21，零依赖，CDP）
  security-check.mjs        安全体检（Node >= 21，零依赖）
  contrast.mjs              WCAG 对比度实算（半透明自动叠加，不达标退出 10）
  check-charter-refs.mjs    章程落点核验（章节名与文件必须真实存在，由 audit 自动调用）
  vp-fixtures/              三态夹具（不安全 / 加固 / SPA 兜底）
```

## 快速开始

```bash
# 技能自检
bash scripts/audit-skill.sh --quick
powershell -File scripts/audit-skill.ps1 -Quick

# 版本新鲜度（GitHub 不可达则一行 UNKNOWN 后跳过，退出码仍为 0）
node scripts/check-update.mjs            # 有缓存时 24h 内直接命中
node scripts/check-update.mjs --force    # 强制联网
node scripts/check-update.mjs --json     # 交给其它脚本消费

# 项目绑定：跑一次，之后任何会话进入该项目都不会漏掉本技能
node scripts/bind-project.mjs           # 绑定当前目录（写 .pil-state.json + AGENTS.md 托管区块）
node scripts/bind-project.mjs --check   # 只读探测：已绑定退出 0，未绑定退出 1

node scripts/suggest-track.mjs --check  # 有没有跨模型建议还没落地（有则退出 10）
node scripts/suggest-track.mjs --list   # 看台账全部条目

# 多视口检查（先起本地服务）
node scripts/viewport-check.mjs http://127.0.0.1:8080 --out ./vp-report

# 安全体检（默认只放行本机/私网，外域需显式授权）
node scripts/security-check.mjs http://127.0.0.1:8080 --out ./sec-report
node scripts/security-check.mjs https://example.com --allow-host example.com
```

## 设计约束

- 零运行时依赖，只用 Node 标准库 + 系统已装 Chromium/Chrome。
- 正文预算 40,000 字符，超了往 `references/` 下沉，不靠堆规则。
- 只补缺口：新增规则前先检索是否已有同类，能合并就合并。
- 不替代专业安全测试：脚本只覆盖被动响应特征，爆破 / 越权 / SSRF 等仍需手工。

## 安装

**Windows 一键安装 / 更新**（推荐，可反复执行）：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

它会从 GitHub 拉取最新 main，只覆盖 SKILL.md / CHANGELOG.md / 
eferences / scripts，**保留本地 _state（巡检指针）与 _archive（历史备份）**，覆盖前自动备份旧版 SKILL.md，最后跑一遍自检。指定目录用 -Target "<路径>"。

**手动安装**：把本目录放进 Agent 的 skills 目录，例如：

- Windows：`%LOCALAPPDATA%\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\`
- Linux / macOS：`~/.doubao/agent_mode/workspace/.user_skills/`

Agent 会在涉及产品迭代、网页验收、安全加固时自动加载。
## 测试与 CI 分工

- **小改不测**：错字、措辞、注释、示例、README 文案，只跑 `--quick` 审计。
- **选择性测**：只碰一个模块时，跑该模块用例 + 上下游冒烟一条。
- **发布前必测**：走发布、动授权/安全/门禁/落盘/依赖，全量用例 + 真启动一次 + 关键路径手点。
- **CI 干什么**：`push`(main) 与 PR 自动跑 `audit-skill.sh`（Linux）和三个 `.ps1` 的语法解析（pwsh）。全量优先交给它，本地只跑受影响子集，发布前看徽章绿即可。
