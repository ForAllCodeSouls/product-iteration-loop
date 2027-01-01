# 已验证经验库 · write-install

> 由 `lessons-learned.md` 拆出，**编号沿用全局序号**（第 N 条），不要重新编号。
> 检索：`grep -n '^## <N>\.' references/lessons-*.md` 定位，只读命中那一段，别整篇读。

## 1. 原子落盘：临时文件必须保留目标后缀，并显式恢复可写权限

- 场景：给文件写入加「临时文件 + `os.replace`」原子落盘，尤其目标文件会被按扩展名校验的第三方库重新加载（openpyxl 读 xlsx、Office 解析器、按后缀分派的 loader）。
- 错误做法：临时文件用 `.tmp` 后缀；`shutil.copy2` 打底后直接写。
- 应执行：临时文件与目标同目录（保证同卷 replace），命名 `.{stem}.{pid}.{tid}.atomic{原后缀}`；需保留原内容时先 `copy2` 打底，随后 `os.chmod(tmp, S_IWRITE|S_IREAD)` 去掉继承的只读位；失败路径必须 unlink 临时文件再抛错。
- 验证：多次 flush 后回读目标文件的关键单元格/行，并断言目录内无临时文件残留。
- 失效边界：目标是纯文本且无按后缀解析的消费方时，后缀要求可放宽。
- 状态：已验证
## 2. 升级安装：先停旧进程或改名让位，再换二进制

- 场景：安装脚本既要首装，也要支持同目录重复安装/升级（Windows 与 Linux）。
- 错误做法：`Copy-Item`/`cp` 直接覆盖运行中的可执行文件，第二次安装报 `The process cannot access the file` 或 `Text file busy`。
- 应执行：Windows 先按**完整路径精确**停掉自家进程（不要按进程名，避免误杀同名程序），先写 `xxx.new`，`Move-Item` 失败就把旧文件改名 `.old` 让出文件名（运行中的 exe 允许 rename、不允许覆盖），`.old` 下次安装清理；Linux 先 `systemctl stop` 或 pidfile `kill -TERM` 等 10 秒再 `-9`，用 `install src target.new && mv -f target.new target`（mv 只换目录项）。升级只换二进制，数据目录与配置沿用不覆盖。
- 验证：不只看退出码，还要跑权限自检与 `/healthz`，并比对升级前后 pid 是否变化。
- 失效边界：无。
- 状态：已验证
## 6. 「最近一份」排序依据写进文件名，不依赖 mtime

- 场景：撤销上一次操作、恢复最近一份备份、按序号取快照。
- 错误做法：`os.path.getmtime()` 排序；同秒内两份文件 mtime 相同，顺序取决于文件系统返回顺序。
- 应执行：文件名带 `time.time_ns()`（`<前缀>_<ns>_<动作>.json`），排序时从文件名解析序号；历史秒级文件按量级统一换算。
- 验证：同一秒连续生成两份快照 → 解包到另一个目录后复验，撤销必须命中最新的那一份。
- 失效边界：无。
- 状态：已验证
## 13. 大段模板字面量要从 handler 搬到独立文件

- 场景：接口返回 systemd unit、compose、脚本等大段模板。
- 错误做法：模板内联在 handler 里，被代码噪声埋住，「行数门禁看起来还行」，因此没人真正并排比对过两份副本。
- 应执行：模板放独立文件并纳入 diff/生成流程，改动模板时在同一提交里更新消费方测试。
- 验证：模板文件与安装脚本可被同一条断言同时读取比对。
- 失效边界：极短模板（几行）可保留内联。
- 状态：已验证
## 14. 上传文件的「原始文件名」要自己解析 Content-Disposition

- 场景：需要按客户端声明的原始文件名做校验或展示。
- 错误做法：用 Go `part.FileName()` 与 `name` 比较判断「是否被改写」——标准库内部已做 `filepath.Base`，比较永远不成立，是死代码。
- 应执行：自行解析 `Content-Disposition` 取原值；文件落盘名统一由服务端生成（`id + 白名单后缀`），不信任客户端名。
- 验证：构造带路径的文件名（`../../a.png`）上传，落盘必须在目标目录内。
- 失效边界：无。
- 状态：已验证
## 15. 全局标识符改名要分层处理

