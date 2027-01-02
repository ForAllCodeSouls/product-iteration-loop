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
  [switch]$SkipAudit,
  [int]$KeepSnapshots = 5,
  [int]$MaxArchiveMB = 200,
  [string]$ArchiveDir = "",
  [switch]$PruneOnly
)

# ---- 0b) prune old rollback snapshots ------------------------------------
# Every install drops a full-skill zip (~1.2 MB) into _archive and nothing ever
# removed them, so the folder only grows. Policy: keep the newest N snapshots,
# and if the folder is still over the cap, drop the oldest until it fits.
# -PruneOnly + -ArchiveDir exist so this can be tested without a real install.

# Cap is no longer a fixed 200 MB: a disk with 1 GB free and a disk with 200 GB
# free should not get the same budget. Auto rule = free/50 clamped to 50..200 MB.
# -MaxArchiveMB still wins when the caller pins it (and is clamped by auto too).
function Get-ArchiveCapMB([string]$dir, [int]$maxMB) {
  $auto = 200
  $freeMB = 0
  try {
    $full = [System.IO.Path]::GetFullPath($dir)
    $drive = [System.IO.DriveInfo]::new([System.IO.Path]::GetPathRoot($full))
    $freeMB = [int]($drive.AvailableFreeSpace / 1MB)
  } catch { $freeMB = 0 }
  if ($freeMB -gt 0) {
    $auto = [int]($freeMB / 50)
    if ($auto -lt 50) { $auto = 50 }
    if ($auto -gt 200) { $auto = 200 }
  }
  if ($maxMB -le 0) { return @{ cap = $auto; used = $auto; freeMB = $freeMB } }
  $cap = $maxMB
  if ($auto -lt $cap) { $cap = $auto }
  return @{ cap = $cap; used = $cap; freeMB = $freeMB }
}

# Snapshot names carry the moment they were taken (pre-<ver>-yyyyMMdd-HHmmss).
# Sorting by LastWriteTime alone means a snapshot copied in by hand (or restored
# from a backup) looks like the newest one and the real newest gets pruned.
function Get-SnapshotStamp([string]$name) {
  $m = [regex]::Match($name, '(\d{8})-(\d{6})')
  if ($m.Success) { return $m.Groups[1].Value + $m.Groups[2].Value }
  return ""
}

function Invoke-Prune([string]$dir, [int]$keep, [int]$maxMB) {
  if (-not (Test-Path -LiteralPath $dir)) { return "" }
  $info = Get-ArchiveCapMB $dir $maxMB
  $capMB = $info.cap
  $key = { param($z)
    $s = Get-SnapshotStamp $z.Name
    if ($s) { $s } else { $z.LastWriteTime.ToString("yyyyMMdd-HHmmss") }
  }
  $zips = @(Get-ChildItem -LiteralPath $dir -Filter *.zip -File | Sort-Object { & $key $_ } -Descending)
  $removed = 0
  if ($zips.Count -gt $keep) {
    foreach ($z in $zips[$keep..($zips.Count - 1)]) { Remove-Item -LiteralPath $z.FullName -Force; $removed++ }
    $zips = @(Get-ChildItem -LiteralPath $dir -Filter *.zip -File | Sort-Object { & $key $_ } -Descending)
  }
  $sumMB = 0
  foreach ($z in $zips) { $sumMB += $z.Length / 1MB }
  if ($zips.Count -gt 1 -and $sumMB -gt $capMB) {
    $oldest = @($zips | Sort-Object { & $key $_ })
    foreach ($z in $oldest) {
      if ($sumMB -le $capMB) { break }
      if (@(Get-ChildItem -LiteralPath $dir -Filter *.zip -File).Count -le 1) { break }
      $sumMB -= $z.Length / 1MB
      Remove-Item -LiteralPath $z.FullName -Force
      $removed++
    }
  }
  $left = @(Get-ChildItem -LiteralPath $dir -Filter *.zip -File).Count
  $note = "cap ${capMB}MB"
  if ($info.freeMB -gt 0) { $note += " (disk free $([math]::Round($info.freeMB / 1024, 1))GB)" }
  return "pruned $removed snapshot(s), keep $left, $note"
}

if ($PruneOnly) {
  if (-not $ArchiveDir) { throw "-PruneOnly needs -ArchiveDir" }
  Write-Host ("==> " + (Invoke-Prune $ArchiveDir $KeepSnapshots $MaxArchiveMB)) -ForegroundColor Green
  exit 0
}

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

