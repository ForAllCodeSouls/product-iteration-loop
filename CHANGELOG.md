## 1.31.56 — 2027-01-02

四条，其中最后一条是用户新提的：

- **人为行为全遍历（新规则）**：`SKILL.md`「多端 UI」加第 4 条判据——截图只证明画对了，不证明点得动；每个可交互元素按真人动作逐条走（hover / 左键 / 右键 / 双击 / 长按 / Tab+Enter / Esc / 点遮罩 / 中文与 emoji / 超长粘贴 / 连点两次 / 慢网 2-5s / 断网恢复）。细则进新文件 `references/interaction-sweep.md`：DOM 枚举可交互元素的脚本、12 类控件各自的期望、键盘与触摸整链、时序与失败路径、逐条记录格式、「什么改动必须整轮走」分级表。
- **`plan-gates` 耗时改用实测值**：新增 `--record A=205,C=5`（写 `_state/gate-timing.json`，本机产物不进仓库），建议里用实测并标注「实测/默认」；没实测才退回内置默认。
- **`check-registry` 第 13 条**：references 里出现的 `check:<id>` 必须是审计真实存在的校验 id（改 id 忘改文档，规则就变成假承诺）。
- **`install.ps1` 装完打印各副本版本**：装好的版本 | sibling 副本 | `versions.json` 的 vm，有分叉直接黄字点名——「装了但那份还是旧版」不必等跑错才发现。