- 场景：跨模块批量改类名、方法名、异常名。
- 错误做法：只做一层 `\b旧名\b` 全量替换——方法体里的同名局部变量/参数一起被改，代码能跑但语义错乱。
- 应执行：先 `\b旧名\b` 全量替换保证不遗漏；再用带负向断言的 pass 还原非调用位置（`re.sub(r'\b新名\b(?!\()', '旧局部名', s)`）；随后 `py_compile` → 全量测试 → 全局 grep 旧名确认零残留（含私有方法、测试函数名、注释与错误串）。
- 验证：grep 旧名为 0 命中；测试全绿；语法检查通过。
- 失效边界：动态反射/字符串拼接调用名需人工复查。
- 状态：已验证
## 18. Windows 侧读写 UTF-8 无 BOM 文件必须显式指定编码

- 场景：在 Windows PowerShell 5.1 里读中文 `SKILL.md`/`README`/脚本、或用脚本批量改写这类文件；文件由 Linux 侧或编辑器保存为 UTF-8 无 BOM。
- 错误做法：`Get-Content -LiteralPath x.md`（默认按 ANSI 解码）→ 中文全成乱码，据此判断「文件损坏」或把乱码写回文件；用 `Out-File` 默认编码重写 → 整个文件编码被改，git diff 显示全文变更。
- 应执行：读用 `Get-Content -Encoding UTF8`（或 `[System.IO.File]::ReadAllText($p, [Text.Encoding]::UTF8)`），写用 `Set-Content -Encoding UTF8`（PS 5.1 会带 BOM）或 `[System.IO.File]::WriteAllText($p, $text, (New-Object Text.UTF8Encoding($false)))` 保持无 BOM；改动后做一次 `-Encoding UTF8` 回读与 `git diff --stat` 复核行数没被整体重写。
- 反向坑：用无 BOM 写回 `.ps1` 会让 PowerShell 5.1 按 ANSI 解码中文脚本，直接解析报错（`Missing argument in parameter list`）。脚本文件 `.ps1` 必须写 utf-8-sig，`.sh`/`.md` 写无 BOM。
- 验证：回读中文正常；`git diff --stat` 只有预期行数变化，不是全文替换。
- 失效边界：纯 ASCII 文件无需处理；PowerShell 7 默认 UTF-8，但仍建议显式声明。
- 状态：已验证
## 24. 发布后立刻安装，拿到的是上一个版本

- 症状：刚推送完马上跑 install，装下来的还是旧版本号；等一会儿重跑就对了。`git/ref` 与 codeload 有缓存窗口。
- 触发：REST API 改完 `refs/heads/main` 后立刻下载安装。
- 应执行：发布成功后等 15 秒再 install；安装后**回读版本号核对**，不要只看脚本打印 done。连装两次仍旧说明真没推上去，去 API 查 `git/ref/heads/main` 的 sha。
- 失效边界：缓存时长不固定（实测 5–16 秒），别当 SLA。
- 状态：已验证
## 26. 大段切片替换，连带删掉同章节的关键行

- 症状：按「标题 A 到标题 B」整章替换后，版本行、预算行、导出命令这些恰好住在这章里的行也没了，CLI 取版本为空。
- 触发：把章节当独立单元替换，没先看章末还挂着什么。
- 应执行：切片前用 `grep -n '^## \|^### '` 看清真实边界；替换后校验关键串的**出现次数**（版本行数=1、锚点数=N），不只校验「文件变短了」。
- 状态：已验证
## 33. 批量改 ps1 后整脚本语法崩：写回时把 UTF-8 BOM 弄丢了

