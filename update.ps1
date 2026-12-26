# update.ps1 - one-shot: commit -> push -> reinstall into local skills dir
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\update.ps1
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -Message "feat: add xxx"
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -NoPush      # commit + install only
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -NoInstall   # commit + push only
# Push reuses the Windows credential store for github.com; falls back to plain
# `git push` (Git Credential Manager prompt) when no stored credential is found.
# Pure ASCII on purpose: PS 5.1 mis-decodes non-BOM UTF-8 script files.
param(
  [string]$Message  = "",
  [string]$User     = "ForAllCodeSouls",
  [string]$Repo     = "product-iteration-loop",
  [string]$Branch   = "main",
  [string]$Target   = "$env:LOCALAPPDATA\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\product-iteration-loop",
  [switch]$NoPush,
  [switch]$NoInstall,
  [switch]$SkipAudit
)

# NOTE: keep "Continue" here. git writes progress/warnings to stderr, and under
# "Stop" PS 5.1 turns those into NativeCommandError and aborts the script.
# Every external command below is checked via $LASTEXITCODE and throws explicitly.
$ErrorActionPreference = "Continue"
$ProgressPreference    = "SilentlyContinue"
$RepoDir = $PSScriptRoot

function Say($m, $c = "Gray") { Write-Host $m -ForegroundColor $c }

function Get-SkillVersion([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return "" }
  $txt = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
  $m = [regex]::Match($txt, '\u5f53\u524d\u7248\u672c[:\uff1a]\s*v?(\d+\.\d+\.\d+)')
  if (-not $m.Success) { $m = [regex]::Match($txt, '(\d+\.\d+\.\d+)') }
  if ($m.Success) { return $m.Groups[1].Value }
  return ""
}

# ---- 0) sanity ------------------------------------------------------------
if (-not (Test-Path -LiteralPath (Join-Path $RepoDir ".git"))) {
  throw "not a git repo: $RepoDir"
}
$ver = Get-SkillVersion (Join-Path $RepoDir "SKILL.md")
if (-not $ver) { throw "cannot read version from SKILL.md" }
Say "==> repo: $RepoDir  (v$ver)" "Cyan"

# ---- 1) commit -----------------------------------------------------------
$status = git -C $RepoDir status --porcelain
if ([string]::IsNullOrWhiteSpace($status)) {
  Say "==> no changes, skip commit" "DarkGray"
} else {
  $changed = ($status -split "`n" | Where-Object { $_.Trim() }).Count
  Say "==> $changed changed path(s)"
  if ([string]::IsNullOrWhiteSpace($Message)) { $Message = "chore: sync v$ver" }
  git -C $RepoDir add -A
  git -C $RepoDir -c user.name="product-iteration-loop" -c user.email="dev@local" commit -qm $Message
  if ($LASTEXITCODE -ne 0) { throw "git commit failed (exit $LASTEXITCODE)" }
  Say ("    committed: " + (git -C $RepoDir log --oneline -1)) "Green"
}

# ---- 2) push -------------------------------------------------------------
if ($NoPush) {
  Say "==> push skipped (-NoPush)" "DarkGray"
} else {
  $b64 = ""
  try {
    $cs = @'
using System; using System.Runtime.InteropServices;
public class PilCred {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct CREDENTIAL { public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten; public int CredentialBlobSize; public IntPtr CredentialBlob;
    public int Persist; public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName; }
  [DllImport("advapi32", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool CredRead(string t, int ty, int f, out IntPtr c);
  [DllImport("advapi32")] public static extern void CredFree(IntPtr c);
  public static string[] Get(string t) { IntPtr p; if(!CredRead(t,1,0,out p)) return null;
    CREDENTIAL c=(CREDENTIAL)Marshal.PtrToStructure(p,typeof(CREDENTIAL));
    string pw=Marshal.PtrToStringUni(c.CredentialBlob,c.CredentialBlobSize/2); CredFree(p);
    return new string[]{c.UserName,pw}; } }
'@
    if (-not ("PilCred" -as [type])) { Add-Type -TypeDefinition $cs -Language CSharp }
    $cred = [PilCred]::Get("git:https://github.com")
    if ($cred) {
      $b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($cred[0] + ":" + $cred[1]))
      Say ("==> push (stored credential, user " + $cred[0] + ")") "Cyan"
    }
  } catch {
    Say "    credential read failed, will fall back to GCM" "Yellow"
  }

  if ($b64) {
    $out = git -C $RepoDir -c credential.helper= -c http.extraheader="AUTHORIZATION: basic $b64" push origin $Branch 2>&1
    $code = $LASTEXITCODE
  } else {
    Say "==> push (Git Credential Manager, a login window may appear)" "Cyan"
    $out = git -C $RepoDir push origin $Branch 2>&1
    $code = $LASTEXITCODE
  }
  $out | Where-Object { $_ -notmatch 'basic|ghp_|github_pat_' } | ForEach-Object { Say ("    " + $_) "DarkGray" }

  if ($code -ne 0) {
    if (($out -join " ") -match 'Everything up-to-date|up-to-date') {
      Say "==> nothing to push" "DarkGray"
    } else {
      throw "git push failed (exit $code)"
    }
  } else {
    $remote = git -C $RepoDir rev-parse --short "origin/$Branch" 2>$null
    Say "==> pushed, origin/$Branch at $remote" "Green"
  }
}

# ---- 3) reinstall into local skills dir ----------------------------------
if ($NoInstall) {
  Say "==> install skipped (-NoInstall)" "DarkGray"
} else {
  $inst = Join-Path $RepoDir "install.ps1"
  if (-not (Test-Path -LiteralPath $inst)) { throw "install.ps1 not found next to update.ps1" }
  Say "==> install -> $Target" "Cyan"
  $argList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $inst, "-User", $User, "-Repo", $Repo, "-Branch", $Branch, "-Target", $Target)
  if ($SkipAudit) { $argList += "-SkipAudit" }
  & powershell @argList
  if ($LASTEXITCODE -ne 0) { Say ("install.ps1 returned exit " + $LASTEXITCODE) "Yellow" }
}

# ---- 4) summary ----------------------------------------------------------
$localVer = Get-SkillVersion (Join-Path $Target "SKILL.md")
Say ""
Say ("done. skill v" + $localVer + " installed at " + $Target) "Cyan"
Say ("repo: https://github.com/" + $User + "/" + $Repo) "Cyan"