- **解释器不再假设在 PATH 上**：受限沙箱里 \`powershell\` 名字解析不到、exe 却在 System32，\`gate-selftest\`/\`healthcheck\` 直接报「环境问题退出 2」，把干净的副本判成误报。现在按 \`PIL_POWERSHELL\` → PATH → System32 完整路径 → \`pwsh\` 依次回退。

守护同步：gate-coverage 新增 4 组锚点（实测耗时、check: 反查、版本对照、全遍历判据必须落在正文且参考文件有右键/连点），gate-selftest 加 4 条造错用例（55 → 59）。references 27 个文件（含 1 个样式资产）。

## 1.31.55 — 2027-01-02

- **行尾守护扩到整个 scripts 目录**：1.31.54 给 `audit-skill.ps1` 打补丁时混进了 CRLF，提交时 git 静默归一化成 LF、本机门禁全绿全看不出差异——只守 `install.ps1`/`update.ps1` 不够。现在根目录与 `scripts/` 的 ps1/sh/mjs 一律纯 LF（`scripts/vp-fixtures/` 例外，那里故意放了带 CR 的样本）。顺手把 `audit-skill.ps1` 归一化成 LF。
- 守护加 1 条造错用例（54 → 55）。

## 1.31.54 — 2027-01-02

上一轮自列的三条待办，一次做完：

- **审计拆出 `changelog-version`**：`changelog-top` 现在只回答「顶段标题在不在」，版本是否等于正文归 `changelog-version`。以前一条校验背两件事，出红时分不清是「没写顶段」还是「版本没跟」；另外顶段标题缺失以前是**静默通过**，现在会红。校验 id 19 → 20，两份脚本 + `gate-registry` 登记行 + `rule-coverage` 两行同步。
- **`plan-gates` 夹具跟着目录自动扩充**：除 16 条手写夹具外，扫描 `references/`（期望 B）、`scripts/` 的 mjs/sh/ps1（期望 A）、`scripts/vp-fixtures/`（期望 A）自动生成夹具，新加文件不必再手工补表；自动夹具为空直接退出 10（等于扫描逻辑被拆了）。
- **`update.ps1` 轮询加次数预算**：未登录 `api.github.com` 每小时只给 60 次，卡住的轮询会把额度悄悄吃光、之后所有查询 403 却看不出原因。现在最多 24 次，结束时报「N 次请求 / 花了几秒」。

守护侧同步：gate-coverage 新增「自动夹具与 changelog 拆分」「轮询有次数预算」锚点；gate-selftest 加 3 条造错用例（51 → 54）。

## 1.31.53 — 2027-01-02

三处「平时没人看、出事才发现」的兜底：

- **check-update 对照两侧版本**：读 `versions.json` 的 local/vm，本机与云主机登记版本不一致就打 `[SIDES]` 点名落后那一侧。以前 vm 那一半只有审计「另一侧没同步」会 WARN，平时没人看，差一个版本要等装错才发现。
- **install.ps1 装前查磁盘剩余**：打回滚快照前先看目标盘剩余空间，不足 ~24 MB 直接报 `not enough disk space` 并保持目标不动。装在快满的盘上会半路失败、留下半份技能，比没装更坑。
- **CI job 加 `timeout-minutes: 20`**：这套门禁正常 4-6 分钟跑完，卡住就是真出问题；没有上限会白占默认 6 小时。

守护侧同步：gate-coverage 新增「check-update 有两侧对照」「CI 有超时上限」两条检查，install.ps1 锚点加「装前查磁盘」；gate-selftest 加 3 条造错用例（48 → 51），全部先造错确认能拦住再放行。

## 1.31.52 — 2027-01-02
- `install.ps1` 的 `_archive` 清理修两处：①上限不再常量 200 MB，改成 `Get-ArchiveCapMB`——按快照所在盘剩余空间算（free/50，夹在 50~200 MB），调用方显式给 `-MaxArchiveMB` 时取两者小的；②排序改用文件名里的 `yyyyMMdd-HHmmss`（`Get-SnapshotStamp`），没有时间戳才退回 `LastWriteTime`。
- ②这条对应真后果：手工拷进来或从备份恢复的旧快照带的是「现在」的修改时间，按修改时间排它就是最新的，反而把真最新那份剪掉——留着最旧的、扔了最新的，回滚点直接错位。
- 剪枝输出现在报出实际生效的上限与磁盘剩余（`cap 200MB (disk free 42GB)`），免得「清理过了」却说不清按什么标准清的。
- 功能验过：造 4 个假快照（其中 1 个名字最旧但修改时间最新），`-PruneOnly -KeepSnapshots 2` 剪掉的正是两个旧时间戳的，留下 1.30/1.31 两份。
- 守护加 3 个锚点（自适应上限、名字时间戳排序、报出上限与剩余），`gate-selftest` 加 2 条用例（剪枝只看修改时间 / 上限改回固定值），用例 46→48，基线同步。
## 1.31.51 — 2027-01-02
- 修 1.31.50 装完即踩的坑：`--check` 的自证整段排在「读改动清单」之后，于是没有 `.git` 的运行时副本一跑就 `[FAIL] 读不到改动清单` 退出 1。自证不该依赖 git：现在 `--check` 拿不到清单就按空清单继续，照常跑 16 条夹具。
- 守护补一条**行为**验证（不只是查字符串）：在系统临时目录（没有 `.git`）里真的执行一次 `plan-gates --check`，非 0 就 FAIL。造错验证：把 `if (check) files = []` 的兜底去掉 → 守护立刻报「脱离 git 仓库时失败（退出 1）」，还原即绿。
- `gate-selftest` 用例「plan-gates 自证依赖 git 清单」，用例 45→46，基线同步。
## 1.31.50 — 2027-01-02
- 分级器补上「自证」：`node scripts/plan-gates.mjs --check` 拿 16 条夹具路径断言档位——`scripts/*`、`install.ps1`、`update.ps1`、`.gitattributes`、`.github/*`、`scripts/vp-fixtures/*`、`docs/*.bin`、`tools/*.py` 必须全量档，`SKILL.md`/`versions.json`/`references/*` 最多结构档，`*.md`/`*.css` 才是文案档；任何一条不符退出 10。
- 上一版它只「给建议」，建议被改松了本机全绿，只在真错漏过去时才疼——这是「门禁要能造出失败」这条规矩落到分级器上。
- CI 新增一步跑 `--check`；`gate-coverage` 同时钉住三件事：`--check` 存在、失败退出码是 10、`ci.yml` 里真的调了它。删了任何一件都 FAIL。
- `gate-selftest` 用例「CI 不再跑 plan-gates 自证」，用例 44→45，基线同步。
## 1.31.49 — 2027-01-02
- 新增 `scripts/plan-gates.mjs`：按改动文件给出档位与命令。以前「这轮该跑几道门」是每轮临时拍，拍松了就漏测、拍紧了就把十几分钟耗在改一行文案上。现在输出 `文案 / 结构 / 全量` 三档 + 该跑的命令 + 各步耗时（本机 5s / 8s / 210s 量级）。
- 分级只看「这道门能不能发现这类错」，不看改动大小：`scripts/`、`install.ps1`、`update.ps1`、`.gitattributes`、`.github/` 一律全量档，因为错会静默放行。
- 三条兜底都钉死了：未知路径（fail-safe）按全量算；`docs/` 里只有 `.md/.json/.css/.txt` 才算文档——首版按目录名放行，`docs/*.bin` 被误判成「结构档」当场发现并改掉；拿不到改动清单就报错退出，不假装「没变化所以不用测」。
- 它只建议不拦人，退出码恒 0（除了读不到清单）；发布前的全量规定不受影响，正文里写明这一点，免得被当成「可以跳过发布前全量」的许可。
- 登记齐了：`file-map` 一行、`audit-skill.ps1`/`.sh` 必检清单 15→16、`gate-coverage` 新增一组兜底锚点、`rule-coverage` 一行「分级器不许降级未知改动」、`gate-selftest` 用例「plan-gates 把未知路径降级成轻量档」，用例 43→44。
## 1.31.48 — 2027-01-02
- 二进制后缀的守护从「固定白名单」改成「扫仓库里真实存在的」。原白名单只有 png/zip/db，加个 `.wasm`、`.7z` 会被 `* text=auto eol=lf` 当文本做行尾转换而损坏文件。
- 第一版扫描按后缀名排除文本，结果把 `scripts/vp-fixtures/insecure-site/` 里的 `.env`、`.map`、`.php` 误判成二进制（它们都是纯文本 fixture）——踩到「用文件名猜内容」的老毛病。改成看内容：含 NUL 字节、或整文件不是合法 UTF-8 才算二进制。
- 第二版还有个 bug：在 8 KB 处截断再解码，截在多字节字符中间会误判成非法 UTF-8，把纯文本 `.md` 当成二进制。改成整文件解码（文件都很小）。这条已写进代码注释，免得下次又「省那一点内存」。
- 现在的结果：仓库里真实检测到 1 种二进制后缀，`.gitattributes` 已覆盖。造错验证：往 `references/` 塞一个带 NUL 的 `probe.wasm` → 报「没把仓库里真实存在的二进制后缀标 binary：wasm」。
- `gate-selftest` 加用例「新增二进制后缀没进 .gitattributes」，用例数 42→43；`gate-cases` 同步。
## 1.31.47 — 2027-01-02
- 两处 `git push` 也带上网络预算（`@netBudget`：低速 1000 B/s、连续 15 s 判死）。上一版只给 `ls-remote` 预检加了预算，push 还是裸的——断网时它照样能挂几分钟，等于预检白做。门禁加锚点「推送也带网络预算」（`@netBudget -c credential.helper=`），删掉即 FAIL。
- `.gitattributes` 补二进制规则（png/jpg/gif/ico/webp/zip/gz/pdf/db 显式 `binary`）。上一版只写 `* text=auto eol=lf`，通配规则会把图片和压缩包当文本做行尾转换——真加载一张 png 就会坏。`gate-coverage` 现在要求 png/zip/db 三类必须显式 binary，造错验证：删掉所有 binary 行 → 报「没把二进制后缀标 binary」。
- `gate-selftest` 加用例「.gitattributes 没标二进制后缀」「update.ps1 的 push 没带网络预算」，用例数 40→42；`gate-cases` 同步。
## 1.31.46 — 2027-01-01
- 给 `ls-remote` 预检加低速预算：`-c http.lowSpeedLimit=1000 -c http.lowSpeedTime=15`，连续 15 秒低于 1 KB/s 就判死。上一版加了预检但没给预算——断网时它默认能挂几分钟，比原来等 push 还难受，等于把「闷头重试」换成了「闷头等待」。
- `.gitattributes` 进守护：`gate-coverage` 现在要求它存在、且正文含 `eol=lf`。理由：上一版把「发布脚本必须纯 LF」写成门禁，但行尾规则只靠仓库配置还不够——`core.autocrlf` 开着时任何机器检出都会改回 CRLF，那门禁就是假红。规则必须在仓库里。造错验证：删掉 `.gitattributes` → 报「缺 .gitattributes：行尾规则没锁进仓库」。
- `gate-selftest` 加用例「.gitattributes 被删导致行尾不再锁定」，用例数 39→40；`gate-cases` 同步。
- 又踩一次同源问题：给 `update.ps1` 写中文注释立刻被「含中文却无 BOM」拦住——这个文件刻意保持纯 ASCII（不带 BOM），注释也得用英文。已改成英文；这条不用新门禁，现有 BOM 校验已经管住了。
## 1.31.45 — 2027-01-01
- 新增 `.gitattributes`（`* text=auto eol=lf`，并把 ps1/sh/mjs/md/json/css 显式锁到 LF）。原因：1.31.44 刚给发布脚本加了「必须纯 LF」的门禁，推送时 git 就警告「LF will be replaced by CRLF」——同一台机器只要重新检出，`update.ps1` 就会变成 CRLF，门禁立刻假红，而且每次 diff 整文件重写。锁在仓库里比锁在每台机器的 `core.autocrlf` 上可靠。
- 同时把本机仓库的 `core.autocrlf=false`、`core.eol=lf` 设上（这是机器配置，不进仓库；`.gitattributes` 才是给别人用的那一份）。
- 这条不改门禁：`gate-coverage` 的「发布脚本必须纯 LF」保留，`gitattributes` 只是让它在任何机器检出后都成立。
## 1.31.44 — 2027-01-01
- 推送前先探远端：`update.ps1` 在动手推送之前跑一次 `git ls-remote origin refs/heads/<branch>`（只有几百字节，远轻于 fetch）。探不通就直接中止并说明「链接不通，推送未尝试」，不再闷头重试一整轮——上一轮就因为链路抖动连报 5 次失败，事后才知道提交根本没问题；探通了且远端已经是我们的 sha，则直接跳过这次必然 no-op 的 push。
- 这条进门禁：`gate-coverage` 新增锚点「推送前先探远端可达」（`ls-remote origin`），删掉即 FAIL；`gate-selftest` 加用例「推送前不再探远端可达」，用例数 38→39。
- 补一条我上一轮踩的坑：补丁把 238 个 CRLF 混进 `update.ps1`（原本全 LF），同时写进中文注释导致「含中文却无 BOM」——`gate-coverage` 的编码检查当场拦住了 BOM 那条，但行尾没人管。现在编码项追加「`install.ps1`/`update.ps1` 必须纯 LF」，并加用例「update.ps1 混进 CRLF 行尾」。造错验证：把全文换成 CRLF → 报「发布脚本必须纯 LF，这些含 CRLF：update.ps1」。
- 顺手记下一条操作经验（已在 `gate-registry` 的改法里生效）：造错验证后**不要用 `git checkout --` 还原未提交的改动**，那会把同一次未提交的补丁一起抹掉；先 `Copy-Item` 备份再改坏，或者用 `git stash` 兜住。这一轮我又因此重打了一次 `ls-remote` 补丁。
## 1.31.43 — 2027-01-01
- 推送失败不再只报「失败」：`update.ps1` 的 push 失败分支现在明说「本地提交是安全的、远端**可能已经收了**」，并给出核对命令（`git fetch origin <branch>` 后比 `HEAD` 与 `origin/<branch>`）。起因是 1.31.42 那轮 `git push` 连报 9 次 exit 128，事后 fetch 却显示远端已经是我们的 sha——只看退出码会让人重提交、白等一轮。
- 这条也进了门禁：`gate-coverage` 新增锚点「推送失败须提示可能已落地」（`MAY already have it`），删掉就 FAIL。造错验证：把提示整行删掉 → 报「update.ps1 的发布守门被拆了：缺 推送失败须提示可能已落地」。
- 修我上一轮自己造的格式事故：补丁漏了换行，6 个 CHANGELOG 版本标题被压进上一段正文同一行（标题前面只剩一串缩进空格）。肉眼还看得见分级，但脚本再也不能按行首 `## ` 切段，`changelog-top` 只认第一段。已全部改成独占一行。
- `check-registry.mjs` 加第 12 条：全文不许出现「行内字符 + ## 版本号」，专门拦这种「打补丁漏换行」。造错验证：把顶段标题压进上一行 → 报「CHANGELOG 有 1 个版本标题和正文粘在同一行」。
- `gate-selftest` 加用例「CHANGELOG 版本标题和正文粘成一行」，用例数 36→37；`gate-cases`、`file-map.md` 同步。
## 1.31.42 — 2027-01-01
- `trigger-eval.md` 增加「词表」段：18 行把 `description` 里的每个触发词追到「因为哪条原话、哪个版本补的」（如 `看着办`/`别先问` ← 第 6 条 ← 1.31.40）。以后要删词，先看这张表哪个原话不再成立。
- `check-registry.mjs` 加第 11 条：词表里反引号包着的词必须真的出现在 `description` 里（大小写不敏感）——删描述旧词却忘删表，是最容易发生的脱节，下一个人会以为那词还在生效。
- 造错验证：表里塞一行 `不存在的词` → 报「触发词表里这些词已不在 description 里（删词没同步删表）」；删掉即恢复。当前 19 个词全部命中。
- `gate-selftest` 加用例「触发词表与 description 脱节必须被拦」，用例数 34→35；`gate-cases`、`file-map.md`、`gate-chain.md` 同步。

## 1.31.41 — 2027-01-01
- `check-registry.mjs` 加第 10 条：`description` 上限 700 字符（现在 592），并且没有 description 直接判失败（等于技能不会被自动调用）。理由：描述常驻系统提示词，只增不减会一路膨胀，把真能用上的触发词埋进噪声里；长描述不等于触发准。
- 造错验证：往描述前塞 220 个 `x` → 报「description 有 812 字符，超过 700 上限」，删掉即恢复。
- `gate-selftest` 加用例「description 超过长度上限必须被拦」，用例数 33→34；`gate-cases`、`file-map.md`、`gate-chain.md` 同步；`trigger-eval.md` 写明涨到上限要「删旧词再加新词」。

## 1.31.40 — 2027-01-01
- 按 1.31.39 的评测集实测了一遍 `description`（不靠脑内推演，逐条比对「原话里有没有词出现在描述里」），抓到两条漏唤高危项：
  - 第 6 条「你自己看着办，有问题直接改，别先问我」——这是最常用的一种说法，原描述只写「自主修 bug」，等于没写这种口吻；
  - 第 7 条「顺手把 security 那块过一遍，有没有注入或者越权」——原描述只有中文「安全」，没写 `security` / 注入 / 越权 / 批量扫描。
- 补进 `description` 的具体触发词：自主推进（你看着办 / 别先问我 / 直接改别再问）、安全体检（注入、越权、批量扫描、security）、自研面板项目名（arca-panel / script-panel / promo_panel / hotspotd）、热点与电量、窄屏与暗色、截图与多视口验收、只修 bug 不加功能、跑门禁再发版、版本号核对。补完 10 条触发类全部有词可对，描述 636 字符。
- `trigger-eval.md` 写明这套「零成本自查」办法：某句原话里一个描述词都对不上，就是漏唤高危项，不必真跑模型也能先筛一遍。

## 1.31.39 — 2027-01-01
- 学 Anthropic 官方 `skill-creator` 的「description 优化」做法，新增 `references/trigger-eval.md`：20 条**真实原话**（10 条该触发、10 条不该触发）用来撞 description。触发是否发生只看 description，正文写得再全，没被触发就等于不存在——所以「该用没用起来」只能靠评测集发现，不能靠读正文。
- 不触发类专挑近邻误触（有项目名但只是问项目叫什么、有 xlsx 但只是算环比、有面板但只是问 C 盘清理），「写个快排」这种一眼无关的不算用例。
- `check-registry.mjs` 加第 9 条：`trigger-eval.md` 必须存在，且触发类、不触发类各至少 8 条带序号用例——评测集缩水到两三条等于没验。造错验证：截断掉「不触发类」段 → 报「只有 0 条，少于 8 条，说明不了会不会乱用」。
- `gate-selftest` 加用例「触发评测集缩水必须被拦」，用例数 32→33；`gate-cases`、`file-map.md`、`gate-chain.md` 同步。
- 同类项目里还看过但**没有照搬**的：`skill-optimizer` 的静态诊断、`agents-md` 的多工具入口文件、`parry` 的提示注入扫描、`agentpace` 的工时估算——要么与本技能现有门禁重复，要么解决的是别的问题，避免为「像别人」而加东西。

## 1.31.38 — 2027-01-01
- 把「少占内存」从口头要求变成硬指标。`SKILL.md` 性能章加 1.1 条：任何产物（面板、服务、脚本、客户端）先给常驻 RSS 与空闲 CPU 基线数（服务 <50 MB、桌面/移动端 <80 MB、空闲 CPU ≈0，按项目类型取并写进 `docs/architecture.md`），超基线必须 `[实测]` 说明理由；改完至少给一项指标的前后对比，只报「优化了」不算完成。
- 列了省内存的固定手法：流式读写不整包进内存、大列表用游标/分页不 `all()`、连接与客户端复用、懒加载按需解码、空闲不轮询、任务串行可中断、日志滚动不无限追加；新增依赖先估常驻内存与包体积增量。
- `references/perf-security-playbook.md` 新增「内存与资源：怎么量、怎么省」：Linux `ps`/`top`/`time`、Windows `Get-Process` 差值、Go `ReadMemStats`/pprof、Node `memoryUsage()`、DevTools/`dumpsys meminfo` 各怎么取样；八类常见浪费（整包读、全量 fetchall、空转轮询、每请求新建 client、日志不滚动、缓存无上限、资源预载、随手引库）及改法；交付说明的统一格式 `[实测] 常驻 RSS 38 MB → 24 MB …`。

## 1.31.37 — 2027-01-01
- `check-registry.mjs` 加第 8 条：磁盘上每个脚本都必须同时进 `audit-skill.ps1` 的 `$needQ` 与 `audit-skill.sh` 的 `NEED_SCRIPTS`。此前的「清单一致性」只比对这两份列表**彼此**相同——新加一个脚本、两份都忘加，两边依然一致，于是 install 的 pre-flight 不要求它、审计也不核它在不在，缺文件要等到真正调用那一刻才炸。
- 造错验证：往 `scripts/` 塞一个 `_orphan-probe.mjs`（连 file-map 也不登记）→ 同时报出「没登记」「没进 ps1 清单」「没进 sh 清单」三条，删掉即恢复。
- `gate-selftest` 加用例「脚本进了 file-map 却没进必检清单必须被拦」，用例数 31→32；`gate-cases` 同步；`file-map.md` 与 `gate-chain.md` 计数文案同步。

## 1.31.36 — 2027-01-01
- 拆开 `update.ps1` 第 2a 步的两种失败。1.31.35 发布时 git 网络时断时续，`fetch` 本身失败、`origin/main` 是旧引用恰好等于 `HEAD`，脚本却输出 `HEAD eeca478 vs origin/main eeca478` 又说 `push did not land` —— 自相矛盾，等于没报。
  - `fetch` 失败 → `cannot reach the remote: git fetch exit N (HEAD xxxxxxx)` + 提示「网络不可达，无法确认是否落地」；
  - `fetch` 成功但 `origin/<branch> ≠ HEAD` → 才报 `push did not land`（属于鉴权/被拒）。
- `gate-coverage` 第 14 项加锚点「网络不可达单独报」；`gate-selftest` 加用例「把两种失败合成一句必须被拦」，用例数 30→31。
- 1.31.35 实测过的 6 次重试里，第 3 次正是这条误导路径；现在同样情境会明确说网络问题。
## 1.31.35 — 2027-01-01
- `install.ps1` 每次安装往 `_archive` 丢一份整包快照（约 1.2 MB），从没有人清理，只增不减。现新增 `0b) 清理旧快照`：**只留最新 5 份**；若仍超 200 MB，按时间从旧到新删到限额；**永不删最后一份**（否则出问题就没东西可回滚）。清理在打新快照之前跑。
- 新增 `-PruneOnly -ArchiveDir <目录>` 用于脱离真实安装自测；另加 `-KeepSnapshots` / `-MaxArchiveMB` 两个可调参数。
- 实测三条：8 份 → `pruned 3 snapshot(s), keep 5`；`-MaxArchiveMB 0` → `pruned 4, keep 1`；无事可做 → `pruned 0, keep 1`。
- `gate-coverage` 第 13 项加锚点（必须钉**调用行**而不是函数定义，否则只删调用、留下 `function Invoke-Prune` 也照样命中——第一版就这么漏了）；`gate-selftest` 加用例「删掉清理调用必须被拦」，用例数 29→30。
- `install.ps1` 统一为 LF（原为 CRLF，混写会让 diff 整片飘）；仍保持纯 ASCII（非 ASCII 字节 0）。
## 1.31.34 — 2027-01-01
- 修 `check-update.mjs` 的缓存误报：缓存原本只按 24h 老化，发版后仍复用「发版前那次」的结果（remote v1.31.20 / local v1.31.32），于是刚推完就报 `LOCAL_AHEAD`「本地比远端新，说明有未发布改动」。现缓存必须与当前本地版本一致才复用，版本一变即作废重新联网一次。
- 实测：同一台机器修前 `remote v1.31.20 | LOCAL_AHEAD`，修后 `remote v1.31.33 | UP_TO_DATE`。
## 1.31.33 — 2027-01-01
- 修 1.31.32 发布时暴露的真事故：github.com 当时不可达，`git push` 实际没推上去，但 `update.ps1` 只按退出码判断、结果照样去「等 CI」——等的是一个远端根本不存在的 sha，白烧 480 秒超时，最后报 `CI still running; install aborted`，把网络故障说成了 CI 慢。
- 新增 `2a) 核对推送真的落地`：`git fetch` 后比 `HEAD` 与 `origin/<branch>`，不一致直接中止并说清「push 没到远端（网络或鉴权），什么都没装」。退出码不再被当作唯一证据。
- `gate-coverage` 第 14 项多钉一处锚点（`push did not land`）；`gate-selftest` 加用例「删掉这行核对必须被拦」，用例数 28→29（`gate-cases` 同步）。
## 1.31.32 — 2027-01-01
- `check-update.mjs` 增加「本机各副本版本对照」：一次列出 `LOCALAPPDATA` / `USERPROFILE` / 本仓库三行版本，并点名谁落后（`落后于本仓库：LOCALAPPDATA v1.31.30`）。上一轮 `healthcheck` 第七步只说「N 个文件不同」，看不出副本整份停在哪个版本。
- 软链去重（`realpath`）：云主机 `.user_skills` 指向 `/runtime/user_skills`，别把同一目录报成两份。`--json` 输出多一个 `copies` 字段。
- 落地即踩一个 ESM 坑：脚本是 ESM，`require('node:fs')` 直接抛 `ReferenceError` 被自己的 try/catch 吃掉，于是「副本表」静默不打印——看着没问题，其实一行没读。改成顶层 `import { realpathSync }`。
- 造错验证：把 LOCALAPPDATA 副本的版本行改成 1.31.30 → 表格显示 `v1.31.30` 并给出 `[NEXT] 落后于本仓库：LOCALAPPDATA v1.31.30`；还原后三行一致。
## 1.31.31 — 2027-01-01
- 修副本比对「比了个假」：`.user_skills` 在云主机是个软链（指向 `/runtime/user_skills`），按字符串比路径会把同一份目录当成"第二份副本"，还报「与另外 1 份完全一致」——看着检查过，其实一个文件都没比。现按 `realpath` 去重，云主机正确显示「跳过（这台机器只有一份）」。
- Windows 侧实测能点名两份：改仓库里的 `healthcheck.mjs` 未安装时，输出 `LOCALAPPDATA 副本 1 个文件不同` 与 `USERPROFILE 副本 1 个文件不同`。
## 1.31.30 — 2027-01-01
- 修 1.31.29 第七步的「天天假红」：本机仓库工作区是 CRLF（`core.autocrlf=true`），而 `install.ps1` 装的是 GitHub zip 里的 LF 版本 —— 按字节比，同一份内容只因行尾不同就全报不一致，结果就是被无视。现按 `\r\n → \n` 归一后比内容（与 `check-drift` 同口径）。修前「3 个文件不同」，修后「完全一致」。
- 造错验证过它真会拦：往另一份副本的 `references/ui-checklist.md` 追加一行 → `[参考] LOCALAPPDATA 副本 1 个文件不同（如 references/ui-checklist.md）`；还原后回到「完全一致」。

## 1.31.29 — 2027-01-01
- `healthcheck.mjs` 新增离线第七步「副本一致」：这台 Windows 上技能同时存在两处 `user_skills`（`%LOCALAPPDATA%\...` 与 `%USERPROFILE%\...`），加载哪份取决于平台当下从哪读；此前只有「仓库 ↔ 远端」漂移检查，副本之间谁旧了无人查，而「平台把副本回滚成旧版」是实际发生过的事故。现在逐文件（`SKILL.md`/`CHANGELOG.md`/`README.md`/`versions.json` + `references/` + `scripts/`，跳过 `_state`/`_archive`/`.git`）比对，点名哪份有几个文件不同。首次运行即抓到 LOCALAPPDATA 副本落后 3 个文件。
- 该项与 `--online` 三项同属参考项（不改退出码）：开发中途副本必然落后于仓库，硬拦会天天假红。
- `references/file-map.md`、`references/gate-chain.md` 补上这一步的位置与用途。

## 1.31.28 — 2027-01-01

- **刚装完的审计不再假报警**：`install.ps1` 调审计时置 `PIL_JUST_INSTALLED=1`，`.sh/.ps1` 两侧的 `health-record`
  在校验时把「体检记录落后」降级为 `[WARN]`（附下一步命令），不再 `[FAIL]`。
  起因：每次安装完审计必然红一次 —— 新版本在这台机器上本来就没体检过，把正常状态报成错误，只会训练人忽略审计。
- `update.ps1` 的 CI 守门修了一个致命空转：推送后立刻查 `actions/runs` 时 run 对象还没创建，
  原逻辑 `break` 成 `unknown → 继续安装`，等于守门在最该生效的时刻失效（1.31.27 首次实测就是这样）。
  现在「run 还没出现」会继续轮询直到超时，只有真的读不到（无网/限流）才放行。
- `update.ps1` 另加「远端领先时安全重放」：本地以 API 方式提交过、git 历史落后于远端时，push 会被拒；
  现在 `fetch` → `reset --soft origin/<branch>`（只移 HEAD，工作区保留）→ 重新提交 → 再推，不丢任何本地改动。
- 实测：`update.ps1` 端到端跑通（提交 → 推送 → 等 CI 绿 → 安装 → `post-check ok`）；审计 `WARN` 降级两侧各验一次。
## 1.31.27 — 2027-01-01

- **`update.ps1` 新增「先等 CI，再安装」**（默认开启）：此前顺序是「提交 → 推送 → 立刻 import 安装」，也就是说一个红 CI 的版本
  （门禁被改坏、文件没登记）会当场落到本机成为「当前版本」，而徽章是红的这件事没人看得见。
  现在按本机 `HEAD` 的 sha 轮询 `actions/runs?head_sha=`：绿了才装；`failure` 直接 `throw` 中止安装（本机技能保持原样）；
  超时默认中止，要放行得显式 `-AllowCITimeout`；读不到 CI 状态（无网/限流）只告警不阻断。`-NoWaitCi` 可整体跳过。
- `gate-coverage` 新增第 14 项：`update.ps1` 必须保留「按 head_sha 查 CI / 失败中止安装 / 超时需显式放行」三处，
  防止以后有人为了「快一点」把这道守门删掉。`gate-selftest` 加 1 条用例（删掉中止行必须拦），`gate-cases` 27 → 28。
## 1.31.26 — 2027-01-01

- **`install.ps1` 加装三层安全网**（此前是「先删旧目录、再拷新文件」，任何一步失败就留下半装状态）：
  1. **pre-flight**：解压后先验包完整性（13 个必需文件 + scripts >= 15 / references >= 20），不完整就中止，**目标目录一个文件都不动**。
  2. **回滚快照**：覆盖前把现有 `SKILL.md`/`CHANGELOG.md`/`versions.json`/`README.md`/`references`/`scripts` 打成 `_archive/pre-<旧版本>-<时间>.zip`。
  3. **post-check**：装完再核一遍必需文件 / 计数 / 版本，不一致就用快照整体还原并报错退出。
- 落地即抓到真 bug：原脚本的拷贝清单**只有 SKILL.md 与 CHANGELOG.md**，`versions.json` 和 `README.md` 从来没被更新过 ——
  装完版本号仍是旧的、README 停在旧内容，而这正是 1.31.25 修 README 时想解决的同一个坑。已把两项补进拷贝清单。
- 实测：装到临时目录 → `post-check ok`；重复安装 → 生成 `_archive/pre-1.31.25-*.zip` 快照后仍 `post-check ok`。
- `gate-coverage` 新增第 13 项：`install.ps1` 的 pre-flight / 回滚快照 / post-check 三处锚点与拷贝清单必须同时在（防安全网被悄悄拆掉）。
  `gate-selftest` 新增 1 条用例（删掉回滚段必须拦），`gate-cases` 26 → 27。
## 1.31.25 — 2027-01-01

- **重写 `README.md`**：原文件停留在 v1.13.0，`references/` 只列了 11 个（现 25）、`scripts/` 只列了 9 个（现 15），快速开始里没有 gate/healthcheck 四连，安装段还有一处断行把「references」写成了「eferences」。现在版本号、计数、命令全部对齐当前状态。
- `check-registry.mjs` 新增第 7 条：**README 里不许写死 `vX.Y.Z`**（版本只在 `SKILL.md` 的「当前版本」行说），且 README 指向的 `scripts/`、`references/` 路径必须存在。
  落地即抓到 README 把两条审计脚本写成 `audit-skill.sh|.ps1` 这种简写（不是真路径），已拆成两条真路径。
- `gate-selftest` 新增 1 条用例（往 README 塞 `v1.0.0`，必须拦），`gate-cases` 25 → 26。
## 1.31.24 — 2027-01-01

- `gate-coverage.mjs` 新增第 12 项：**数字型规矩三处对账**。同一份规矩（正文字符预算、余量告警阈值）在 `.sh` / `.ps1` / `.mjs` 里各写一遍，
  谁改一处忘另两处就会出现两套口径。现在脚本里用 `PIL-NUM: key=值` 注释声明数字，本项按 key 汇总，值不一致直接 FAIL。
- 落地即查出真漂移：`audit-skill.sh/.ps1` 的余量告警阈值是 3000（`n > 37000`），`gate-coverage.mjs` 写的是 4000。
  已统一为 4000（审计侧改为 `n > 36000`），三处同值并由 `PIL-NUM` 钉住。
- `gate-selftest` 新增 1 条用例（把 sh 里的 `margin-warn` 改成 3000，必须报三处不一致），`gate-cases` 24 → 25。
## 1.31.23 — 2027-01-01

- `healthcheck.mjs` 第六步不再写死「20/20」：用例数改从 `references/gate-registry.md` 的 `- gate-cases:` 取（`gate-coverage` 已保证它等于实际用例数），读不到显示 `?`。
  此前用例从 20 涨到 22、24，这行数字一直没跟着变，体检单在最需要可信的地方给了个假数字。
- 已实测：`✓ bash 24/24 · ✓ pwsh 24/24（7a71344 success）`。
- 这是纯展示修正，没有新增 FAIL 条件，故按「测试分级」不加门禁用例。
## 1.31.22 — 2027-01-01

- `scripts/check-registry.mjs` 扩到 6 条：新增「references 之间的指路不得悬空」与「经验条目必须有『应执行』与合法『状态』」。
  前者盯的是一类静默腐烂——某份 references 改名后，别的文件里「细则见 x.md」那行就成了死链，而 file-map 只管文件登记、管不到这种互相指路；
  后者盯的是半成品条目：写到一半（缺「应执行」或没标状态）在机器看来与完整条目没区别，检索命中就会照着半句去做。
- 落地即查出真问题：4 条经验（env-ship #25、gates-ui #27、write-install #24/#26）确实缺「状态」，已补为「已验证」；
  `rule-coverage.md` 里的示例占位 `references/xxx.md` 不是真路径，已加入占位豁免，避免把文档样例当死链。
- `gate-selftest` 新增 2 条用例（悬空指路、经验条目缺状态），`gate-cases` 22 → 24；`gate-chain.md` 用例数同步。
## 1.31.21 — 2027-01-01

正文瘦身：SKILL.md 36127 → 27503 字符（预算 40000，余量 3.9k → 12.5k）。做法不是删内容，是把「只有特定场景才读」的成段细则下沉，正文只留判据与指针：

- 「场景速查」整段并入 `references/scene-index.md`（正文留一行：开工先查那张表）。
- 「多端 UI、设计系统与视觉验收」及四个子节并入 `references/ui-checklist.md`；正文改留三条判据（跟真实内容走 / 靠清单不靠记性 / 必须真视口验收）。
- 「性能、稳定性与数据安全」下沉为新文件 `references/perf-security-playbook.md`；正文留三条判据（先量再改 / 不可逆可回滚 / 异常能定性）。
- 「前后端契约与可维护性」下沉为新文件 `references/web-contract.md`；正文留三条判据（先定接口形状 / 一处数据一个来源 / 新增优先可配置）。
- `gate-coverage.mjs` 新增第 11 项：字符预算余量 < 4000 就 `[WARN]`（不 FAIL），避免又拖到快撞线才发现。
- `gate-selftest.mjs` 两条用例跟着正文变短而失效，一并修：预算用例改成按当前长度动态补足到 40001；场景索引用例改成抹掉该文件的全部出现（正文表与下沉附录都提它，只抹一行会漏）。
- `check-registry.mjs` 的路径识别排除通配写法（`scripts/audit-skill.*` 不算路径，避免把表格里的通配当文件）。
## 1.31.20 — 2027-01-01

- 新增 `references/scene-index.md`：场景索引。22 个 references 文档里，每个都必须被某一行「遇到什么事读哪个文件」引用，否则等于永远没人会读到。`SKILL.md` 分工段加了指针（开工扫一眼）。
- `scripts/check-registry.mjs` 扩到第 4 条：扫描 scene-index 的引用覆盖（豁免自己与样式资产），并核对其里写的路径存在。
- `gate-selftest.mjs` 第 22 条用例「场景索引漏了一个文件」；`gate-cases` 21 → 22，`gate-chain.md` 用例数同步。
- `gate-selftest.mjs` 临时目录改 `let` 并加降级：旧目录删不掉（Windows 杀毒/索引器占用）就换一个新目录继续跑，不再把一个陈年锁死目录卡成「门禁永远跑不了」。
## 1.31.19 — 2027-01-01

- 新增 `scripts/check-registry.mjs`：登记反向核对。以前所有跟 `file-map.md` 有关的校验方向都是反的（「清单里的东西存不存在」），于是新加脚本忘了登记、删了文件留着旧行，谁都不报。现在按磁盘扫：每个 `scripts/` 与 `references/` 文件必须在 file-map 有行，file-map 里写的路径也必须真实存在。
- `gate-coverage.mjs` 新增第 10 项守护调用它（硬门禁）；第 9 项「CI 两侧覆盖」的提示语改成不写死用例条数。
- 必检脚本 14 → 15（`.ps1` 的 `$needQ`、`.sh` 的 `NEED_SCRIPTS` 两行分别改，不合并）。
- `gate-selftest.mjs` 第 21 条用例「多了一个没登记的脚本」（往临时副本塞 `scripts/orphan-tool.mjs`，断言守护退出码 1）；`gate-registry.md` 的 `gate-cases` 20 → 21。
- `references/file-map.md` 登记新脚本；`gate-chain.md` 用例数 20 → 21；`SKILL.md` 分工段文件数改为 22 references + 15 scripts。
## 1.31.18 — 2027-01-01

- `healthcheck.mjs` 新增第六步「CI 两侧同判」（`--online` 才有）：读最近一次 CI 记录，打一行 `✓ bash 20/20 · ✓ pwsh 20/20（<sha> success）`。本机只有 PowerShell、云主机只有 bash，两侧同判的事实只有 CI 能证明；查不到（无网/限流）就跳过，仍属参考项不影响退出码。
- `references/file-map.md` 体检单描述补上「六步 + 三项参考」。
## 1.31.17 — 2027-01-01

- `gate-selftest.mjs` 支持环境变量 `PIL_AUDIT_IMPL=sh|ps1` 强制指定验哪一侧审计；CI 里两侧各跑一整套 20 条用例，同一份错的预期结论不再靠「退出码是否相等」间接推断。
- `gate-coverage.mjs` 新增第 9 项「CI 两侧覆盖」：`ci.yml` 少了任一 `PIL_AUDIT_IMPL` 步骤即 FAIL，防止哪天一侧悄悄没人验（本机/云主机各只跑得动一侧，静态查才看得出来）。
- `.github/workflows/ci.yml`：`gate selftest` 拆成 bash 侧与 pwsh 侧两步，各带 env。
## 1.31.16 — 2027-01-01

- 1.31.15 推送后 CI 的 `gate selftest` 报「必检脚本缺失 → 漏判（审计退出码 0）」，查下去是**自己改出来的第二个坑**：给 `.sh` 加 `NEED_SCRIPTS=` 时把 `export PIL_NEED_SCRIPTS=...` 拼到了同一行的行尾注释后面，shell 只当注释丢掉——脚本照常跑通、那句 export 从没执行，于是 `--quick` 读到空清单，「缺脚本」整条校验在 Linux 上静默失效，Windows 侧全绿。
- 修法：`NEED_SCRIPTS=` 与 `export` 拆成两行，清单行不再驮注释。
- `gate-coverage` 新增第 8 项「注释吞命令巡检」：`.sh` 行内 `#` 之后出现 `export`/`set -`/`if`/`for`/`source` 这类命令词 → FAIL；`gate-selftest` 增第 20 条用例「sh 里命令被写进注释」（先把两行拼回去再断言守护红），`gate-cases` 基线 19 → 20。
- file-map / gate-chain / rule-coverage 三处条数与坑源同步。

## 1.31.15 — 2027-01-01

- **新门第一轮就抓到一个真洞**：`parity-check` 在 CI 上跑出「必检脚本缺失」两侧都放行——查下去发现 `scripts-present` 这条校验**只写在 `--quick` 分支，全量审计根本不查**。也就是说 `healthcheck`（走全量）和 CI 的第一步 `bash scripts/audit-skill.sh` 在少一个脚本时都会照样通过，只有人手动加 `--quick` 才看得见。
- 修法：必检脚本清单从分支里提出来，`.ps1` 放到顶部 `$needQ`、`.sh` 放到头部 `NEED_SCRIPTS` + `export PIL_NEED_SCRIPTS`（两处 python 都读同一份），全量模式补 `9f)` 段，缺脚本直接 `[FAIL]`。顺带消掉「同一份清单在两个分支各写一遍」这个必然漂的隐患。
- 复验：`scripts/contrast.mjs` 删掉后 `.ps1` 全量由「通过」变为 `[FAIL] 缺少脚本：scripts/contrast.mjs`；干净副本仍绿。
- `rule-coverage` 里 `scripts-present` 那行补了「清单只写一份、快速与全量同读」的口径。

## 1.31.14 — 2027-01-01

- 新增 `scripts/parity-check.mjs`：两侧判定对照。把技能复制到临时目录，造 6 种已知错（版本不一致 / CHANGELOG 顶段 / 正文伪参数 / 纪律表坏 id / 必检脚本缺失 / 干净副本对照），`.sh` 与 `.ps1` 各跑一遍全量审计，**退出码必须相同**；缺 bash 或 PowerShell 的环境打 `[SKIP]` 退 0，不当失败。
- 动机：CI 只在 Linux 跑 `.sh`，Windows 上只跑 `.ps1`，两边各跑各的、各绿各的——「同一份错一边拦一边放行」这种偏差到今天为止没人看得见。真正的对照只能在同时具备 bash 与 PowerShell 的机器上做，而 GitHub 的 ubuntu runner 两者都预装，所以这道门进 CI 硬判、本机与云主机跳过。
- 报错文案只做参考比对（`[WARN]` 不阻断）：两侧措辞本来会漂，当硬门禁会天天误报；硬判的只有「拦 / 放」这个结论。
- `parity-check.mjs` 同时进两份审计脚本的必检脚本清单（13 → 14 个），`gate-coverage` 的清单一致性、file-map、gate-chain（记为「第五道半，只在 CI」）、rule-coverage 四处登记同步。

## 1.31.13 — 2027-01-01

- `gate-coverage.mjs` 新增第 7 项「编码守护」：含中文的 `.ps1` 必须带 UTF8 BOM（PowerShell 5.1 会按 GBK 读成乱码并把整份脚本写崩）、其余文本文件不许带 BOM（`.sh` 多 BOM 会让 `#!/bin/bash` 失效）。扫 `scripts`/`references`/`docs`/`.github`/根目录，跳过 `.git`、`node_modules`、`_state`、`_archive`、`sec-report`。
- 这一项直接照着一类反复出事的坑装：此前「中文文件被写坏」发生过两次，一次是本机改 ps1 丢 BOM、一次是把 shell 块插进 heredoc，两次本机全绿、要到另一侧才崩。
- 顺带体检结果：`install.ps1`、`update.ps1` 是纯 ASCII 无 BOM，按新规则放行（不强制，一旦加了中文就会在这里被拦），不做无意义改写。
- `gate-selftest` 增第 19 条用例「含中文的 .ps1 丢了 BOM」（先断言原文件真有 BOM，再剥掉），`gate-cases` 基线 18 → 19；`gate-chain`/`file-map`/`rule-coverage` 三份文档的条数与坑源同步。

## 1.31.12 — 2027-01-01

- 新增 `references/rule-coverage.md`（纪律 vs 校验对照表）：逐条回答「这条硬规矩是机器拦的，还是只能靠人」。第一节列 21 条机器可测规矩各自落到哪个 `check:<id>` / `case:<id>`，第二节列 8 条只能人工的规矩并**必须**写清为什么机器拦不住。
- 新增第 19 条校验 `rule-coverage`，快速/全量两侧同判，查三件事：表里引用的 `check:` id 必须真实存在、每条校验都必须至少被一条规矩引用（反向覆盖）、标了 `manual` 的第三格不许空。动机：之前只有「文件之间对不对得上」的门，没有「规矩有没有人守」的门——加了个门没人知道守什么，或写了条规矩但没人查，两种都是隐形。
- `gate-registry` 同步（19 条校验 / `gate-cases` 18），`gate-selftest` 增第 18 条用例「纪律表引用了不存在的校验 id」；正文登记新 reference（references 20 → 21）。

## 1.31.11 — 2027-01-01

- 新增第 18 条校验 `doc-flags`：正文里写的命令行参数必须真的出现在对应脚本里。查的是「文档说 `--quick`、脚本里其实是 `-Quick`」这类坑——照着文档抄命令会直接失败，而结构类校验一条都不会报。只取脚本名之后、行内 `#` 注释之前的参数 token（顺带排除 `--xxx=...` 那句里的减号前缀误判）。
- 两份审计脚本同时加（17 → 18 条），`gate-registry` 同步；`gate-selftest` 增第 17 条用例「正文里写了脚本没有的参数」，`gate-cases` 基线 16 → 17。
- 负例实测：正文加一个 `--fake-flag` → 审计点名 `check-drift.mjs 没有参数 --fake-flag`；还原即绿。
## 1.31.10 — 2027-01-01

- 新增第 17 条校验 `health-record`：`_state/health.json`（体检单跑完自动落的机器可读记录）里的版本必须是当前正文版本。以前「改完版本忘了重跑体检单」只能靠记性，现在审计直接点名「体检记录停在 vX」并 FAIL（快速/全量同判）。
- `healthcheck.mjs` 跑完落 `_state/health.json`：`{version, at, platform, passed, steps[]}`，失败也写（记录的是「这一版跑过」，不是「过了」）。`_state` 已在 `check-drift` 跳过表内，不污染远端比对。
- `gate-selftest` 增第 16 条用例「体检记录停在旧版本」；`gate-cases` 基线 15 → 16。
- 操作口径变了：**升版本后先跑一次 `healthcheck` 刷新记录**（第一次因记录还是旧版会判 FAIL，正是这条校验要的效果），第二次即全绿。
- 修一个刚写进去就犯的错：`healthcheck` 里 `passed` 用到 `failed` 时后者还没声明（TDZ），记录写不进去、只打了个 WARN 就继续——校验读不到记录于是「跳过」，看起来全绿。现在先算 `failed` 再写记录。
- 本轮又踩一次拼接漏换行（`)` 后直接跟 `if`，中间连空格都没有），`gate-coverage` 的粘连巡检补第二种形态（`)` 紧跟小写标识符），已加即拦。
## 1.31.9 — 2027-01-01

- CI 增一步 `node scripts/healthcheck.mjs --online`：把「审计 → 基线守护 → 自检 → 版本核对 → 内容漂移」按发布时同一顺序、同一张表跑一遍。逐条跑和一页跑不是一回事（顺序、接口、退出码汇总都可能错），只有这一张表能证明手工发布时跑的确实是同一条链。版本核对/内容漂移是参考项，CDN 延迟不会把 CI 弄红。
- `gate-chain.md` 补「CI 里也跑同一张表」一段，并把造错条数同步为 15。
## 1.31.8 — 2027-01-01

- 修 1.31.7 的发布事故：新增的 Python 片段末尾没带换行，和 `allow_root_q = (...)` 粘成一行 → 云主机 `bash scripts/audit-skill.sh` 报 `SyntaxError: invalid syntax`（Windows 上审计/自检/守护全绿，因为没人执行那段）。
- `gate-coverage.mjs` 新增第 6 项巡检：`.sh` 的 heredoc 里出现「语句中间夹三个以上空格又接赋值」的行即 FAIL（拼接漏换行的指纹）。负例实测能拦，正常文件放行。
- 经验 37 入库（拼接漏尾换行 → 两行粘连），索引与分片表同步，36 → 37 条。
- `file-map` / `gate-chain` 两处描述补上 CR、heredoc 串味、粘连行三项巡检。
## 1.31.7 — 2027-01-01

- 新增第 16 条校验 `versions-date`：`versions.json` 的 `updated` 必须等于 `CHANGELOG` 顶段那一版的日期。此前只比「版本号对不对」，日期悄悄过期全绿——真实场景是改了三处版本、忘了改日期，日后回头看「这版到底哪天发的」就靠猜。
- 两份审计脚本同时加（ps1 的 `$checkIds` / sh 的 `CHECK_IDS`，15 → 16），`gate-registry` 同步。
- `gate-selftest` 增第 15 条用例「versions.json 的 updated 与 CHANGELOG 顶段不一致」；实测拦住，干净副本仍放行。
- 本轮踩坑：写批量改 ps1 的辅助脚本时忘了给它 BOM，辅助脚本里的中文被按 GBK 读成乱码再写回 ps1，整份审计脚本语法崩。已从远端复原后重做（辅助脚本一律先补 BOM 再执行）。
## 1.31.6 — 2027-01-01

- `gate-selftest.mjs` 加「造错必须真的改到文件」断言：`hashTree()` 对整个临时副本取 sha256，mutate 前后哈希不变即判 `stall`（造错没落地），该用例直接 FAIL 并打印「造错没落地（锚点失效）」。此前锚点失效会静默不改文件 → 审计通过 → 用例被记成「漏判」，然后有人会去改审计把它「修好」。
- 取哈希的时机必须在跑审计**之前**：审计自己会往 `_state` 写基线文件，跑完再比就永远「有变化」，负例实测证实（首次实现即踩此坑，已修）。
- 负例验证：临时把某用例的替换串改成不存在的锚点 → 该用例 FAIL 并显示「造错没落地（锚点失效）」→ 还原后 14 条全绿。
## 1.31.5 — 2027-01-01

- 门禁自检 13 → 14 条用例，补的是**更常见的那种错**：以前只造过「`references/` 里多出一个没登记的文件」，没造过「正文里名字拼错一位」。后者才是日常真实形态（上一轮我就把 `references/gate-chain.md` 写成 `eferences/gate-chain.md`）。新用例把正文里的登记名改错一个字，断言「悬空引用」与「未登记」两条都得拦。
- 基线 `gate-cases` 13 → 14；`file-map` 里「造 13 种」同步改 14 并补上这一条。
## 1.31.4 — 2027-01-01

- 新增 `references/gate-chain.md`：**门禁链一页说明**。代码越来越全，但「哪道门拦什么、拦不住什么、亮红先信哪一行」只散在脚本注释里，接手的人得读源码才能判断。现在一页讲清：五道门分工表、红灯处置顺序、每条门是被哪次真实事故逼出来的。
- `SKILL.md` 门禁段加一行指针（接手必读），`file-map` 同步登记；references 19 → 20。
- 经验库第 35 条（双引号里的反引号是转义符，会吃掉首字母；拼这类文本一律用单引号 here-string），hub 索引与分片表同步。
- 记一笔本轮的坑：用 PowerShell 双引号字符串拼 `+ "`references/…"`，反引号被当成转义符吃掉首字母 `r`，正文里变成 `eferences/gate-chain.md`，审计直接报「references 未在分工表登记」。**拼含反引号/反斜杠的文本一律用单引号 here-string。**
## 1.31.3 — 2027-01-01

- 新增 `scripts/check-drift.mjs`：**内容漂移核对**。此前 `check-update` 只比版本号——正文改了一侧、另一侧没同步，版本号照样一致，「两份一模一样」只是假象（上一轮 sh 的 heredoc 故障就是这么漏过去的：本机改完一切正常，云主机跑起来才知道不同步）。
  - 拉 GitHub `main` 的 tar.gz，在内存里解析 tar（不落盘、不引第三方依赖），与本地目录逐文件比 sha256；文本按 LF 归一，避免 CRLF 噪音。
  - 输出 `[DIFF]`（两边都有但内容不同）、`[LOCAL-ONLY]`（没推上去）、`[REMOTE-ONLY]`（没同步下来）；一把梭找全，不是只报第一个。
  - 联网失败打 `[SKIP]` 并退出 0——离线不该卡住其它门禁。
- `healthcheck` 增第 5 步「内容漂移」，仅在 `--online` 时跑，属参考项不影响退出码。
- 必检脚本 12 → 13 项（两份审计脚本同改）；`SKILL.md` 命令区、文件分工段（13 个 scripts）、`file-map` 同步登记。
## 1.31.2 — 2026-12-31

- 体检单加嵌套防护：`healthcheck` 第 3 步会调 `gate-selftest`，而自检又要验证体检单——不加防护就是无限递归。新增 `--no-selftest` 参数与 `PIL_IN_SELFTEST=1` 环境变量，命中时该步显示「跳过」并说明原因，不计入硬门禁。
- 门禁自检 11 → 13 条用例，体检单第一次有了自己的用例：
  - 「体检单遇审计失败须报失败」：把 `versions.json` 改错（审计必 FAIL），体检单必须非零退出；
  - 「体检单遇守护失败须报失败」：只从 `.sh` 删一条校验（守护必 FAIL），体检单必须非零退出。
  以前体检单把失败的子步骤误汇总成「通过」，整套自检照样全绿。
- `gate-selftest` 加 `runHealthcheck()`、`target: 'healthcheck'`，判定文案按目标打印「审计/守护/体检单退出码」。
- 顺手对齐两处陈旧：`SKILL.md` 文件分工段「11 个 scripts」→ 12；`file-map` 里「造 11 种错误」→ 13 种并补上体检单两条。
- 修 1.31.1 只修了一半：那次的「优先取带版本号那行」只在 `--quick` 生效——全量模式两份审计脚本压根不打带版本号的汇总行，体检单只好退回去取 `[ OK ] skill audit passed`。现在全量模式也打一行 `[OK] vX.Y.Z | N chars | 全量审计通过`，两种模式备注口径一致。
- **踩坑 + 补门禁**：给 `.sh` 加那行汇总时，替换锚点是文件末尾的 `PYEOF` + `exit $fail`，新 shell 块被拼在 `PYEOF` **之前**，直接写进了 `python3 - <<'PYEOF'` 块里。Windows 没有 bash，本机审计 / 守护 / 13 条自检全绿，推上 GitHub 到云主机才 `SyntaxError: invalid syntax`。
  - `gate-coverage.mjs` 加静态巡检：`.sh` 的 heredoc 块内出现 `if [ / fi / done / esac / printf "… / VAR=$( / ; then / 反引号` 一律 FAIL，heredoc 未闭合也 FAIL（负例实测能拦住）。
  - 经验库第 34 条：改 `.sh` 收尾先 `grep -n PYEOF` 确认结束符行，新 shell 块插在它之后；改完必须去云主机跑一次 `bash -n` 或全量审计。hub 索引与分片表同步。
## 1.31.1 — 2026-12-31

- 修体检单备注取错行：Windows 的 ps1 收尾打印 `[ OK ] skill audit passed`，Linux 的 sh 收尾打印 `[OK] 章程落点全部有效`，原来只取「最后一条判定行」，于是在云主机上 Audit 那格显示的是章程结论而不是版本行。现在优先取带版本号那行（`[OK] v1.31.1 | ...`），两侧显示一致。
## 1.31.0 — 2026-12-31

- 新增 `scripts/healthcheck.mjs`：**一页体检单**。四个门禁分散在几条命令里，每次发布我得自己记着跑哪几个，漏一个就是「以为检查过了」。现在一条命令跑完，输出表：步骤 / 结果 / 耗时 / 备注。
  - `node scripts/healthcheck.mjs`：审计（全量）+ 守护 + 自检，离线约 1 分钟；
  - `--quick`：审计换快速版，约 45 秒（自检本身占大头约 43 秒）；
  - `--online`：追加 `check-update --force` 联网核对版本，只作参考（push 前出现 LOCAL_AHEAD 属正常），不影响退出码。
  - 硬门禁任何一项不过，退出码 1 并指名是哪一步。
- 必检脚本 11 → 12 项（两份审计脚本同改）。
- 顺手记一笔：本轮写文件时把 Windows 绝对路径当成了云主机上的相对路径，在云主机技能目录里又造出一个名字带反斜杠的文件——正是 1.30.5 加的「根目录未登记文件」那条门禁要拦的形状；已用路径守卫删除。跨环境写文件前先确认当前 env。
## 1.30.9 — 2026-12-31

- **门禁自检终于也验守护脚本自己**。此前 9 条用例全在验审计脚本，`gate-coverage` 被改坏、清单解析失效，它照样打印「通过」——守护自己没人看。
- `gate-selftest` 加 `runCoverage()` 与用例目标（`target: 'coverage'`），用例 9 → 11：
  - 「只从 .sh 删一条校验」：两份清单不一致，守护必须 FAIL；
  - 「两份脚本都删一条校验，登记表没改」：守护必须点名指出被削弱的是哪条。
- 基线 `gate-cases` 9 → 11；`file-map` 里「造 9 种错误」同步改为 11 种。
## 1.30.8 — 2026-12-31

修的是 1.30.7 发布后立刻暴露的两个洞：

- **`audit-skill.sh` 行尾混进 CR，云主机上直接 `syntax error near unexpected token`**。根因是我给 sh 插 `--list-checks` 分支时用了 CRLF，而 bash 会把行尾 CR 当成命令的一部分。已整文件归一为 LF。
- **9 条门禁自检全绿，却没发现审计脚本已经跑不起来**：`gate-selftest` 把退出码 2 一律当「环境缺依赖」跳过，语法错误（退出码 2）就被悄悄放行。现在只有输出里明确出现 `command not found` / `No such file or directory` / `Permission denied` 才算跳过，其它退出码 2 算硬故障。
- `gate-coverage.mjs` 新增 `.sh` 行尾 CR 巡检：检出即 FAIL，直接在 Windows 上就能拦住这类「Linux 才会炸」的写法。
- 经验教训：门禁一旦把「失败」和「跳过」混为一谈，它拦住的只是它自己看得懂的那部分错误。
## 1.30.7 — 2026-12-31

- 门禁守护从「数总数」升级成「比对是哪几条」：两份审计脚本各声明一份校验清单（`audit-skill.ps1` 的 `$checkIds` / `audit-skill.sh` 的 `CHECK_IDS`，15 条），`gate-coverage.mjs` 改为按清单比集合。
  - 两份脚本清单不一致 → FAIL（以前只改一边没人管，跨平台同一套判定会悄悄变成两套）；
  - 登记在案但脚本里没有了 → FAIL，并指名是哪条被删（以前只知道总数变少，不知道少了哪个）；
  - 新增了但没登记 → WARN 提醒补 `gate-registry.md`。
- 两份脚本加 `--list-checks` / `-ListChecks`，随时能打出当前校验清单，方便和登记表对照。
- 守护脚本改成纯读源码、不启动子进程，所以 Windows 上也能校验 `.sh` 那侧的清单（以前只能在本机信 ps1）。
- `references/gate-registry.md` 换成清单格式（`- audit-checks: ...` 一行 + `- gate-cases: 9`），并写明「校验 id 按拦什么起名，不按实现方式」。
- 三条负例实测：只从 .sh 删一条 → `[FAIL] 清单不一致：只在 .ps1（stray-root）`，退出码 1；两份都删但登记没改 → `[FAIL] 门禁被削弱：…stray-root`，退出码 1；两份都加新校验但没登记 → `[WARN] 新增校验未登记：draft-guard`，退出码 0。
## 1.30.6 — 2026-12-31

- 新增 `scripts/gate-coverage.mjs`：门禁基线守护。审计脚本和自检用例都是我自己在改，删掉一条校验或一个用例跑起来毫无异常——门禁悄悄变松没人知道。现在把「审计 [FAIL] 校验点 15 条 / 自检用例 9 条」记进 `references/gate-registry.md`，低于基线直接 FAIL，高于基线 WARN 提示同步数字和 CHANGELOG。
- `gate-selftest` 用例 8 → 9：补「SKILL.md 涨过字符预算」。体积是 40,000 字符的硬上限，此前没有任何用例验证这条真能拦住。
- 必检脚本 10 → 11 项（新增 `scripts/gate-coverage.mjs`）（两份审计脚本同改），CI 在 `gate selftest` 之前加 `gate coverage` 步骤。
- 顺手修 `references/file-map.md` 里 gate-selftest 那行的两处陈旧：写的是「4 种错误」（实际已 8→9 种）、脚本名漏了首字母（`udit-skill.*`）。
- 经验库 32 → 33：补「批量改 ps1 丢 BOM 导致整脚本语法崩」（本次真实踩到，报错行还不在改动处）。
## 1.30.5 — 2026-12-31

- 审计新增「根目录有未登记的文件」硬校验（白名单 7 个根文件 + 目录不限）：起因是本轮我自己把一条 Windows 绝对路径误写成文件，落到了 Linux 技能目录里，审计完全没吭声——因为只查 references 登记，不查根目录多出来的东西。现在多余文件会 FAIL，两份脚本的快速/全量分支都查。
- `--quick` 也补齐这条，避免又出现「只有全量才拦」的旧毛病。
- `gate-selftest` 用例 4 → 8：补 hub 超 8k、references 未登记、必检脚本缺失、根目录多余文件。干净副本对照仍保留，防误报。
- 场景速查表补 4 行：跨模型建议回流、下一轮做什么、项目缺 AGENTS.md、改本技能自身。
## 1.30.4 — 2026-12-31

- 新增 `scripts/gate-selftest.mjs`：把技能复制到临时目录造 4 种已知错误（versions.json 不一致、CHANGELOG 顶段错、hub 写条目、干净副本对照），断言审计该拦的都拦住。以后审计被改坏会在这里先炸，而不是等到线上才发现「审计说 OK 其实没检查」。CI 已接入，两份审计的必检脚本清单同步加到 10 项。
- hub 补「撞线口径」：逼近 8000 字符时精简索引措辞，不许调高上限过关（此前只写在 CHANGELOG，正文没落）。
## 1.30.3 — 2026-12-31

- `--quick` 分支此前完全不看 `versions.json` 与 `CHANGELOG` 顶段，只有全量审计才拦：实测把 `versions.json` 改成 9.9.9，`--quick` 照样退出码 0。现在两份脚本的快速分支都做「`local` ≠ 正文 → FAIL、`CHANGELOG` 顶段 ≠ 正文 → FAIL、`vm` ≠ 正文 → WARN」，对话开始时那次轻量自检就能挡住没对齐的版本。
- 本机技能目录被结构污染（19 个 references 与 7 个脚本被平铺在根目录、还混进了 `.git`），已按仓库结构重建为 54 个文件、`_state` 原样带回。
## 1.30.2 — 2026-12-31

- 版本三处（正文「当前版本」、`versions.json` 的 local、`CHANGELOG` 顶段）以前只对过两对：`CHANGELOG` 顶段早就在查，`versions.json local` 只打印不拦。现在 `local ≠ 正文` 判 FAIL，`vm ≠ 正文` 只 WARN（另一侧未同步属正常中间态）。
- README 目录树补上 4 个经验分片与 hub 说明（此前只写了 `lessons-learned.md`，新人看不到分片）。
## 1.30.1 — 2026-12-31

- 修 1.30.0 只把 hub 校验加在全量分支：`--quick` 仍会放过「hub 里写了条目原文」。现在两份脚本的快速分支都带 `hub_extra` / `hub_long` 判定，且用负例实测过（往 hub 插一条 `## 99.` 应判 FAIL）。
## 1.30.0 — 2026-12-31

- 正文三处「第 N 条」补上所在分片（第 28/11 条 → `lessons-env-ship.md`，第 3 条 → `lessons-gates-ui.md`），省掉一次 grep。
- 两份审计新增两条硬校验：**hub 里不许出现条目原文**（堵住「直接往 hub 写条目、索引不更新」的懒法）、**hub 长度 ≤ 8k**（索引膨胀会抵消分片的收益）。
- `scripts/check-update.mjs` 新增 `--selftest`：实跑 `git ls-remote` 并校验 40 位 sha；CI 里加了一步跑它，避免这条分支只过 `node --check` 从没真跑过。
## 1.29.3 — 2026-12-31

- `scripts/check-update.mjs` 在 `LOCAL_AHEAD_RAW` 时补一步 `git ls-remote` 交叉印证：直接打印远端 HEAD sha（不走 CDN、不需要 token、不占 api 配额），和你 push 后打印的 sha 一比就知道是「缓存滞后」还是「真有未发布改动」，不用再靠等 1–2 分钟猜。
## 1.29.2 — 2026-12-31

- `references/skill-evolution.md` 补一条硬规矩：**只在有推送能力的机器上写经验/版本号，无推送权限的副本（云主机）只读**——它的同步是整包覆盖，在那边写的东西会被下一次覆盖冲掉，而审计只查副本自洽、永远发现不了。这条就是第 29–32 条经验丢失的根因。
## 1.29.1 — 2026-12-31

- 修 1.29.0 漏改的第三处计数：`audit-skill.sh --quick` 分支仍只读 hub，分片后报 `lessons 0/32` 判 FAIL（全量分支已改）。三处口径现在一致。
- `versions.json` 两侧统一为 1.29.1，双副本 `check-update` 均为 `UP_TO_DATE`。
## 1.29.0 — 2026-12-31

经验库按症状域分片，单次检索从「整篇 14.5k」降到「命中几条几百字」。

- `references/lessons-learned.md` 只留索引 hub（2.2k）：32 条症状速查表 + 4 个分片的索引与检索口诀 + 本库自身的坑。
- 新增 4 个分片，编号沿用全局序号：`lessons-write-install.md`（9 条）、`lessons-data-backend.md`（5 条）、`lessons-env-ship.md`（8 条）、`lessons-gates-ui.md`（10 条）。
- 救回 4 条只在云主机上、从没推上 git 的经验（第 29–32 条）；根因是云主机不能 push、同步靠「从 git 拉包覆盖」，于是本机一覆盖就冲掉云主机独有内容。规矩写进 hub：**只在有推送能力的机器上写经验，云主机只读**。
- 两份审计的条目计数改为跨分片统计，并新增三条硬校验：条目数 == 索引行数、编号 1..N 连续且不重复、正文「第 N 条」引用不越界。
- `SKILL.md` 分工段与检索命令改指 `lessons-*.md`；`references/file-map.md` 登记 4 个分片。
# 变更记录：product-iteration-loop

版本号规则：`PATCH` 措辞/示例/命令修正；`MINOR` 新增可复用章节、模板、清单或默认流程（不改授权边界）；`MAJOR` 重构工作流、改变安全/授权/交付门禁或适用范围。

> **怎么读这份记录**：排查当前问题只读最近 3 段；要追早期决策再去 `_archive/CHANGELOG-1.0.0-1.7.0.md`，不要整份读完。











## 1.28.0 — 2026-12-30

**类型**：MINOR（正文去重，不删规则）

「安全加固与暴露面收敛」章 2,023 字符，几乎逐条复刻了 `references/security-checklist.md` 的第 2 节（防批量扫描）、第 7 节（批次固定做法）、第 8 节（判级口径）。同一批规则维护两份，改一处就得记着改另一处。

- 正文压成 4 条：先跑体检（含授权边界）、差异信号为什么是扫描成本来源、交付必须写未测项、脚本三态自测。
- 具体做法与验法、FAIL/WARN 判级、批次步骤统一只留清单文件，正文指过去。
- 正文 35,657 → 34,311 字符，余量从 4,343 提到 5,689。
## 1.27.2 — 2026-12-30

**类型**：PATCH（脚本状态语义修正）

`check-update.mjs` 在 api 被限速时会退到 raw（raw 有分钟级 CDN 缓存）。刚发布完走这条路，会读到上一版，直接判 `LOCAL_AHEAD`——看起来像「有未发布改动」，实际只是缓存滞后。今天在云主机上连撞两次。

- 新增状态 `LOCAL_AHEAD_RAW`：raw 兜底且读到更旧版本时用它，提示「大概率 CDN 缓存滞后，等 1-2 分钟 `--force` 再跑」。
- 真·本地超前（api 明确读到更旧）仍报 `LOCAL_AHEAD`，语义不变。
## 1.27.1 — 2026-12-30

**类型**：PATCH（改两处会误导人的细节）

- 第 28 条里原来写死「文件数 45 个」——本身就会腐，改成给对比命令、不写数字。
- `check-update.mjs` 默认读本地缓存的远端版本。刚发布完跑它会输出 `remote v1.20.1（缓存）| LOCAL_AHEAD`，看起来像「有未发布改动」，实际是缓存陈旧。同步核验统一加 `--force`，三处（SKILL 场景行、`skill-evolution.md`、第 28 条）一并改。
## 1.27.0 — 2026-12-30

**类型**：MINOR（补一条被两次真实踩中的门禁）

今天同一天踩了两次同一件事：云主机副本在覆盖后静默退回 1.25.0（版本行与 CHANGELOG 都退回），而 `audit-skill.sh` 依旧报全部通过 —— 因为审计只校验「这份副本内部自洽」，回滚后的旧副本自带旧版本行，本来就自洽。

- `references/skill-evolution.md` 发布段补门禁：同步/上传之后必须跑 `node scripts/check-update.mjs`，`local == remote` 才算完成；不符就整目录重取远端覆盖。
- `references/lessons-learned.md` 新增第 28 条（副本静默回滚），含症状、原因、应执行、验证、失效边界。
- 场景速查加一行入口：「技能文件莫名变少 / 版本退回旧版 / 审计却说没问题」。
## 1.26.0 — 2026-12-30

**类型**：MINOR（全盘体检修错 + 补缺口）

体检发现并修掉的错：
- **正文数字过期**：第 85 行写「13 个 references、7 个 scripts」，实际已是 14 个 md + 1 个样式资产、9 个脚本 —— 这类断言 audit 不管、章程核验也不管，只能人工核。
- **README 目录树漏件**：`apple-design.md`、`apple-style.css`、`file-map.md`、`contrast.mjs`、`check-charter-refs.mjs` 都没列，且 `suggest-track.mjs` 那行缩进错位（看起来像不在 scripts/ 下）。
- **基线只在 `--quick` 时刷新**：全量审计不写 `_state/last-call.json`，导致「跑一次全量 → 下次 quick 误报 `[NEW] 版本已从旧版变为新版`」。两份脚本的全量路径都补了写基线（ps1 直接写、sh 走独立 python 段，不碰原有 heredoc）。

补的缺口：
- `references/ui-checklist.md` 加反向指针：读清单的人不知道有 `apple-design.md` 的数值标准与 `contrast.mjs`，现在头部一行写明，并声明「标准冲突时数字以那份为准」。
- 场景速查补 3 行：桌面正常但真机上不对（headless 结论不能替代真机）、对比度/字号/点按区不达标要做无障碍评审、证书域名反代跨域内网穿透。
- CI 加两步：`node --check` 遍历所有 `scripts/*.mjs`（语法错在推送时就拦），`contrast.mjs` 自测（`#0071ec` 必须 PASS、`#007aff` 必须 FAIL）。
- `.gitignore` 补 `vp-report/`、`vp-out/`（视口检查的默认输出目录，之前会混进仓库）。
## 1.25.0 — 2026-12-30

**类型**：MINOR（新增可复用样式资产）

- 新增 ``references/apple-style.css``：取自 `dickwu/apple-design-skill` 的 ``assets/apple-style.css``（MIT, Copyright (c) 2026 Peilin Wu），整段可直接粘进单文件页面的 ``<style>``，含浅色 / ``prefers-color-scheme`` 深色 / ``[data-theme]`` 预览三套 token、字号阶梯（rem）、圆角与间距变量、``.glass`` 浮层、组件样式。
- 与原文件差异仅一处：剥除葡语注释（换成中文头部说明），**所有数值原样保留**、未做任何改写；花括号 81/81 平衡。
- 用 ``scripts/contrast.mjs`` 复核 12 组关键色对（浅深两套的正文 / 次要 / 占位符 / 强调文字 / 白压强调按钮 / 白压危险按钮）：全部 ≥4.5:1，最低 4.55（浅色白压 ``#de332a``）、4.58（深色白压 ``#d83b31``）。
- ``references/apple-design.md`` 第六节标注它是复制起点；``file-map.md`` 登记。
## 1.24.0 — 2026-12-30

**类型**：MINOR（补 web 起步骨架 + 新增对比度脚本）

- ``references/apple-design.md`` 追加三节：⑥ Web 起步骨架（窄屏 iOS 形态 / 宽屏 macOS 形态、900px 切换、工具栏 52、标签栏 360/圆角 28、侧栏 260、行 44、按钮 44×44、卡片 22、聚焦环 3、底部留白 96；内容层永不玻璃、只控制层允许玻璃；跟随 reduced-motion / 减少透明度 / 增强对比度的具体做法）；⑦ 对比度算法四步；⑧ "不像苹果"清单与三条限制（不用 SF 字体文件、不用 SF Symbols、不出现 Apple 商标）。
- 新增 ``scripts/contrast.mjs``：零依赖 WCAG 对比度计算，支持 `#rgb/#rgba/#rrggbb/#rrggbbaa/rgb()/rgba()`，半透明前景自动叠加到底色，``--pairs`` 批量读 `名称|前景|背景|最小比`，不达标退出 10。已并入两份 audit 的必检脚本清单（8→9）。
- 正文 UI 章指针补一句：要报对比度就用这个脚本实算，不许估。
- 实测校验：白字压 ``#007aff`` → 4.02:1 FAIL；``#0071ec`` → 4.59:1 PASS；``rgba(60,60,67,0.73)`` 压 ``#f2f2f7`` → 4.59:1 PASS。
## 1.23.0 — 2026-12-30

**类型**：MINOR（吸收外部设计标准，新增 reference）

- 吸收 dickwu/apple-design-skill（MIT, Copyright (c) 2026 Peilin Wu，基于 Apple HIG 2026-12 版）：新文件 `references/apple-design.md`，只取可迁移部分——八原则先过 → 五透镜（无障碍 / 平台约定 / 视觉工艺 / 交互 / 文案）→ 报告格式，另含可落地数值 token（字号阶梯、行高、字距、间距 4~32、圆角 10/14/22、动效 0.3~0.4s、双栏断点 900px）与「是不是模板」六问（含五种泛滥样貌清单）。
- 「按钮底色不能直接用品牌色」写成硬规则：白字压 `#007aff` 仅 4.02:1、压 `#ff3b30` 仅 3.55:1，必须先算对比度再上。
- 正文「多端 UI、设计系统与视觉验收」加一行指针；场景速查「说更好看/更好用」一行同时指向 ui-checklist + apple-design；`references/file-map.md` 登记新文件。
- 边界写明：非 Apple 平台只取原则与 token，不套 tab bar / sheet / SF Symbols 等组件约定。
## 1.22.0 — 2026-12-30

**类型**：MINOR（章程落点门禁 + 逐条体检修补）

- 新增 `scripts/check-charter-refs.mjs`：核验章程 50 条表里「正文『X』」的章节名与 references/scripts 路径是否真实存在。已接入 `audit-skill.ps1`/`.sh` 末尾（没装 node 则 WARN 跳过），`--quick` 也跑。
- 逐条体检结果：50 条都有落点、都有首个动作，但发现 **4 类 5 处指向失效**——「交付固定四段」「监控与告警分级」（两处）「输入、输出与上传」「测试按成本分层」都指向了不存在的章节名，已改为真实标题（「快速触发场景与输出模板」「性能、稳定性与数据安全」中的对应条、「测试分级」）。
- 补 4 条偏薄的条目：#37 加无埋点时的兜底测法（手动连点 5 次取中位数，不许写「应该不慢」）；#43 把「四个黄金信号 + 3 个业务指标」落成具体七项；#48 给出根目录八字收纳分类；#41 补时间展示规则（刚刚 / HH:mm / 跨年补年份，跨端比较用服务端时间）。
- `references/file-map.md` 登记新脚本。
- 反向验证：注入 `references/not-exist-probe.md` 后报 `[FAIL] 章程指向不存在的文件`，恢复后转 OK。
## 1.21.0 — 2026-12-30

**类型**：MINOR（对标方法落地）

- 正文新增 `### 对标同类项目：抄能力模型，不抄实现`：去哪看（功能索引、Demo、release notes 弃用项、issue 高赞抱怨、迁移指南）、一次只看 2-3 个、取三样（能力格 / 坑 / 废掉的设计）、结论落进候选池、四条红线。
- `references/feature-backlog-catalog.md` 新增「对标同类项目怎么取」：五类项目形态的同类参考表、能力矩阵模板、结论四问、三条红线。此前「对标同类产品」只在 50 条章程里有一句，没有可执行做法。
## 1.20.1 — 2026-12-27

**类型**：PATCH（补真实空白 + 去无效内容）

- 新增 `## 多机多会话：文件、环境、上下文别串`：跨机文件不共享（写另一台路径会「假成功」）、哪台机器干什么、技能目录可能被平台回滚需数文件、多会话别串项目根、命令失败两次就换写法（含 `-LiteralPath` 不吃通配符、`.ps1` 要 BOM、删除前校验变量与路径）。这些是本轮真实踩过的坑，此前正文只在审计提示里提过一句「跨环境」。
- 「判断与确认」补一条：用户否定某一轮做法时改的是规则不是这一次输出，落成约束后下轮默认生效。
- 删掉 `### 每步都报成本` 里的「常用动作参考成本」8 行表——交付已不贴成本，这张表只在极少数报价场景才用得上，留着占位。
## 1.20.0 — 2026-12-27

**类型**：MINOR（新增场景分类入口）

- 「开工路由」新增 `### 场景速查：按发生的事找入口`：21 行对照表，把常见请求（崩溃、偶发不稳定、卡顿、被扫描、依赖漏洞、抽公共模块、补测试、发版、文档、接手陌生项目、选型对比、评审、数据迁移、日志脱敏、多端适配、版本内核差异、多项目并行、巡检轮、只贴报错截图、说「更好看」、说「上线」）映射到五形态和对应文件。
- 补两条兜底：无完全匹配时取语义最近的一行、只读摸底一轮，不为分类缺失而停下反问；一条请求跨两行时先做稳定性高的那行。
## 1.19.3 — 2026-12-27

**类型**：PATCH（省额度）

- `### 上下文与检索` 新增首条硬规则：禁止整篇读本 Skill，开局只读 TL;DR 与目标形态章，其余 Grep 标题定位后按 offset/limit 读片段。原先只对项目代码要求分段读，对自己这份 3.2 万字符的正文没有约束，每轮开局一次就读掉大半上下文预算。
## 1.19.2 — 2026-12-27

**类型**：PATCH（收窄成本披露口径）

- `### 每步都报成本` 改为只在两种情况下输出：开工前报价、或该步为「大」量级需用户决定是否继续。禁止在交付末尾追加「本轮花了多少时间/多少 token、其中多少花在某某环节」这类复盘——用户明确不要这种账。
- 要写也只写一行量级，不解释内部原因。正文净减约 60 字符。
## 1.19.1 — 2026-12-27

**类型**：PATCH（修一处编号冲突 + 门禁与 CI 补强）

- **修**：1.18.1 追加的 4 条经验误用了已存在的编号 19–22，与实际并发的 19–23 撞号（条目 27 条但编号重复）。重编为 24–27，索引同步。审计当时没拦住，因为只校验「条目数 == 索引行数」。
- **门禁**：`audit-skill.ps1` / `audit-skill.sh` 各新增一条 FAIL 级检查——经验编号必须唯一且 1..N 连续。双份脚本同一逻辑。
- **CI**：`ci.yml` 增 `powershell syntax` 步骤，用 pwsh 解析 `audit-skill.ps1`、`install.ps1`、`update.ps1`，把 Windows 侧脚本的语法错误挡在 Linux runner 上。
- **文档**：README 增「测试与 CI 分工」小节；`lessons-learned.md` 顶部加「按场景跳转」导航，按主题列条目号。
- 正文版本行 1.19.0 → 1.19.1，字符数不变（32,676）。
## 1.19.0 — 2026-12-27

**类型**：MINOR（新增测试门禁规则 + 新增 CI 文件）

- 新增 `### 测试分级：小改不测，发布前必测`：不测 / 选择性测 / 发布前必测三档，判据是风险不是行数；同轮已跑的全量不重跑；红了不发布；全量优先交 GitHub Actions，本地只跑受影响子集。
- 新增 `.github/workflows/ci.yml`：`push`(main)、`pull_request`、手动触发跑 `bash scripts/audit-skill.sh`，发布前看 CI 绿即可。
- 正文 32,210 → 32676 字符，余量 7324。
## 1.18.1 — 2026-12-27

**类型**：PATCH（只补经验条目，正文规则与体积不变）

- 按缺口检索（`BOM|缓存窗口|跨环境|切片|反向验证`）确认 4 类反复踩的坑没有登记，补经验 19–22：发布后 install 缓存窗口、跨环境写文件假成功、大段切片误删同章节关键行、门禁新增检查必须反向验证。lessons 23 → 27 条，索引同步。
- 第 18 条补「反向坑」：无 BOM 写回 `.ps1` 会让 PS 5.1 按 ANSI 解码中文脚本而解析报错，`.ps1` 必须 utf-8-sig。
- 正文未改（32,210 字符），余量 7,790。
## 1.18.0 — 2026-12-27

**类型**：MINOR（改默认交付规则）

- **零值不写**：固定小节没实质内容就整节不出现，禁止用「本轮无新增」「无」「暂无」「不适用」占位。写「无」既费 token 又稀释重点。落点三处：TL;DR 交付条、「输出压缩」新增一条、输出模板章末。
- **Skill 沉淀改为按需**：`references/delivery-checklist.md` 第 8 节原写「否 → 写本轮无新增」，改为「没有就整行不出现」；下一轮候选同理（没真候选不写这节）。
- **同类浪费清理**：审计的强制词频统计（每次 3 行 `[INFO]`）改为默认静默，`PIL_VERBOSE=1` 才输出。改完本技能仍需全量审计，只是不再刷屏。
- 正文 32,098 → 32,210（+112，规则换来的），余量 7,790。
## 1.17.0 — 2026-12-27

**类型**：MINOR（文件集合变化 + 审计新增两项校验）

- **分工表下沉**：SKILL.md 里 25 行的文件分工表（约 2,000 字符）移到 `references/file-map.md`（5,356 字节，13 个 references 全登记），正文只留 4 行指针。正文 34,446 → 32,098（−2,348），余量 5,554 → 7,902。
- **两侧版本检测**（原计划落 check-update，改落 audit）：跨环境读不到对方文件系统，改由仓库内 `versions.json` 登记 `local`/`vm`；不一致时 `[WARN]` 提醒先同步，`--quick` 与全量都提示。
- **CHANGELOG 顶段校验**：`## x.y.z` 顶段版本与正文版本行不一致判 FAIL，防止只升正文忘写 CHANGELOG。
- 坑：替换「本技能的文件分工」整段时把同章节末尾的版本行一起删了，导致 `当前版本：` 消失、CLI 取版本为空。校验 `版本行数=1` 才发现。**替换章节前先确认版本行是否在该章节内。**
- 反向验证：先跑审计确认 CHANGELOG 顶段 1.16.0 vs 正文 1.17.0 报 FAIL，写入 1.17.0 段后转 OK。
## 1.16.0 — 2026-12-27

**类型**：MINOR（审计脚本行为变化，新增两类判定）

- **预算余量告警**：正文超过 37,000 字符（余量 < 3,000）时输出 `[WARN]`，`--quick` 与全量都提示，但**不判失败**——提醒先收敛，不阻断当前批次。
- **references 登记完整性**：`references/*.md` 里存在但未在 SKILL.md「本技能的文件分工」表登记的文件，判 FAIL。防止新增参考文件后没人知道何时该读。
- 正文继续收敛：把「UI 验收与视觉回归」约 1,040 字符的平台专项细节下沉到 `references/ui-checklist.md` 第 9 节（该文件 5,606 → 8,809 字节、9 → 10 节），正文留 5 条要点 + 指针；「网页多视口自主检查」同段落合并压缩。正文 35,085 → 34,446（−639），余量 5,554。
- 反向验证：临时放入未登记的 `references/_probe.md`，`-Quick` 正确报 FAIL；移除后恢复 OK。
- 坑：用 UTF-8 **无 BOM** 重写 `audit-skill.ps1` 后，PowerShell 5.1 按 ANSI 解码中文导致解析报错（`Missing argument in parameter list`）。`.ps1` 必须写 `utf-8-sig`（`New-Object Text.UTF8Encoding($true)`），`.sh` 与 `.md` 用无 BOM。
## 1.15.1 — 2026-12-27

**类型**：PATCH（只做收敛，规则语义与文件集合不变）

- 正文逼近 40k 预算（余 4,180 字符），先减后加：把 `### 判断与确认` 与 `### 风险与可逆` 的 15 条细则整体下沉，正文合并为 5 条要点 + 指针。
- 细则原文（一字未删）追加到 `references/delivery-checklist.md` 第 9、10 节，该文件 3,986 → 7,423 字节、9 → 11 节；写明触发条件「拿不准验证层级 / 做高风险变更 / 依赖升级时才读，日常不必读」。
- 正文 35,820 → 35,085（−735），余量回到 4,915。下沉段落已从正文移除（校验 `不反复猜原因` 不在 SKILL.md 中出现）。
## 1.15.0 — 2026-12-27

**类型**：MINOR（新增成本披露规则，不改授权边界）

- 用户反馈：不知道每一步花多少钱，无法判断要不要继续。新增 `每步都报成本` 小节：动作后挂 ` [量级/耗时/额度] ` 标签（小/中/大），并给出 8 类常用动作的参考成本表（读全文、审计、改文案、升版、发布、install、双侧同步、切环境）。
- 三条约束：只报量级不报 SLA；大动作开工前先报价；优先砍重复全量审计、双侧同步、重绑、install、打包。
- 正文已到 36k / 40k，余量不足 4k，**下一轮开始应先收敛再考虑新增**（细节继续下沉 references）。
## 1.14.0 — 2026-12-27

**类型**：MINOR（新增「改动分级」，改默认工作流，不改授权边界）

- 用户反馈：小改也走「升版→审计→发布→双侧同步→重绑→安装」全流程，白烧额度与时间。新增 `改动分级` 小节（放在「上下文经济与批次纪律」内，紧跟档位之后）：**就地改**（文案/错字/示例，默认档）、**走发布**（动规则语义、脚本行为、文件集合）、**必须发布**（用户点名要发）。就地改只跑 `--quick` 审计、不升版不发布，攒批到下次发布一起带上。
- 给出唯一判据：**规则语义 / 脚本行为 / 文件集合**三者没变就不算大改，改 20 处文案仍是就地改。
- 顺带收窄 1.13.3 的触发词：原写「上线 / 发布 / 交付」，其中「交付」太宽（日常说交付往往只是要结果），改为「上线 / 发版 / 发布 / 推到 GitHub」。
- 新增一句防呆：**别拿发布当验收**——发布是为了给别人用，不是为了证明改对了。
## 1.13.3 — 2026-12-27

**类型**：MINOR（新增默认执行策略，不改授权边界）

- 「批次边界」新增两条：**按上线倒排，一次做齐**——需求带「上线/发布/交付/别再来回问」时，按能装 / 能跑 / 能退 / 能说四问倒排，缺项当轮补，补不了当轮明写「留到下轮 + 原因」；**上线那一刻才会暴露的环节前置验证**——装机、升级覆盖运行中的进程、回滚演练、文档命令照抄、旧数据兼容，动手前先问「上线要用到它吗」。
- 写明与「一轮一个主题」的分工：那条管主题数量，这条管同一主题的完成度；主题不许混，但同一主题内不许分几次交。
## 1.13.2 — 2026-12-27

**类型**：PATCH（整体打磨，只收敛不加功能）

- 消除版本号歧义：正文原有一句带反引号的 `当前版本：`，与技能头部版本行同形，而 `check-update.mjs` 用正则取「第一处 当前版本： 加语义版本」。将来正文只要写出一个形如 `当前版本：1.x.y` 的句子，检查就会取到错行。现改为「技能头部的版本行」，全文件只剩一处能被正则命中的版本行。
- CHANGELOG 瘦身：45322 B → 约 20 KB。1.0.0–1.7.0 的 18 段原文移入 `_archive/CHANGELOG-1.0.0-1.7.0.md`，正文只留最近 7 段加一段折叠说明，省掉每次读变更记录的大段上下文。
- 顶部加「怎么读」导航：只看当前问题就读最近 3 段。
## 1.13.1 — 2026-12-27

**类型**：PATCH（修 1.13.0 的「改了一处没改全」，纯一致性修复，不动规则本身）

**问题（自查发现，非用户反馈）**
- 1.13.0 只改了 `SKILL.md` 巡检轮正文与 README，**其余几处仍在写「3 条」**，等于同一份技能里两套口径：
  - `SKILL.md` TL;DR 第 10 条：「每次 3 条、指针顺延」← 与实际正文冲突
  - `references/iteration-charter-50.md` 共 7 处：开头导语「每次取 3 条」、#10 落地表「每轮 3 条章程项」、巡检轮规则 1/4/5 与红线 2（「顺延取 3 条」「下次从第 4 条开始」「本轮 3 条结论」「仅存档 3 条结论」「单轮最多动 3 条」）
  - `references/lessons-learned.md` 第 23 条：「每轮读指针→取 3 条→写回指针」
- 危害：模型若先读 TL;DR 或 charter（很多人就是这么读的），仍会一次铺 3 条，等于 1.13.0 白改；且两份文件互相打脸，属于最难察觉的一类不一致。
- 另：台账里 S-0002~S-0004 状态已是 `done`，但「内容」字段还留着「用户尚未表态」，读起来像没处理。

**修复**
- 上述 9 处全部改为「每轮 1 条做深」，指针写回改成「本次第 N 条 → 下次 N+1」，红线保留「用户明确要求批量时才扩到最多 3 条且必须全部落地」。
- 台账三条「内容」补写「已于 v1.13.0 落地」，去掉过时的「尚未表态」。
- 全仓复查：除 CHANGELOG 历史记录与台账原文引述外，无残留旧口径；`suggest-track.mjs --check` 仍返回 0。

**教训（已记入本轮结论）**
- 改一条跨文件规则时，必须**全仓 grep 旧口径词**再逐处核对，不能只改主文件——这次就是只改了两处就宣布完成。

## 1.13.0 — 2026-12-27

**类型**：MINOR（把台账里三条 pending 建议全部落地，并修掉核验脚本的一个误判）

**做了什么**

1. **S-0002 精力档位 / 额度档位**（`上下文经济与批次纪律` 新增小节）：极省 / 省（默认）/ 标准 / 重四档，各写「跑什么 / 不跑什么 / 交付形态」。定档只看用户语义（「快点」→ 极省，「上线前」→ 重），不为档位再问一轮；档位只决定覆盖面，**不降低红线**（不许把没验的说成验过、不许跳过安全与授权边界）。
2. **S-0003 开工路由压成三形态**：保留原有 5 个细形态表（信息不能丢），但在前面加一层「首屏只判三形态」——**修 / 做 / 验**，各自映射到细形态（修→Bug 修复；做→新功能、UI 与交互；验→交付发布、审计诊断）。三形态是首屏判断，细形态是执行清单，避免一上来把五种工作流全读一遍。
3. **S-0004 巡检轮每轮 1 条**：从「顺延取 3 条」改为「取 1 条做深」，红线补一句「3 条并做容易变成 3 个半成品；用户明确要求批量时才扩到最多 3 条且必须全部落地」。README 同步改掉「每次 3 条顺延推进」。

**台账状态**：S-0001 ~ S-0004 全部 `done`，`suggest-track.mjs --check` 返回 0。

**实测修掉的核验误判（这条最值钱）**
- `sliceSection` 取章节范围时用 `^#{2,4}` 找下一个标题，导致 h2 章节被第一个 h3 小标题提前截断——S-0002 的内容明明写在 h3 小节里，`--check` 却一直报「判定串缺」。这类**假阴性**会让机制变成噪声：明明落地了却反复提醒用户「还没进去」。
- 修法：用目标标题自身级别 `L`，向后搜索 `^#{1,L}\s`（同级或更高级才截断）。修复后同一批判定串从 `[MISS]` 转为 `[OK]`，退出码 10 → 0。

**预算**
- `SKILL.md` 33,035 → 33,885 字符（预算 40,000，余量 6.1k）；refs 12、脚本 7 不变。

**回滚**
- 删「精力档位 / 额度档位」小节、删「首屏只判三形态」表并把第 4 步文案改回原句、巡检轮改回 3 条；`sliceSection` 正则改回 `^#{2,4}`（不推荐，会重现误判）。台账三条改回 `pending` 即可复现提醒。

## 1.12.0 — 2026-12-27

**类型**：MINOR（新增跨模型建议回流机制：新参考文件 ×2 + 新脚本 ×1 + 正文入口）

**触发需求（用户原话）**
> 增加在别的大模型使用的时候，进行发现有可以迭代的技能，把对应文本发给我，我再发给你升级，当别的大模型再次使用新版本，发现这个没被加上，则再次提醒我，并把对应的描述给我，让我发给你升级

**做了什么**
- 新增 `references/cross-model-feedback.md`：定义三方分工（使用方模型 / 用户 / 维护者）、`PIL-SUGGESTION` 建议块（`target` / `must` / `change` 必填）、`PIL-REMIND` 提醒块、核验算法（按文件+章节搜判定串）、维护者回填步骤、5 条禁止事项。
- 新增 `references/pending-suggestions.md`：**唯一**未落实台账，`S-xxxx` 条目含来源 / 目标 / 判定串 / 状态 / 落实版本。首批登记 4 条：S-0001（本机制，已 `done` v1.12.0）作为自举示例；S-0002~0004 是历史遗留未表态项（额度档位、开工路由压成三形态、巡检轮每轮 1 条），状态 `pending`，逼迫后续要么落地要么 `reject` 带理由。
- 新增 `scripts/suggest-track.mjs`（零依赖，Node ≥ 18）：`--list / --check / --add / --done / --reject`，`--check` 有未落地返回退出码 10（与 `check-update.mjs --strict` 同一约定），24h 提醒去重写在 `_state/suggest-nag.json`。
- `SKILL.md` 新增「跨模型建议回流」节（四步：提 → 转 → 落 → 核 + 三条硬规矩），第 0 步自检加 `suggest-track.mjs --check` 一行，文件分工表加三行；审计脚本 `needQ` 清单同步加 `suggest-track.mjs`（否则 scripts 计数恒为 6/6 掩盖缺件）。

**实测修掉的一个真缺陷**
- 台账状态有**两个来源**：标题行 `### S-0005 · pending` 与字段行 `- 状态：done`。`--done` 只改了字段行，`--list` 却读标题行 → 标了 done 仍显示 pending。修法：解析时字段行优先；`--done` / `--reject` 同时重写标题行状态词。已用 S-0004/S-0005 实测「done → rejected → 还原」全链路通过，测试条目已清理。

**预算**
- `SKILL.md` 31,576 → 33,035 字符（预算 40,000，余量 7.0k）；refs 10 → 12；脚本 6 → 7。

**回滚**
- 删 `references/cross-model-feedback.md`、`references/pending-suggestions.md`、`scripts/suggest-track.mjs`，移除 SKILL.md 新节与第 0 步那一行、文件分工表三行、审计 `needQ` 新增项，版本行改回 1.11.0。

## 1.11.0 — 2026-12-27

**类型**：MINOR（新增环境矩阵参考文件与正文入口，不改任何既有门禁判定）

**触发问题**
- 用户要求：「要考虑各种开发场景，和用户在各种场景使用，比如版本不同、系统啊、浏览器内核啊等等一系列…你继续完善这句话，然后加进技能里面去」。
- 原有正文只有「多端差异优先」，讲的是*端与端*的差异（网页 / 小程序 / 桌面 / Android / 服务端），缺了**同一个端内部**的版本与条件差异，也就是最常见的翻车区：开发者在自己那台机器上通过就宣布支持。

**新增**
- `references/env-matrix.md`（约 9.9 KB）：
  - 十条判定原则（先声明再验证、最低版本必须真跑、浏览器只测一家等于没测、弱网离线是功能不是异常…）；
  - **11 个技术维度**，每格给「必查 / 常见炸点 / 怎么验」：操作系统、运行时与语言版本、浏览器内核、设备形态与视口、网络条件、部署与反代、数据编码与时区、输入方式、账号权限会话、无障碍与偏好、老设备与资源受限；
  - **10 类使用者场景**（第一次用、用错了、高频老手、只用手机、网络很差、多人共用设备、多设备在线、数据很多、看不懂报错、临时演示），每类给出必须回答的问题；
  - 覆盖分层 P0/P1/P2、每轮/发版/季度的落地动作、**交付「环境与场景声明块」模板**、5 条禁止事项。
- `SKILL.md` 新增「环境矩阵：同一个端，还得按版本和环境再分」（接在「多端差异优先」之后）：三条铁律（最低版本真跑 / 内核跨家 / 场景跨人）+ P0-P1-P2 分层 + 声明块要求 + 「没验就写没验」红线；文件分工表补一行。

**关键内容举例（不是空话，是可执行判据）**
- Node 18 无内置 `fetch`/`WebSocket`，21 起才有；Python 3.12 移除 `distutils`；Go 1.22 才修 for 变量捕获；PowerShell 5.1 与 7.x 在 `&&`、UTF-8 默认、`Set-Content` 编码上不同。
- Safari：`new Date('2026-12-27 10:00')` 报 Invalid Date；`100vh` 与工具栏；第三方 Cookie 默认拦。iOS 上所有浏览器内核都是 WebKit。
- 中文 Windows 代码页 936 导致脚本中文乱码；`.ps1` 必须 UTF-8 BOM 或纯 ASCII（本轮自己就踩过）。
- CDN 缓存读到旧版（`?cb=` 兜底）、子路径部署 `Location` 丢前缀、容器内时区错位、SQLite/文件系统大小写敏感差异。

**验证**
- 完整审计与 `--quick` 均通过：`[OK] v1.11.0 | 31561 chars | refs 10/10 | lessons 23/23 | scripts 6/6`。
- 引用完整（`references/env-matrix.md` 已存在，无悬空引用）；体积自述同步「当前约 31.6k 字符」（预算 40000，余量 8.4k）。
- README 补能力条目与目录树；一处重复条目已清理（两处替换都命中导致，属编辑事故，已修）。

**顺手修掉的两个安装链路缺陷（本轮实测暴露，才是真收获）**
1. `install.ps1` 的 `Get-SkillVersion` 用 `[regex]::Match($txt,'(\d+\.\d+\.\d+)')` 抓**第一处**版本号，而 SKILL.md 正文示例串里带着旧版本号（`[OK] v1.10.0 | 30525 chars …`）——安装脚本永远报 `v1.10.0`，还会误触发「version mismatch」告警。修法：正文示例串改成占位符 `vX.Y.Z | <字符数>`，脚本改为精确匹配「当前版本：」后的语义版本，匹配不到才退回原兜底。
2. `install.ps1` 用 `codeload/zip/refs/heads/<branch>` 下载，走 CDN 缓存，**刚推完 v1.11.0 仍然下到旧包**（与 v1.9.0 在 `check-update.mjs` 上踩的是同一个坑）。修法：先查 `api.github.com/repos/<o>/<r>/commits/<branch>` 拿最新 sha，用 `codeload/zip/<sha>` 下载（URL 唯一、不命中旧缓存），api 不可达再退回 branch URL，日志打印实际 rev。

**回滚**
- 删 `references/env-matrix.md`、移除 `SKILL.md` 新章节与文件分工表该行、版本行改回 1.10.0 即可。不影响任何脚本与既有门禁。

## 1.10.0 — 2026-12-27

**类型**：MINOR（新增项目绑定机制与召回词，不改既有门禁强度与授权边界）

**触发问题**
- 用户要求：「增加了使用这个技能就一直使用这个技能，避免被忘记使用的功能」。
- 真实失效模式：技能最大的漏用风险不是规则写错，而是**下一次会话压根没被加载**。只在 `SKILL.md` 里写「记得用」是无效的——技能没被读到时，里面写什么都等于零。

**做法（三层，缺一层就会漏）**
1. **召回层**：`description` 增加续接口语触发（继续 / 下一步 / 接着改 / 再优化 / 这个项目 / 老项目 / 面板又出问题了 / 帮我上线 / 再发一版 / 验收一下），并明确「项目根有 `.pil-state.json` 时必须继续按本技能执行」。
2. **锚点层**：项目里留事实，不靠记忆。`scripts/bind-project.mjs` 写 `<项目根>/.pil-state.json` + 在 `AGENTS.md` 插入 `<!-- product-iteration-loop:begin/end -->` 托管区块；任何 Agent 进项目先看 `AGENTS.md` 就能被拉回闭环。
3. **自检层**：第 0 步加 `bind-project.mjs --check`；命中绑定则本轮必须走全流程，交付末尾带 `[BIND] 本项目已绑定 … vX.Y.Z`，未绑定且属迭代类工作则问一句再绑（会改动用户仓库，属可逆但可见的变更）。

**新增**
- `scripts/bind-project.mjs`：`--dir` 指定根、`--check` 只读探测（已绑定 0 / 未绑定 1）、`--json`、`--force` 刷新文案；向上最多 4 层找已有绑定，避免同仓库出现多份 state；全流程幂等，重复执行只 `unchanged`。
- `SKILL.md` 新增章节「项目绑定：用过一次，就一直用」（绑定命令、探测三态表、三条硬规矩）；`description`、第 0 步代码块、文件分工表同步。
- `audit-skill.*` 必检清单纳入 `bind-project.mjs`（`scripts 5/5` → `6/6`）。

**验证（Windows，node v22.23.2；临时目录，未碰用户仓库）**
- 未绑定 `--check` → `[BIND] unbound`，退出码 1。
- 首次绑定（无 `AGENTS.md`）→ `created`，生成 `# AGENTS` + 托管区块 + `.pil-state.json`。
- 重复绑定 → `unchanged`，区块仍只有 1 个。
- 子目录（`sub\deeper`）`--check` → 向上命中，`[BIND] bound`，退出码 0。
- 已有 `AGENTS.md` 的项目 → `appended`，原内容（`# 我的项目` + 原有约定）完整保留，区块 1 个；再跑一次仍 1 个。
- 完整审计：`[OK] v1.10.0 | 30525 chars | refs 9/9 | lessons 23/23 | scripts 6/6`；体积自述同步「当前约 30.5k 字符」（预算 40000）。

**边界（写清楚，避免变成万能借口）**
- 绑定只代表「继续用技能」，**不授予任何新权限**：删数据、强推、动线上仍要另行确认。
- `AGENTS.md` 托管区块只改自己那一段，绝不覆盖用户原有内容；用户文件被手动删掉时，`--check` 会如实回到 `unbound`，不假装还在绑定。

**回滚**
- 删 `scripts/bind-project.mjs` 与第 0 步那一行、移除新章节与 `description` 里的续接句、`SKILL.md` 版本行改回 1.9.0；各项目里删 `.pil-state.json` 与 `AGENTS.md` 托管区块即解绑。零副作用。

## 1.9.0 — 2026-12-27

**类型**：MINOR（新增可复用脚本与第 0 步附带检查，不改授权边界与任何既有门禁判定）

**触发问题**
- 用户要求：「给这个技能增加检测是否为最新的，先尝试去 GitHub 检测，访问不了就算了」。
- 现实约束：本机 `github.com:443` 时通时不通（本轮 `git push` 就两次失败），所以检查能力必须自带降级，网络失败不能变成流程失败。

**新增**
- `scripts/check-update.mjs`（零依赖，Node ≥ 21）：
  - 读本地 `SKILL.md` 的 `当前版本：x.y.z`；
  - 远端取版本行：优先 `api.github.com/repos/<repo>/contents/SKILL.md`（实时，匿名 60 次/小时，配 24h 缓存一天最多一次），失败退 `raw.githubusercontent.com/<repo>/main/SKILL.md?cb=<ts>`；单源超时默认 4s；
  - 四态输出：`UP_TO_DATE` / `NEWER` / `LOCAL_AHEAD`（本地超前，开发中）/ `UNKNOWN`（不可达）；
  - 结果缓存 `_state/update-check.json` 24h，`--force` 强制联网；`--json` 结构化输出；`--quiet` 只在有新版时说话；`--strict` 有新版返回 10，其余一律 0。
- `SKILL.md` 第 0 步：自检代码块加 `node scripts/check-update.mjs`，并新增「版本新鲜度」四态处理表（`NEWER` 只提示给命令、**不擅自升级**；`UNKNOWN` 不重试不报错不影响门禁）。
- 文件分工表补 `scripts/check-update.mjs` 与 `_state/update-check.json` 两行；README 补脚本说明、目录树、三条示例命令。

**验证（Windows，node v22.23.2）**
- 正常联网：`[CHECK] local v1.8.1 | remote v1.8.1 | UP_TO_DATE`（source=raw，说明 raw 通道可用，不必依赖 api）。
- 模拟不可达（`--repo` 指向不存在仓库 + 3s 超时）：`[CHECK] local v1.8.1 | remote n/a | UNKNOWN`，退出码 0，**不抛异常、不写脏缓存**。
- `--json` 输出 `{local, latest, status, source, cached, repo, at}`。
- 缓存命中：第二次不带 `--force` 显示「（缓存）」，未再联网。
- **实测抓到的缺陷并已修**：发布 v1.9.0 后立刻在安装目录跑检查，raw 通道仍读到旧版 1.8.1，误报 `LOCAL_AHEAD`（比「测不到」更糟，会让人以为有未发布改动）。原因是 raw.githubusercontent.com 有分钟级 CDN 缓存。改法：api 提到首选（实时），raw 退为兜底且必须带 `?cb=<时间戳>`。修复后同场景返回 `UP_TO_DATE`（source=api）。
- 另一处实测坑：`audit-skill.ps1` 带 BOM，用 `UTF8Encoding($false)` 回写会丢 BOM，PS 立刻按 ANSI 解码报一串语法错误并让审计失败。改脚本时必须回写 `utf-8-sig`；本次已补回 BOM 并复测通过。
- 完整审计通过：`[OK] v1.9.0 | 29143 chars | refs 9/9 | lessons 23/23`；体积自述同步为「当前约 29.1k 字符」（预算 40000）。

**回滚**
- 删 `scripts/check-update.mjs`、把第 0 步新增命令与四态表移除、`SKILL.md` 版本行改回 1.8.1 即可。其余脚本与门禁零改动，回滚无副作用。

## 1.8.1 — 2026-12-27

**类型**：PATCH（只加真实截图与 README 说明，不改工作流与门禁）

**触发问题**
- 用户要求：「增加，有些效果图，不要 AI 生成，要实际截图」。
- README 此前只有文字，没有可核验的视觉证据；而生成图会被误当成产品真实界面，属于交付红线。

**新增**
- `docs/screenshots/` 目录，4 张实拍截图（无头 Chromium 对真实运行实例抓屏，无生成、无修图、无拼接）：
  - `01-panel-desktop-1440x900-light.png` 2880×1800（2x）289 KB
  - `02-panel-desktop-1440x900-dark.png` 2880×1800（2x）351 KB
  - `03-panel-iphone-390x844-light.png` 780×1688（2x）160 KB
  - `04-panel-iphone-390x844-dark.png` 780×1688（2x）188 KB
- `README.md` 新增「效果图（真实截图，非 AI 生成）」章节：4 图两两成组、标注视口与明暗、给出复现命令与截图清单。

**截图取证方式（可复验）**
- 对象：Arca Panel 0.9.4 真实实例 `http://127.0.0.1:8799`（`arcad --data /tmp/arca-demo --listen 127.0.0.1:8799`），非静态假页面。
- 过程：`POST /api/login` 拿 `arca_sess`，经 CDP `Network.setCookie` 注入后导航抓屏；深色版用 `localStorage['arca.theme']='dark'` 切换，并回读 `documentElement[data-theme]` 确认为 `dark`。
- 全量体检同源脚本可复现：`node scripts/viewport-check.mjs http://127.0.0.1:8799 --out ./vp-report`（10 视口 × 明暗 = 20 轮，FAIL 0 / WARN 10 / 通过 10）。
- SHA256 前 12 位：`ADC005D1ACD6` / `180673587CB9` / `A209E2F233D3` / `317493EAA879`。
- 横向溢出复核：desktop `scrollWidth 1440 == innerWidth 1440`、iphone `390 == 390`，均无溢出。

**修改**
- `SKILL.md` 版本行 → 1.8.1，审计示例输出同步 `v1.8.1 | 28213 chars`（改版本号不改字数，体积自述 28.2k 仍准确）。
- README 复核：安装段 `references` 字样字节正常（早期一次 Read 渲染显示异常，逐字节核验后确认无需改动，不留假修复记录）。

**回滚**
- 删除 `docs/screenshots/` 与 README 同名章节即可；`SKILL.md` 版本行改回 1.8.0。功能代码零改动，回滚无副作用。

## 1.8.0 — 2026-12-26

**类型**：MINOR（新增长期章程落地索引与「巡检轮」主动推进机制，不改授权边界）

**触发问题**
- 用户下达 50 条长期产品迭代章程，并要求「不要只被动等待提问」。
- 50 条直接写进 `SKILL.md` 会一次性吃掉约 60% 体积预算（现 28.2k / 40k），且与已有条目大量重复（安全、UI、灾备、时区、日志脱敏、幂等、多平台等已覆盖 35 条），属于技能自己禁止的「重复膨胀」。

**做法（先做覆盖度映射，再补缺口）**
- 逐条比对 50 条与现有正文/8 个 references：35 条已有明确落点，4 条与既有条目同义（合并），11 条确实没有落点（#9 重构备选方案、#11 降低上手门槛、#12 冗余逻辑与公共模块、#16 模块解耦、#17 插件化预留、#25 批量操作体验、#30 用户引导、#37 高频路径优化、#39 多视图状态同步、#43 看板指标筛选、#48 目录结构）。
- 只补缺口，不重复已有内容：50 条全部下沉到新文件，正文只加「怎么用」的机制。

**新增**
- `references/iteration-charter-50.md`（11.4 KB）：50 条逐条落地表（条目 / 主题 / 落点 / 首个动作与交付物）、11 条缺口各自的收敛做法（一轮只做一条）、巡检轮规则与红线。
- `SKILL.md` 新增「无人提问时的主动推进（巡检轮）」章节：取 3 条 → 三种结论（已满足 / 有缺口 / 不适用）→ 至少 1 条落到代码或门禁 → 写回指针 → 交付加一段「章程巡检」。
- `_state/charter-cursor.json`：巡检轮指针，避免每轮都在前几条打转。
- TL;DR 新增第 10 条；文件分工表新增该 reference 与指针文件。
- 经验库第 23 条：长期章程类清单必须有轮转指针，否则永远只查前几条；索引同步 23 行。

**修改**
- 第 0 步示例输出改为 `refs 9/9 | lessons 23/23 | scripts 4/4`；体积自述 28.2k（实际 28,213，预算 40000）。

**验证**
- 完整审计与 `--quick` 均通过：`[OK] v1.8.0 | 28213 chars | refs 9/9 | lessons 23/23 | scripts 4/4`。
- 新增引用文件实际存在，无悬空引用；经验条目与索引行同为 23。
- 指针机制手工验证：无 `_state/charter-cursor.json` 时按第 1 条开始且不报错；写入 `{"next":4}` 后下一轮从第 4 条取。

**回滚**
- 删除 `references/iteration-charter-50.md`、`_state/charter-cursor.json`；删「无人提问时的主动推进」章、TL;DR 第 10 条、分工表两行、经验 23 与索引行；示例输出与体积自述改回 `refs 8/8 | lessons 22/22`、27.5k；版本退回 1.7.0。

## 1.0.0 – 1.7.0（已折叠）

18 个早期版本的逐版记录已移入 `_archive/CHANGELOG-1.0.0-1.7.0.md`，按需读取，不要每轮读。
那一阶段主线：技能骨架与 50 条章程、门禁脚本（审计/多视口/安全/绑定/定时任务）、真实截图与交付纪律、references 分层。