# 2b) pre-flight: a package that is missing pieces must never reach the target.
#     Before this check, install deleted the old references/ and scripts/ first, so a
#     truncated download (half a zip, a branch with a file removed) left the skill half-installed
#     and only the audit at the end noticed. Now nothing is touched until the package is whole.
$need = @(
  "SKILL.md", "CHANGELOG.md", "versions.json", "README.md",
  "references/file-map.md", "references/scene-index.md", "references/lessons-learned.md",
  "scripts/audit-skill.sh", "scripts/audit-skill.ps1",
  "scripts/gate-coverage.mjs", "scripts/gate-selftest.mjs",
  "scripts/check-registry.mjs", "scripts/healthcheck.mjs"
)
$missing = @($need | Where-Object { -not (Test-Path -LiteralPath (Join-Path $src $_)) })
if ($missing.Count -gt 0) {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  throw ("bad package (incomplete download?): missing " + ($missing -join ", ") + " -- target left untouched")
}
$srcScripts = (Get-ChildItem (Join-Path $src "scripts") -File).Count
$srcRefs    = (Get-ChildItem (Join-Path $src "references") -Filter *.md).Count
if ($srcScripts -lt 15 -or $srcRefs -lt 20) {
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  throw ("bad package: only $srcScripts scripts / $srcRefs references (expected >= 15 / >= 20) -- target left untouched")
}
Say ("    package ok: " + $srcScripts + " scripts, " + $srcRefs + " references") "Green"

