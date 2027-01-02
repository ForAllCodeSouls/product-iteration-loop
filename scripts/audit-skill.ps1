# 产品迭代闭环技能自检（Windows PowerShell 5.1+）
# 用法：powershell -ExecutionPolicy Bypass -File scripts\audit-skill.ps1 [-Quick] [-ListChecks]
#   -Quick  每次调用前的轻量自检：完整性 + 版本漂移（跨平台同一套判定）
param([switch]$Quick, [switch]$ListChecks)
# 校验清单（唯一真相：新增/删除校验必须同时改这里与 .sh，否则 gate-coverage 会拦）
$checkIds = @('size-budget', 'dangling-ref', 'refs-registered', 'lessons-count', 'lessons-numbering', 'lessons-range', 'hub-no-entry', 'hub-size', 'todo-marker', 'scripts-present', 'versions-local', 'versions-vm', 'changelog-top', 'changelog-version', 'versions-date', 'health-record', 'doc-flags', 'stray-root', 'charter-landing', 'rule-coverage')
if ($ListChecks) { $checkIds | ForEach-Object { Write-Output "CHECK $_" }; exit 0 }
# 必检脚本清单（唯一真相：--quick 与全量都读这一份，别在两个分支各写一遍）
  # PIL-NUM: budget=40000 margin-warn=4000  （机器核对：与 gate-coverage.mjs / audit-skill.sh 必须同值）
$needQ = @('scripts/audit-skill.ps1', 'scripts/audit-skill.sh', 'scripts/viewport-check.mjs', 'scripts/security-check.mjs', 'scripts/check-update.mjs', 'scripts/bind-project.mjs', 'scripts/suggest-track.mjs', 'scripts/check-charter-refs.mjs', 'scripts/contrast.mjs', 'scripts/gate-selftest.mjs', 'scripts/gate-coverage.mjs', 'scripts/healthcheck.mjs', 'scripts/check-drift.mjs','scripts/parity-check.mjs', 'scripts/check-registry.mjs', 'scripts/plan-gates.mjs')
# 退出码：0 全部通过；1 有不通过项
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$skillPath = Join-Path $root 'SKILL.md'
if (-not (Test-Path -LiteralPath $skillPath)) { Write-Output '[FAIL] SKILL.md not found'; exit 2 }

$text = [System.IO.File]::ReadAllText($skillPath, [System.Text.Encoding]::UTF8)
$fails = New-Object System.Collections.ArrayList

