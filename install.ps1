# install.ps1 - pull product-iteration-loop from GitHub and install into local skills dir
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\install.ps1
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Target "D:\skills\product-iteration-loop"
# Behavior:
#   - overwrites SKILL.md / CHANGELOG.md / references / scripts only
#   - keeps local _state (runtime pointers) and _archive (history backups)
#   - backs up the old SKILL.md into _archive before overwriting
#   - runs audit-skill.ps1 -Quick at the end unless -SkipAudit
# Note: this file is intentionally pure ASCII so PS 5.1 never mis-decodes it.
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

function Get-SkillVersion([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return "" }
  $txt = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  $m = [regex]::Match($txt, '\u5f53\u524d\u7248\u672c[:\uff1a]\s*v?(\d+\.\d+\.\d+)')
  if (-not $m.Success) { $m = [regex]::Match($txt, '(\d+\.\d+\.\d+)') }
  if ($m.Success) { return $m.Groups[1].Value }
  return ""
}

Say "==> source: https://github.com/$User/$Repo ($Branch)" "Cyan"
Say "==> target: $Target"

# 1) download zip (public repo -> codeload, no token needed)
#    NOTE: codeload refs/heads/<branch> is CDN-cached and may still serve the old zip
#    for minutes after a push (observed: pushed v1.11.0, install fetched 1.10.0).
#    Resolve the latest commit sha via api and download by sha; fall back to branch.
$tmp = Join-Path $env:TEMP ("pil-install-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$zip = Join-Path $tmp "src.zip"
$rev = $Branch
try {
  $apiUrl = "https://api.github.com/repos/$User/$Repo/git/ref/heads/$Branch"
  $sha = (Invoke-RestMethod -Uri $apiUrl -Headers @{ 'User-Agent' = 'pil-install' } -TimeoutSec 20).object.sha
  if ($sha -match '^[0-9a-f]{40}$') { $rev = $sha }
} catch { $rev = $Branch }
$url = "https://codeload.github.com/$User/$Repo/zip/$rev"
try {
  Invoke-WebRequest -Uri $url -OutFile $zip -TimeoutSec 90 -UseBasicParsing
  Say ("    downloaded " + [math]::Round((Get-Item $zip).Length / 1024, 1) + " KB (rev " + $rev.Substring(0, [Math]::Min(7, $rev.Length)) + ")") "Green"
} catch {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  throw ("download failed: " + $_.Exception.Message + " (check network / repo name / visibility)")
}

# 2) extract
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ext = Join-Path $tmp "ext"
[System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $ext)
$top = Get-ChildItem $ext -Directory | Select-Object -First 1
if (-not $top) { throw "bad zip: no top-level folder" }
$src = $top.FullName
if (-not (Test-Path -LiteralPath (Join-Path $src "SKILL.md"))) { throw "bad zip: SKILL.md missing" }
$newVer = Get-SkillVersion (Join-Path $src "SKILL.md")
Say "    remote version: $newVer" "Green"

# 3) prepare target, back up old version
New-Item -ItemType Directory -Force -Path $Target | Out-Null
$arch = Join-Path $Target "_archive"
New-Item -ItemType Directory -Force -Path $arch | Out-Null
$oldSkill = Join-Path $Target "SKILL.md"
if (Test-Path -LiteralPath $oldSkill) {
  $oldVer = Get-SkillVersion $oldSkill
  $bak = Join-Path $arch ("SKILL.md.bak." + (Get-Date -Format "yyyyMMdd-HHmmss") + ".v" + $oldVer)
  Copy-Item -LiteralPath $oldSkill -Destination $bak
  Say ("    backup: _archive\" + (Split-Path $bak -Leaf)) "DarkGray"
}

# 4) overwrite (delete then copy; keep _state and _archive)
foreach ($f in @("SKILL.md", "CHANGELOG.md")) {
  $p = Join-Path $Target $f
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force }
  Copy-Item -LiteralPath (Join-Path $src $f) -Destination $p
}
foreach ($d in @("references", "scripts")) {
  $p = Join-Path $Target $d
  if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force }
  Copy-Item -LiteralPath (Join-Path $src $d) -Destination $p -Recurse
}
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue

$refs    = (Get-ChildItem (Join-Path $Target "references") -Filter *.md -ErrorAction SilentlyContinue).Count
$scripts = (Get-ChildItem (Join-Path $Target "scripts") -File -ErrorAction SilentlyContinue).Count
$instVer = Get-SkillVersion (Join-Path $Target "SKILL.md")
Say ("==> installed v" + $instVer + "  (refs " + $refs + ", scripts " + $scripts + ")") "Green"
if ($instVer -ne $newVer) { Say "WARNING: version mismatch after copy" "Yellow" }

# 5) self check
if (-not $SkipAudit) {
  $aud = Join-Path $Target "scripts\audit-skill.ps1"
  if (Test-Path -LiteralPath $aud) {
    Say "==> audit" "Cyan"
    & powershell -NoProfile -ExecutionPolicy Bypass -File $aud -Quick
    if ($LASTEXITCODE -ne 0) { Say ("audit returned exit " + $LASTEXITCODE) "Yellow" }
  }
}
Say ""
Say ("done. target: " + $Target) "Cyan"