# 3) prepare target, back up old version
New-Item -ItemType Directory -Force -Path $Target | Out-Null
$arch = Join-Path $Target "_archive"
New-Item -ItemType Directory -Force -Path $arch | Out-Null
$oldSkill = Join-Path $Target "SKILL.md"
$rollbackZip = ""
if (Test-Path -LiteralPath $oldSkill) {
  $oldVer = Get-SkillVersion $oldSkill
  $bak = Join-Path $arch ("SKILL.md.bak." + (Get-Date -Format "yyyyMMdd-HHmmss") + ".v" + $oldVer)
  Copy-Item -LiteralPath $oldSkill -Destination $bak
  Say ("    backup: _archive\" + (Split-Path $bak -Leaf)) "DarkGray"
  # 3b) one-file rollback snapshot of everything we are about to overwrite.
  #     Copying blindly means a failed post-check leaves the user with a half-new skill;
  #     with this zip we can put the previous install back exactly as it was.
  Say ("    " + (Invoke-Prune $arch $KeepSnapshots $MaxArchiveMB)) "DarkGray"
  # Pre-flight disk space: a snapshot plus the new copy needs a few MB; installing on a
  # nearly full disk fails halfway and leaves a half-copied skill (worse than not installing).
  $needMB = 24
  $freeMB = 0
  try {
    $full = [System.IO.Path]::GetFullPath($Target)
    $freeMB = [int]([System.IO.DriveInfo]::new([System.IO.Path]::GetPathRoot($full)).AvailableFreeSpace / 1MB)
  } catch { $freeMB = 0 }
  if ($freeMB -gt 0 -and $freeMB -lt $needMB) {
    throw ("not enough disk space: " + $freeMB + " MB free, need ~" + $needMB + " MB -- target left untouched")
  }
  if ($freeMB -gt 0) { Say ("    disk ok: " + $freeMB + " MB free") "DarkGray" }
  $rollbackZip = Join-Path $arch ("pre-" + $oldVer + "-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".zip")
  $stage = Join-Path $tmp "snap"
  New-Item -ItemType Directory -Force -Path $stage | Out-Null
  foreach ($item in @("SKILL.md", "CHANGELOG.md", "versions.json", "README.md", "references", "scripts")) {
    $sp = Join-Path $Target $item
    if (Test-Path -LiteralPath $sp) { Copy-Item -LiteralPath $sp -Destination (Join-Path $stage $item) -Recurse -Force }
  }
  try {
    [System.IO.Compression.ZipFile]::CreateFromDirectory($stage, $rollbackZip)
    Say ("    rollback snapshot: _archive\" + (Split-Path $rollbackZip -Leaf)) "DarkGray"
  } catch {
    $rollbackZip = ""
    Say "    rollback snapshot failed (continuing without it)" "Yellow"
  }
  Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
}

# 4) overwrite (delete then copy; keep _state and _archive)
#    versions.json is what the local-vs-vm drift check reads, and README.md is the first thing
#    a reader opens -- both were silently left behind at the old value until post-check caught it.
foreach ($f in @("SKILL.md", "CHANGELOG.md", "versions.json", "README.md")) {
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

# 4b) post-check: same integrity bar as the pre-flight, measured on what actually landed.
#     A copy that silently dropped files (locked file, disk full, AV) is worse than a failed
#     install, because the skill will look installed until something calls a missing script.
$bad = @($need | Where-Object { -not (Test-Path -LiteralPath (Join-Path $Target $_)) })
if ($scripts -lt $srcScripts -or $refs -lt $srcRefs -or $instVer -ne $newVer) {
  $bad += @("count/version mismatch: refs $refs/$srcRefs, scripts $scripts/$srcScripts, ver '$instVer' vs '$newVer'")
}
if ($bad.Count -gt 0) {
  Say ("!! post-check failed: " + ($bad -join "; ")) "Red"
  if ($rollbackZip -and (Test-Path -LiteralPath $rollbackZip)) {
    Say "==> rolling back to previous install" "Yellow"
    foreach ($item in @("SKILL.md", "CHANGELOG.md", "versions.json", "README.md", "references", "scripts")) {
      $tp = Join-Path $Target $item
      if (Test-Path -LiteralPath $tp) { Remove-Item -LiteralPath $tp -Recurse -Force }
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($rollbackZip, $Target)
    Say ("    restored from _archive\" + (Split-Path $rollbackZip -Leaf)) "Green"
    throw "install aborted; previous install restored"
  }
  throw "install aborted; no rollback snapshot, target may be incomplete (re-run install after fixing the cause)"
}
Say "    post-check ok (required files, counts, version)" "Green"

# 4c) version cross-check: show the version of every copy side by side, so "it is installed
#     but that copy is still 1.31.x" is visible right here instead of after a failed run.
#     Sources: what we just installed, the other local copy (if any), and versions.json's vm
#     field (what the Linux side last registered).
$verLines = @("installed v" + $instVer)
try {
  $otherDir = Join-Path $env:USERPROFILE "Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\product-iteration-loop"
  $otherSkill = Join-Path $otherDir "SKILL.md"
  $same = $false
  try { $same = ([System.IO.Path]::GetFullPath($otherDir) -eq [System.IO.Path]::GetFullPath($Target)) } catch { $same = $true }
  if (-not $same -and (Test-Path -LiteralPath $otherSkill)) { $verLines += "sibling v" + (Get-SkillVersion $otherSkill) }
} catch { }
try {
  $vj = Join-Path $Target "versions.json"
  if (Test-Path -LiteralPath $vj) {
    $vjVer = (Get-Content -LiteralPath $vj -Raw -Encoding UTF8 | ConvertFrom-Json).vm
    if ($vjVer) { $verLines += "linux-registered v" + $vjVer }
  }
} catch { }
Say ("    versions: " + ($verLines -join " | ")) "DarkGray"
if ($verLines.Count -gt 1) {
  $diff = @($verLines | Where-Object { $_ -notmatch ("v" + [regex]::Escape($instVer) + "$") })
  if ($diff.Count) { Say ("    warning: another copy is not on v" + $instVer + " (" + ($diff -join ", ") + ") -- sync it, or the next run may use the old rules") "Yellow" }
}

# 5) self check
if (-not $SkipAudit) {
  $aud = Join-Path $Target "scripts\audit-skill.ps1"
  if (Test-Path -LiteralPath $aud) {
    Say "==> audit" "Cyan"
    # A fresh install always has a stale _state\health.json (this machine never health-checked the
    # new version yet), so a plain audit printed FAIL right after every install -- a false alarm that
    # trains people to ignore the audit. Tell the audit we just installed: it downgrades that single
    # check to WARN, and we point at the command that actually records it.
    $env:PIL_JUST_INSTALLED = "1"
    & powershell -NoProfile -ExecutionPolicy Bypass -File $aud -Quick
    Remove-Item Env:PIL_JUST_INSTALLED -ErrorAction SilentlyContinue
    if ($LASTEXITCODE -ne 0) { Say ("audit returned exit " + $LASTEXITCODE) "Yellow" }
  }
}
Say ""
Say ("done. target: " + $Target) "Cyan"
Say "next: node scripts/healthcheck.mjs  (record this machine's health; the audit warns until then)" "DarkGray"