if ($Quick) {
  $ver = ([regex]::Match($text, '当前版本：([\d.]+)')).Groups[1].Value
  $refsQ = [regex]::Matches($text, 'references/[A-Za-z0-9._-]+\.md') | ForEach-Object { $_.Value } | Sort-Object -Unique
  $missingQ = @($refsQ | Where-Object { -not (Test-Path -LiteralPath (Join-Path $root ($_ -replace '/', '\'))) })
  $missQ = @($needQ | Where-Object { -not (Test-Path -LiteralPath (Join-Path $root ($_ -replace '/', '\'))) })
  $entriesQ = 0; $idxQ = 0
  $lpQ = Join-Path $root 'references\lessons-learned.md'
  $shardQ = @(Get-ChildItem -LiteralPath (Join-Path $root 'references') -Filter 'lessons-*.md' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne 'lessons-learned.md' })
  if (Test-Path -LiteralPath $lpQ) {
    $ltQ = [System.IO.File]::ReadAllText($lpQ, [System.Text.Encoding]::UTF8)
    $idxQ = ([regex]::Matches($ltQ, '(?m)^\|.*\|\s*\d+\s*\|\s*$')).Count
    foreach ($sq in $shardQ) {
      $stQ = [System.IO.File]::ReadAllText($sq.FullName, [System.Text.Encoding]::UTF8)
      $entriesQ += ([regex]::Matches($stQ, '(?m)^## \d+\.')).Count
    }
  }
  $hubExtraQ = $false; $hubLongQ = $false
  if (Test-Path -LiteralPath $lpQ) {
    $hubExtraQ = ([regex]::Matches($ltQ, '(?m)^## \d+\.')).Count -gt 0
    $hubLongQ = $ltQ.Length -gt 8000
  }
  $nQ = $text.Length
  $refDir = Join-Path $root 'references'
  $allRefs = @()
  if (Test-Path -LiteralPath $refDir) { $allRefs = @(Get-ChildItem -LiteralPath $refDir -Filter *.md | ForEach-Object { $_.Name }) }
  $unlistedQ = @($allRefs | Where-Object { -not $text.Contains('references/' + $_) })
  $vjQ = Join-Path $root 'versions.json'
  $verBadQ = $false
  if (Test-Path -LiteralPath $vjQ) {
    try {
      $vvQ = Get-Content -LiteralPath $vjQ -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($vvQ.local -and $vvQ.vm -and $vvQ.local -ne $vvQ.vm) { Write-Output "[WARN] 两侧版本不一致：本机 $($vvQ.local) / 云主机 $($vvQ.vm) —— 先同步再继续" }
      if ($vvQ.local -and $ver -and $vvQ.local -ne $ver) { Write-Output "[FAIL] versions.json local $($vvQ.local) vs 正文 当前版本 $ver（改版本时三处一起改）"; $verBadQ = $true }
      if ($vvQ.vm -and $ver -and $vvQ.vm -ne $ver) { Write-Output "[WARN] versions.json vm $($vvQ.vm) 与正文 $ver 不一致 —— 另一侧还没同步，同步前别发布" }
    } catch { Write-Output '[FAIL] versions.json 解析失败'; $verBadQ = $true }
  }
  $clQ = Join-Path $root 'CHANGELOG.md'
  if (Test-Path -LiteralPath $clQ) {
    # changelog-top：顶段标题必须存在（没有它「这一版改了什么」的入口就没了，段落也切不开）
    $mtQ = [regex]::Match([System.IO.File]::ReadAllText($clQ, [System.Text.Encoding]::UTF8), '(?m)^##\s*([\d.]+)\s*[—–-]')
    if (-not $mtQ.Success) { Write-Output '[FAIL] CHANGELOG 没有顶段标题（格式 ## x.y.z — YYYY-MM-DD）'; $verBadQ = $true }
    elseif ($ver -and $mtQ.Groups[1].Value -ne $ver) { Write-Output "[FAIL] CHANGELOG 顶段版本 $($mtQ.Groups[1].Value) 与正文版本 $ver 不一致"; $verBadQ = $true }
  }
  # versions-date：versions.json 的 updated 必须等于 CHANGELOG 顶段那一版的日期（改了版本日期没跟，两侧时间轴就对不上）
  if ((Test-Path -LiteralPath $vjQ) -and (Test-Path -LiteralPath $clQ)) {
    try {
      $dQ = ''
      $dQ = [string](Get-Content -LiteralPath $vjQ -Raw -Encoding UTF8 | ConvertFrom-Json).updated
      $mdQ = [regex]::Match([System.IO.File]::ReadAllText($clQ, [System.Text.Encoding]::UTF8), '(?m)^##\s*[\d.]+\s*[—–-]\s*(\d{4}-\d{2}-\d{2})')
      if (-not $dQ) { Write-Output '[FAIL] versions.json 缺 updated 日期（格式 YYYY-MM-DD）'; $verBadQ = $true }
      elseif (-not $mdQ.Success) { Write-Output '[FAIL] CHANGELOG 顶段没写日期（格式 ## x.y.z — YYYY-MM-DD）'; $verBadQ = $true }
      elseif ($dQ -ne $mdQ.Groups[1].Value) { Write-Output "[FAIL] versions.json updated $dQ 与 CHANGELOG 顶段日期 $($mdQ.Groups[1].Value) 不一致"; $verBadQ = $true }
    } catch { Write-Output '[FAIL] versions-date 检查时 versions.json 解析失败'; $verBadQ = $true }
  }  # health-record：这台机器上次跑体检单是不是当前这一版（改完版本忘了重跑，以前只能靠记性）
  $hjQ = Join-Path (Join-Path $root '_state') 'health.json'
  if ((Test-Path -LiteralPath $hjQ) -and $ver) {
    try {
      $hvQ = [string](Get-Content -LiteralPath $hjQ -Raw -Encoding UTF8 | ConvertFrom-Json).version
      if ($hvQ -and $hvQ -ne $ver) { if ($env:PIL_JUST_INSTALLED -eq "1") { Write-Output "[WARN] 刚安装完 v$ver，体检记录还是 v$hvQ —— 请跑一次 node scripts/healthcheck.mjs" } else { Write-Output "[FAIL] 体检记录停在 v$hvQ，当前正文 v$ver —— 改完版本还没重跑 healthcheck"; $verBadQ = $true } }
    } catch { }
  }
  # doc-flags：正文里写的命令行参数必须真的存在于对应脚本里（文档写 --quick、脚本是 -Quick 这种最坑，
  # 照抄命令直接失败，而结构校验一条都不会报）。只认脚本名之后、行内 # 注释之前的参数 token。
  $flagBadQ = @()
  foreach ($dm in [regex]::Matches($text, '(scripts[\\/][\w.-]+\.(?:mjs|ps1|sh))([^\n]*)')) {
    $dn = $dm.Groups[1].Value -replace '^.*[\\/]', ''
    $dp = Join-Path (Join-Path $root 'scripts') $dn
    if (-not (Test-Path -LiteralPath $dp)) { continue }
    $drest = ($dm.Groups[2].Value -split '#', 2)[0]
    $dsrc = [System.IO.File]::ReadAllText($dp, [System.Text.Encoding]::UTF8)
    foreach ($fm in [regex]::Matches($drest, '(?<![\w-])(--[a-z][a-z0-9-]+|-[A-Z][A-Za-z]+)')) {
      $fl = $fm.Groups[1].Value
      if ($dsrc.Contains($fl) -or $dsrc.Contains($fl.TrimStart('-'))) { continue }
      $flagBadQ += "$dn 没有参数 $fl"
    }
  }
  $flagBadQ = @($flagBadQ | Select-Object -Unique)
  if ($flagBadQ.Count -gt 0) { Write-Output ('[FAIL] 正文写的参数脚本里没有：' + ($flagBadQ -join '；')); $verBadQ = $true }
  $allowRootQ = @('SKILL.md','README.md','CHANGELOG.md','versions.json','install.ps1','update.ps1','.gitignore')
  $strayQ = @(Get-ChildItem -LiteralPath $root -File | Where-Object { $allowRootQ -notcontains $_.Name -and $_.Name -match '\.(md|mjs|ps1|sh|json|css)$' } | ForEach-Object { $_.Name })
  # rule-coverage：纪律表引用完整性（只读一个文件，快，值得每轮查）
  $rcQ = @()
  $rcQP = Join-Path (Join-Path $root 'references') 'rule-coverage.md'
  if (Test-Path -LiteralPath $rcQP) {
    $rcQT = [System.IO.File]::ReadAllText($rcQP, [System.Text.Encoding]::UTF8)
    $rcQIds = @([regex]::Matches($rcQT, '`check:([a-z][a-z0-9-]+)`') | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)
    $rcQBad = @($rcQIds | Where-Object { $checkIds -notcontains $_ })
    if ($rcQBad.Count) { $rcQ += ('rule-coverage 引用了不存在的校验：' + ($rcQBad -join ', ')) }
    $rcQMiss = @($checkIds | Where-Object { $rcQIds -notcontains $_ })
    if ($rcQMiss.Count) { $rcQ += ('这些校验没有对应规矩：' + ($rcQMiss -join ', ')) }
    $rcQEmpty = 0
    foreach ($rmQ in [regex]::Matches($rcQT, '(?m)^\|\s*[^|\r\n]+\|\s*`manual`\s*\|([^|\r\n]*)\|')) { if ($rmQ.Groups[1].Value.Trim().Length -lt 4) { $rcQEmpty++ } }
    if ($rcQEmpty -gt 0) { $rcQ += "有 $rcQEmpty 条规矩只写 manual 没写原因" }
  } else { $rcQ += '缺 references/rule-coverage.md（纪律 vs 校验对照表）' }
  $badQ = ($rcQ.Count -gt 0) -or ($missingQ.Count -gt 0) -or ($missQ.Count -gt 0) -or ($entriesQ -ne $idxQ) -or ($nQ -gt 40000) -or (-not $ver) -or ($unlistedQ.Count -gt 0) -or $hubExtraQ -or $hubLongQ -or $verBadQ -or ($strayQ.Count -gt 0)
  $tag = if ($badQ) { '[FAIL]' } else { '[OK]' }
  Write-Output "$tag v$(if ($ver) { $ver } else { '?' }) | $nQ chars | refs $($refsQ.Count - $missingQ.Count)/$($refsQ.Count) | lessons $entriesQ/$idxQ | scripts $($needQ.Count - $missQ.Count)/$($needQ.Count)"
  $sd = Join-Path $root '_state'; $sf = Join-Path $sd 'last-call.json'
  $prev = $null
  if (Test-Path -LiteralPath $sf) { try { $prev = Get-Content -LiteralPath $sf -Raw -Encoding UTF8 | ConvertFrom-Json } catch {} }
  if (-not $prev) { Write-Output '[INFO] 首次登记基线，之后每次调用对比版本' }
  elseif ($prev.version -ne $ver) { Write-Output "[NEW] 版本已从 $($prev.version) 变为 $ver —— 先读 CHANGELOG.md 顶段，按新规则执行" }
  if ($missingQ.Count) { Write-Output ('[FAIL] 悬空引用：' + ($missingQ -join ', ')) }
  if ($missQ.Count) { Write-Output ('[FAIL] 缺少脚本：' + ($missQ -join ', ')) }
  if ($entriesQ -ne $idxQ) { Write-Output "[FAIL] 经验索引不一致：$entriesQ / $idxQ" }
  if ($hubExtraQ) { Write-Output "[FAIL] hub 里出现了条目原文：条目只放分片，hub 只放索引" }
  if ($hubLongQ) { Write-Output "[FAIL] hub 过长（>8000 字符）：索引 hub 不该长过 8k" }
  if (-not $ver) { Write-Output '[FAIL] 正文找不到版本行「当前版本：x.y.z」' }
  if ($unlistedQ.Count) { Write-Output ('[FAIL] references 未在分工表登记：' + ($unlistedQ -join ', ')) }
  foreach ($rq in $rcQ) { Write-Output "[FAIL] $rq" }
  if ($strayQ.Count) { Write-Output ('[FAIL] 根目录有未登记的文件：' + ($strayQ -join ', ')) }
  if ($nQ -gt 36000) { Write-Output "[WARN] 正文余量只剩 $(40000 - $nQ) 字符（阈值 4000，与 gate-coverage 一致），先收敛再加" }
  $vjQ = Join-Path $root 'versions.json'
  if (Test-Path -LiteralPath $vjQ) {
    try {
      $vvQ = Get-Content -LiteralPath $vjQ -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($vvQ.local -and $vvQ.vm -and $vvQ.local -ne $vvQ.vm) { Write-Output "[WARN] 两侧版本不一致：本机 $($vvQ.local) / 云主机 $($vvQ.vm) —— 先同步再继续" }
    } catch { Write-Output '[WARN] versions.json 无法解析' }
  }
  if (-not (Test-Path -LiteralPath $sd)) { New-Item -ItemType Directory -Force -Path $sd | Out-Null }
  ([ordered]@{ version = $ver; chars = $nQ; checked_at = (Get-Date).ToString('s') } | ConvertTo-Json) |
    Set-Content -LiteralPath $sf -Encoding UTF8
  if ($badQ) { exit 1 } else { exit 0 }
}

# 1) 体积预算
$n = $text.Length
Write-Output "[INFO] SKILL.md chars = $n (budget 40000)"
if ($n -gt 40000) { [void]$fails.Add("Over budget: $n > 40000, push details into references/") }

# 2) 悬空引用
$refs = [regex]::Matches($text, 'references/[A-Za-z0-9._-]+\.md') | ForEach-Object { $_.Value } | Sort-Object -Unique
Write-Output "[INFO] referenced files: $($refs.Count)"
foreach ($r in $refs) {
  $p = Join-Path $root ($r -replace '/', '\')
  if (-not (Test-Path -LiteralPath $p)) { [void]$fails.Add("Dangling reference: $r") }
}

# 3) 章节体积（跳过 ``` 围栏）
$cur = '(preamble)'; $inFence = $false; $acc = [ordered]@{}; $order = New-Object System.Collections.ArrayList
foreach ($line in ($text -split "`n")) {
  if ($line.TrimStart().StartsWith('```')) { $inFence = -not $inFence }
  if (-not $inFence -and $line.StartsWith('## ')) {
    $cur = $line.Substring(3).Trim(); [void]$order.Add($cur); $acc[$cur] = 0
  }
  if (-not $acc.Contains($cur)) { $acc[$cur] = 0 }
  $acc[$cur] += $line.Length
}
Write-Output '[INFO] section size Top5:'
$acc.GetEnumerator() | Sort-Object Value -Descending | Select-Object -First 5 | ForEach-Object { Write-Output ("       {0,6}  {1}" -f $_.Value, $_.Key) }

# 4) 经验条目 vs 索引行
$lessonsPath = Join-Path $root 'references\lessons-learned.md'
if (Test-Path -LiteralPath $lessonsPath) {
  $lt = [System.IO.File]::ReadAllText($lessonsPath, [System.Text.Encoding]::UTF8)
  $shardFiles = @(Get-ChildItem -LiteralPath (Join-Path $root 'references') -Filter 'lessons-*.md' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne 'lessons-learned.md' })
  $idx = ([regex]::Matches($lt, '(?m)^\|.*\|\s*\d+\s*\|\s*$')).Count
  $nums = @()
  foreach ($sf in $shardFiles) {
    $st = [System.IO.File]::ReadAllText($sf.FullName, [System.Text.Encoding]::UTF8)
    $nums += [regex]::Matches($st, '(?m)^## (\d+)\.') | ForEach-Object { [int]$_.Groups[1].Value }
  }
  $entries = $nums.Count
  if (([regex]::Matches($lt, '(?m)^## \d+\.')).Count -gt 0) {
    [void]$fails.Add('hub 里出现了条目原文：条目只放分片，hub 只放索引与检索口诀')
  }
  if ($lt.Length -gt 8000) { [void]$fails.Add("hub 过长（$($lt.Length) 字符）：索引 hub 不该长过 8k") }
  Write-Output "[INFO] lessons entries = $entries ($($shardFiles.Count) shards), index rows = $idx"
  $dupN = @($nums | Group-Object | Where-Object { $_.Count -gt 1 } | ForEach-Object { $_.Name })
  if ($dupN.Count -gt 0) { [void]$fails.Add("Duplicate lesson numbers: $($dupN -join ',')") }
  $sortedN = @($nums | Sort-Object)
  if (($sortedN -join ',') -ne ((1..$nums.Count) -join ',')) { [void]$fails.Add("Lesson numbers not 1..$($nums.Count)") }
  foreach ($m in [regex]::Matches($text, '第 (\d+) 条')) {
    $k = [int]$m.Groups[1].Value
    if ($k -gt $entries) { [void]$fails.Add("Body cites missing lesson #$k (have $entries)") }
  }
}

# 5) 过期体积自述
$mm = [regex]::Match($text, '当前约\s*([\d.]+)k\s*字符')
if ($mm.Success) {
  $claimed = [double]$mm.Groups[1].Value * 1000
  $diff = [math]::Abs($claimed - $n) / [math]::Max($n, 1)
  if ($diff -ge 0.15) { [void]$fails.Add("Self-declared size $($mm.Groups[1].Value)k vs actual $n (>15% off)") }
}

# 6) 未决标记（先剔除代码块与行内代码，避免把说明性文字/示例当成残留）
$detect = [regex]::Replace($text, '(?s)```.*?```', '')
$detect = [regex]::Replace($detect, '`[^`\n]*`', '')
foreach ($pat in @('TODO:', 'FIXME:', 'XXX:', '待补：')) {
  $c = ([regex]::Matches($detect, [regex]::Escape($pat))).Count
  if ($c -gt 0) { [void]$fails.Add("Leftover marker $pat x$c") }
}

# 7) 强制词频（默认静默，PIL_VERBOSE=1 才输出）
if ($env:PIL_VERBOSE) {
  foreach ($w in @('必须', '不要', '禁止')) {
    Write-Output "[INFO] mandatory-word count = $(([regex]::Matches($text, [regex]::Escape($w))).Count) ($w)"
  }
}

# 8) 预算余量告警 + references 登记完整性
if ($n -gt 36000) { Write-Output "[WARN] 正文余量只剩 $(40000 - $n) 字符（阈值 4000，与 gate-coverage 一致），先收敛再加" }
$refDir2 = Join-Path $root 'references'
if (Test-Path -LiteralPath $refDir2) {
  foreach ($f in (Get-ChildItem -LiteralPath $refDir2 -Filter *.md)) {
    if (-not $text.Contains('references/' + $f.Name)) { [void]$fails.Add("references/$($f.Name) 未在「本技能的文件分工」登记") }
  }
}

# 9) 两侧版本登记 + CHANGELOG 顶段版本一致性
$mvX = [regex]::Match($text, '当前版本：([\d.]+)')
$verX = if ($mvX.Success) { $mvX.Groups[1].Value } else { '' }
$vjP = Join-Path $root 'versions.json'
if (Test-Path -LiteralPath $vjP) {
  try {
    $vvP = Get-Content -LiteralPath $vjP -Raw -Encoding UTF8 | ConvertFrom-Json
    Write-Output "[INFO] versions.json local=$($vvP.local) vm=$($vvP.vm)"
    if ($vvP.local -and $vvP.vm -and $vvP.local -ne $vvP.vm) { Write-Output "[WARN] 两侧版本不一致：本机 $($vvP.local) / 云主机 $($vvP.vm) —— 先同步再继续" }
    if ($vvP.local -and $verX -and $vvP.local -ne $verX) { [void]$fails.Add("versions.json local $($vvP.local) vs 正文 当前版本 $verX（改版本时三处一起改）") }
    if ($vvP.vm -and $verX -and $vvP.vm -ne $verX) { Write-Output "[WARN] versions.json vm $($vvP.vm) 与正文 $verX 不一致 —— 另一侧还没同步，同步前别发布" }
  } catch { [void]$fails.Add('versions.json 解析失败') }
} else { Write-Output '[INFO] no versions.json, skip cross-side check' }
$clP2 = Join-Path $root 'CHANGELOG.md'
if (Test-Path -LiteralPath $clP2) {
  # changelog-top 只认「顶段标题在不在」，版本是否等于正文拆给 changelog-version：
  # 一条校验只回答一件事，出红时才知道是「没写顶段」还是「版本没跟」。
  $ct2 = [System.IO.File]::ReadAllText($clP2, [System.Text.Encoding]::UTF8)
  $mmC = [regex]::Match($ct2, '(?m)^##\s*([\d.]+)\s*[—–-]')
  if (-not $mmC.Success) { [void]$fails.Add('CHANGELOG 没有顶段标题（格式 ## x.y.z — YYYY-MM-DD）') }
  elseif ($verX -and $mmC.Groups[1].Value -ne $verX) { [void]$fails.Add("CHANGELOG top $($mmC.Groups[1].Value) vs body $verX") }
}

# 9b) versions.json updated 日期必须与 CHANGELOG 顶段那一版的日期一致
if ((Test-Path -LiteralPath $vjP) -and (Test-Path -LiteralPath $clP2)) {
  $ddP = ''
  try { $ddP = [string](Get-Content -LiteralPath $vjP -Raw -Encoding UTF8 | ConvertFrom-Json).updated } catch { $ddP = '' }
  $mddP = [regex]::Match([System.IO.File]::ReadAllText($clP2, [System.Text.Encoding]::UTF8), '(?m)^##\s*[\d.]+\s*[—–-]\s*(\d{4}-\d{2}-\d{2})')
  if (-not $ddP) { [void]$fails.Add('versions.json 缺 updated 日期（格式 YYYY-MM-DD）') }
  elseif (-not $mddP.Success) { [void]$fails.Add('CHANGELOG 顶段没写日期（格式 ## x.y.z — YYYY-MM-DD）') }
  elseif ($ddP -ne $mddP.Groups[1].Value) { [void]$fails.Add("versions.json updated $ddP 与 CHANGELOG 顶段日期 $($mddP.Groups[1].Value) 不一致") }
}
# 9c) 体检记录必须是当前这一版：改完版本没重跑体检单，以前只能靠记性，现在点名
$hjP = Join-Path (Join-Path $root '_state') 'health.json'
if ((Test-Path -LiteralPath $hjP) -and $verX) {
  $hvP = ''
  try { $hvP = [string](Get-Content -LiteralPath $hjP -Raw -Encoding UTF8 | ConvertFrom-Json).version } catch { $hvP = '' }
  if ($hvP -and $hvP -ne $verX) { if ($env:PIL_JUST_INSTALLED -eq "1") { Write-Output "[WARN] 刚安装完 v$verX，体检记录还是 v$hvP —— 请跑一次 node scripts/healthcheck.mjs" } else { [void]$fails.Add("体检记录停在 v$hvP，当前正文 v$verX —— 改完版本没重跑 healthcheck") } }
}
# 9d) 正文里写的命令行参数必须在对应脚本里真实存在
$flagBadP = @()
foreach ($dm in [regex]::Matches($text, '(scripts[\\/][\w.-]+\.(?:mjs|ps1|sh))([^\n]*)')) {
  $dn = $dm.Groups[1].Value -replace '^.*[\\/]', ''
  $dp = Join-Path (Join-Path $root 'scripts') $dn
  if (-not (Test-Path -LiteralPath $dp)) { continue }
  $drest = ($dm.Groups[2].Value -split '#', 2)[0]
  $dsrc = [System.IO.File]::ReadAllText($dp, [System.Text.Encoding]::UTF8)
  foreach ($fm in [regex]::Matches($drest, '(?<![\w-])(--[a-z][a-z0-9-]+|-[A-Z][A-Za-z]+)')) {
    $fl = $fm.Groups[1].Value
    if ($dsrc.Contains($fl) -or $dsrc.Contains($fl.TrimStart('-'))) { continue }
    $flagBadP += "$dn 没有参数 $fl"
  }
}
$flagBadP = @($flagBadP | Select-Object -Unique)
if ($flagBadP.Count -gt 0) { [void]$fails.Add('正文写的参数脚本里没有：' + ($flagBadP -join '；')) }
# 9f) 必检脚本齐全：以前只有 --quick 查这一项，全量审计根本不看，少一个脚本全量照样通过
$missF = @($needQ | Where-Object { -not (Test-Path -LiteralPath (Join-Path $root ($_ -replace '/', '\'))) })
if ($missF.Count) { [void]$fails.Add('缺少脚本：' + ($missF -join ', ')) }
# 9e) 纪律 vs 校验对照表：每条校验都得有条规矩引用它，引用的 id 也必须真实存在
$rcP = Join-Path (Join-Path $root 'references') 'rule-coverage.md'
if (-not (Test-Path -LiteralPath $rcP)) {
  [void]$fails.Add('缺 references/rule-coverage.md（纪律 vs 校验对照表）')
} else {
  $rcT = [System.IO.File]::ReadAllText($rcP, [System.Text.Encoding]::UTF8)
  $rcIds = @([regex]::Matches($rcT, '`check:([a-z][a-z0-9-]+)`') | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)
  $rcBad = @($rcIds | Where-Object { $checkIds -notcontains $_ })
  if ($rcBad.Count) { [void]$fails.Add('rule-coverage 引用了不存在的校验：' + ($rcBad -join ', ')) }
  $rcMiss = @($checkIds | Where-Object { $rcIds -notcontains $_ })
  if ($rcMiss.Count) { [void]$fails.Add('这些校验没有对应规矩（加门就得在 rule-coverage 登记）：' + ($rcMiss -join ', ')) }
  $rcEmpty = 0
  foreach ($rm in [regex]::Matches($rcT, '(?m)^\|\s*[^|\r\n]+\|\s*`manual`\s*\|([^|\r\n]*)\|')) {
    if ($rm.Groups[1].Value.Trim().Length -lt 4) { $rcEmpty++ }
  }
  if ($rcEmpty -gt 0) { [void]$fails.Add("rule-coverage 里有 $rcEmpty 条规矩只写 manual 没写为什么机器拦不住") }
}
$allowRoot = @('SKILL.md','README.md','CHANGELOG.md','versions.json','install.ps1','update.ps1','.gitignore')
$stray = @(Get-ChildItem -LiteralPath $root -File | Where-Object { $allowRoot -notcontains $_.Name -and $_.Name -match '\.(md|mjs|ps1|sh|json|css)$' } | ForEach-Object { $_.Name })
if ($stray.Count) { [void]$fails.Add('根目录有未登记的文件：' + ($stray -join ', ')) }
Write-Output ''
if ($fails.Count -gt 0) {
  foreach ($f in $fails) { Write-Output "[FAIL] $f" }
  exit 1
}
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCmd) {
  Push-Location (Join-Path $PSScriptRoot '..')
  & node (Join-Path $PSScriptRoot 'check-charter-refs.mjs')
  $ccExit = $LASTEXITCODE
  Pop-Location
  if ($ccExit -ne 0) { Write-Output '[FAIL] charter refs invalid'; exit 1 }
} else {
  Write-Output '[WARN] node missing, skip charter ref check'
}

# 全量审计也刷新基线，避免下次 --quick 误报 [NEW]（与 quick 分支一致）
$skillRootF = Join-Path $PSScriptRoot '..'
$sdF = Join-Path $skillRootF '_state'
if (-not (Test-Path -LiteralPath $sdF)) { New-Item -ItemType Directory -Force -Path $sdF | Out-Null }
$mF = Select-String -LiteralPath (Join-Path $skillRootF 'SKILL.md') -Pattern '当前版本：([0-9]+\.[0-9]+\.[0-9]+)' | Select-Object -First 1
if ($mF) {
  ([ordered]@{ version = $mF.Matches[0].Groups[1].Value; chars = $n; checked_at = (Get-Date).ToString('s') } | ConvertTo-Json) |
    Set-Content -LiteralPath (Join-Path $sdF 'last-call.json') -Encoding UTF8
}
$verF = if ($mF) { $mF.Matches[0].Groups[1].Value } else { '?' }
Write-Output "[OK] v$verF | $n chars | 全量审计通过"
Write-Output '[ OK ] skill audit passed'
exit 0
