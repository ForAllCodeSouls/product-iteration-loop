# install.ps1 -- 从 GitHub 拉取 product-iteration-loop 并安装到本地技能目录
# 用法：
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Target "D:\skills\product-iteration-loop"
# 特点：只覆盖 SKILL.md / CHANGELOG.md / references / scripts，
#       保留本地 _state（巡检指针等运行时状态）与 _archive（历史备份），
#       覆盖前自动把旧 SKILL.md 备份进 _archive。
param(
  [string]$User   = "ForAllCodeSouls",
  [string]$Repo   = "product-iteration-loop",
  [string]$Branch = "main",
  [string]$Target = "$env:LOCALAPPDATA\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\product-iteration-loop",
  [switch]$SkipAudit
)

$ErrorActionPreference = "Stop"
$ProgressPreference    = "SilentlyContinue"

function Say($m, $c = "Gray") { Write-Host $m -ForegroundColor $c }

Say "==> 源: https://github.com/$User/$Repo ($Branch)" "Cyan"
Say "==> 目标: $Target"

# 1) 下载 zip（公开仓库走 codeload，无需 token）
$tmp = Join-Path $env:TEMP ("pil-install-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$zip = Join-Path $tmp "src.zip"
$url = "https://codeload.github.com/$User/$Repo/zip/refs/heads/$Branch"
try {
  Invoke-WebRequest -Uri $url -OutFile $zip -TimeoutSec 60 -UseBasicParsing
  Say "    下载完成 $([math]::Round((Get-Item $zip).Length/1024,1)) KB" "Green"
} catch {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  throw "下载失败：$($_.Exception.Message)。检查网络，或仓库是否改名/转私有。"
}

# 2) 解压
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ext = Join-Path $tmp "ext"
[System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $ext)
$src = Get-ChildItem $ext -Directory | Select-Object -First 1
if (-not $src) { throw "zip 结构异常：找不到顶层目录" }
$src = $src.FullName
if (-not (Test-Path (Join-Path $src "SKILL.md"))) { throw "异常：解压后没有 SKILL.md" }
$newVer = (Select-String -LiteralPath (Join-Path $src "SKILL.md") -Pattern "当前版本：(\S+)" | Select-Object -First 1).Matches.Groups[1].Value
Say "    远端版本: $newVer" "Green"

# 3) 准备目标目录，备份旧版
New-Item -ItemType Directory -Force -Path $Target | Out-Null
$arch = Join-Path $Target "_archive"
New-Item -ItemType Directory -Force -Path $arch | Out-Null
$oldSkill = Join-Path $Target "SKILL.md"
if (Test-Path -LiteralPath $oldSkill) {
  $oldVer = (Select-String -LiteralPath $oldSkill -Pattern "当前版本：(\S+)" | Select-Object -First 1).Matches.Groups[1].Value
  $bak = Join-Path $arch ("SKILL.md.bak." + (Get-Date -Format "yyyyMMdd-HHmmss") + ".v" + $oldVer)
  Copy-Item -LiteralPath $oldSkill -Destination $bak
  Say "    已备份旧版 v$oldVer -> _archive\$(Split-Path $bak -Leaf)" "DarkGray"
}

# 4) 覆盖（先删再拷；保留 _state / _archive）
foreach ($item in @("SKILL.md","CHANGELOG.md")) {
  $p = Join-Path $Target $item
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force }
  Copy-Item -LiteralPath (Join-Path $src $item) -Destination $p
}
foreach ($dir in @("references","scripts")) {
  $p = Join-Path $Target $dir
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force }
  Copy-Item -LiteralPath (Join-Path $src $dir) -Destination $p -Recurse
}
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue

$refs    = (Get-ChildItem (Join-Path $Target "references") -Filter *.md -ErrorAction SilentlyContinue).Count
$scripts = (Get-ChildItem (Join-Path $Target "scripts") -File -ErrorAction SilentlyContinue).Count
Say "==> 已安装 v$newVer  (refs $refs, scripts $scripts)" "Green"

# 5) 自检
if (-not $SkipAudit) {
  $aud = Join-Path $Target "scripts\audit-skill.ps1"
  if (Test-Path -LiteralPath $aud) {
    Say "==> 自检" "Cyan"
    & powershell -NoProfile -ExecutionPolicy Bypass -File $aud -Quick
    if ($LASTEXITCODE -ne 0) { Say "自检未通过（exit $LASTEXITCODE），请检查输出" "Yellow" }
  }
}
Say ""
Say "完成。目标目录：$Target" "Cyan"