- 症状：用 PowerShell 的 `[IO.File]::WriteAllText($p,$t,(New-Object Text.UTF8Encoding($false)))` 对 `audit-skill.ps1` 做一次字符串替换，之后跑它报 `MissingArrayIndexExpression` 之类的诡异语法错，报错位置还在**没改过**的行。
- 触发：.ps1 里有中文注释/中文字面量时，Windows PowerShell 5.1 按 BOM 判编码；没有 BOM 就按系统 ANSI（GBK）读，中文变乱码并吃掉引号结构，于是相邻行跟着崩。文件本身没写坏，坏的是「怎么读」。
- 应执行：改 .ps1 一律用带 BOM 的写法——`New-Object Text.UTF8Encoding($true)`；其它文件（md/mjs/sh/json）用 `$false`。改完先 `powershell -File <脚本> -Quick` 跑一次再往下走，别等审计整体输出。
- 代价：一次门禁全红，排查了好几分钟才想到是 BOM 而不是替换逻辑。
- 状态：已验证
## 34. 往 .sh 的 python heredoc 前面插 shell 块：本机全绿，云主机一跑就 syntax error

- 症状：给 `audit-skill.sh` 补一段收尾 printf，Windows 上 `audit-skill.ps1 -Quick`、`gate-coverage`、`gate-selftest` 全绿；到云主机 `bash scripts/audit-skill.sh` 报 `SyntaxError: invalid syntax. Perhaps you forgot a comma?`，指点落在 `if [ "$fail" -eq 0 ]; then` 那一行。
- 触发：替换锚点选的是文件末尾的 `PYEOF` + `exit $fail`，新块被拼在 `PYEOF` **之前**，于是 shell 语句进了 `python3 - <<'PYEOF' ... PYEOF` 块内部。Windows 没有 bash，本机根本没人执行这段，所以所有门禁都看不见。
- 应执行：改 sh 的收尾一律以「heredoc 结束符在哪行」为锚（先 `grep -n PYEOF`），新 shell 块插在 `PYEOF` **之后**；改完必须到云主机 `bash -n scripts/audit-skill.sh` 或直接跑一次全量审计。现 `gate-coverage.mjs` 已加静态巡检：heredoc 内出现 `if [ / fi / done / printf "<...> / VAR=$( / ; then` 一律 FAIL，未闭合也 FAIL。
- 代价：一次发布已推 GitHub，回滚到云主机才发现，白跑一轮同步。
- 状态：已验证
## 35. 用 PowerShell 双引号字符串拼「带反引号的文本」：反引号是转义符，吃掉首字母

- 症状：往 `SKILL.md` 加一行 `references/gate-chain.md` 的指针，写完审计报「references 未在分工表登记：gate-chain.md」，打开一看正文成了 `eferences/gate-chain.md`——首字母 `r` 没了，还混进一个 CR。
- 触发：`$new = $old + "`n- … → `references/gate-chain.md`。"`。PowerShell 里反引号是转义符，`` `r `` 就是回车，于是 `` `references `` 变成「CR + eferences」。
- 应执行：拼任何含反引号或反斜杠的文本，一律用**单引号 here-string**（`@'` … `'@`），需要换行就在块里直接换行；确要拼变量再用双引号，且别把 `` `r ``、`` `n ``、`` `t `` 这种组合写进正经文本。
- 兜底：改完对「关键词是否原样存在」断言一次（`Select-String` / `grep`），别只看替换函数返回成功。
- 状态：已验证
## 37. 往文件里追加整块代码，片段末尾没带换行：和下一行粘成一行，本机全绿、云主机 syntax error

- 症状：把一段 Python 插进 `audit-skill.sh` 的 heredoc 前面，Windows 上审计、自检、基线守护全绿；云主机 `bash scripts/audit-skill.sh` 报 `SyntaxError: invalid syntax`，指点在一行「`ver_bad = True    allow_root_q = ('SKILL.md', ...`」——两行被并成了一行。
- 触发：PowerShell 单引号 here-string 的最后一行**不含**行尾换行，直接 `$块 + $锚点` 拼接，块尾就和锚点粘住了。ps1 那边同样粘了，只是 `}  $var = ...` 恰好还是合法 PowerShell，没炸出来。
- 应执行：拼块一律先补尾换行——`($块.TrimEnd("`n") + "`n") + $锚点`；改完 `grep -n` 看一眼新块首尾各一行是否各占一行。`gate-coverage.mjs` 已加静态巡检：heredoc 内出现「语句中间夹三个以上空格又接赋值」的行即 FAIL，负例实测能拦。
- 兜底：Windows 上跑不了 bash 和 python，凡改 `.sh` 必须到云主机 `bash -n` 再算完。
- 状态：已验证
