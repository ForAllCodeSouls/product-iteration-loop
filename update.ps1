# update.ps1 - one-shot: commit -> push -> reinstall into local skills dir
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\update.ps1
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -Message "feat: add xxx"
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -NoPush      # commit + install only
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -NoInstall   # commit + push only
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -NoWaitCi    # push, do not wait for CI
#   powershell -ExecutionPolicy Bypass -File .\update.ps1 -AllowCITimeout -CiTimeoutSec 600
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
  [switch]$SkipAudit,
  [switch]$NoWaitCi,
  [switch]$AllowCITimeout,
  [int]$CiTimeoutSec = 480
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

  # 1.31.43: five failed pushes in one round turned out to be a flaky link, not a bad commit.
  # ls-remote is a few hundred bytes and separates "link is down" from "push was rejected"
  # before we push at all -- and spots "remote already has our commit", skipping a no-op push.
  $headPre = (git -C $RepoDir rev-parse HEAD 2>$null).Trim()
  # Offline, ls-remote can hang for minutes -- worse to wait on than the push itself.
  # Give it a budget: below 1 KB/s for 15 s counts as dead.
  $netBudget = @("-c", "http.lowSpeedLimit=1000", "-c", "http.lowSpeedTime=15")
  $probe = git -C $RepoDir @netBudget ls-remote origin ("refs/heads/" + $Branch) 2>&1
  $probeExit = $LASTEXITCODE
  $probeText = ($probe | Out-String).Trim()
  if ($probeExit -ne 0) {
    Say ("!! remote not reachable before pushing: " + $probeText.Split("`n")[-1]) "Red"
    throw "network unreachable -- could not read origin refs, so no push was attempted. Nothing was installed; fix the link and re-run."
  }
  if ($headPre -and $probeText -match [regex]::Escape($headPre)) {
    Say ("==> remote already at " + $headPre.Substring(0,7) + ", nothing to push") "Gray"
  } elseif ($b64) {
    $out = git -C $RepoDir @netBudget -c credential.helper= -c http.extraheader="AUTHORIZATION: basic $b64" push origin $Branch 2>&1
    $code = $LASTEXITCODE
  } else {
    Say "==> push (Git Credential Manager, a login window may appear)" "Cyan"
    $out = git -C $RepoDir @netBudget push origin $Branch 2>&1
    $code = $LASTEXITCODE
  }
  $out | Where-Object { $_ -notmatch 'basic|ghp_|github_pat_' } | ForEach-Object { Say ("    " + $_) "DarkGray" }

  if ($code -ne 0) {
    if (($out -join " ") -match 'Everything up-to-date|up-to-date') {
      Say "==> nothing to push" "DarkGray"
    } elseif (($out -join " ") -match 'rejected|fetch first|non-fast-forward') {
      # Local git history can lag the remote when commits were made through the GitHub API
      # (the repo's own push helper does that). Replaying our work on top of the remote is lossless:
      # `reset --soft` moves HEAD only, the working tree keeps every local edit.
      Say "==> remote moved ahead; replaying local commit on top of origin/$Branch" "Yellow"
      git -C $RepoDir fetch origin $Branch 2>&1 | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "git fetch failed (exit $LASTEXITCODE)" }
      git -C $RepoDir reset --soft "origin/$Branch" 2>&1 | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "git reset --soft origin/$Branch failed (exit $LASTEXITCODE)" }
      git -C $RepoDir add -A
      $msg2 = if ($Message) { $Message } else { "update " + (Get-Date -Format "yyyy-MM-dd HH:mm") }
      git -C $RepoDir -c user.name="product-iteration-loop" -c user.email="dev@local" commit -qm $msg2
      if ($LASTEXITCODE -ne 0) { throw "recommit after replay failed (exit $LASTEXITCODE)" }
      Say ("    replayed: " + (git -C $RepoDir log --oneline -1)) "Green"
      $out = git -C $RepoDir @netBudget -c credential.helper= -c http.extraheader="AUTHORIZATION: basic $b64" push origin $Branch 2>&1
      if (-not $b64) { $out = git -C $RepoDir @netBudget push origin $Branch 2>&1 }
      if ($LASTEXITCODE -ne 0) { throw "git push failed after replay (exit $LASTEXITCODE)" }
      $remote = git -C $RepoDir rev-parse --short "origin/$Branch" 2>$null
      Say "==> pushed after replay, origin/$Branch at $remote" "Green"
    } else {
      # 1.31.42 saw a "failed" push that had actually landed (exit 128, remote already at our sha).
      # Whatever the exit code says, the local commit is safe and the remote may already have it,
      # so tell the next reader to verify with fetch first instead of guessing or re-committing.
      throw ("git push failed (exit " + $code + "). The commit is safe locally; the remote MAY already have it. Verify with: git -C $RepoDir fetch origin " + $Branch + "; git -C $RepoDir rev-parse HEAD origin/" + $Branch)
    }
  } else {
    $remote = git -C $RepoDir rev-parse --short "origin/$Branch" 2>$null
    Say "==> pushed, origin/$Branch at $remote" "Green"
  }
}

# ---- 2a) prove the push actually landed ----------------------------------
# 1.31.32 lost a push silently: github.com was unreachable, git exited non-zero,
# yet the script went on to "wait for CI" on a sha that was never uploaded, burned
# the full timeout and then aborted with a misleading message ("CI still running").
# Comparing our HEAD against the remote ref is the only thing that proves it landed.
if (-not $NoPush) {
  $headNow = "$(git -C $RepoDir rev-parse HEAD 2>$null)".Trim()
  git -C $RepoDir fetch origin $Branch 2>&1 | Out-Null
  $fetchCode = $LASTEXITCODE
  $remoteNow = "$(git -C $RepoDir rev-parse "origin/$Branch" 2>$null)".Trim()
  # Two different failures, two different messages. 1.31.35 showed how bad it gets when
  # they share one sentence: the fetch itself failed, so origin/<branch> was a stale ref
  # that happened to equal HEAD -- the output read "HEAD eeca478 vs origin/main eeca478"
  # and then claimed "push did not land", which is self-contradictory and useless.
  if ($fetchCode -ne 0) {
    Say ("!! cannot reach the remote: git fetch exit " + $fetchCode + " (HEAD " + $headNow.Substring(0,7) + ")") "Red"
    throw "network unreachable -- cannot confirm the push landed. Nothing was installed; fix the connection and re-run."
  }
  if ($remoteNow -ne $headNow) {
    Say ("!! push did not land: HEAD " + $headNow.Substring(0,7) + " vs origin/$Branch " + $remoteNow.Substring(0,[Math]::Min(7,$remoteNow.Length))) "Red"
    throw "push did not reach the remote (auth or rejected). Nothing was installed; check the push output above."
  }
  Say ("    push landed: origin/$Branch = " + $remoteNow.Substring(0,7)) "Green"
}

# ---- 2b) wait for CI (default on) ----------------------------------------
# Without this, update.ps1 pushed and immediately installed whatever it just pushed:
# a red CI (a broken gate, a missing file) lands on the local machine as the "current" skill
# before anyone sees the badge. Now we poll the run for our own sha and stop on failure.
if ($NoPush -or $NoWaitCi) {
  Say "==> CI wait skipped" "DarkGray"
} else {
  $headSha = (git -C $RepoDir rev-parse HEAD 2>$null | Select-Object -First 1)
  $headSha = "$headSha".Trim()
  if ($headSha -notmatch '^[0-9a-f]{40}$') { throw "cannot resolve local HEAD sha" }
  Say ("==> waiting for CI on " + $headSha.Substring(0, 7) + " (timeout " + $CiTimeoutSec + "s)") "Cyan"
  $hdr = @{ 'User-Agent' = 'pil-update'; Accept = 'application/vnd.github+json' }
  $deadline = (Get-Date).AddSeconds($CiTimeoutSec)
  $verdict = "timeout"
  $lastNote = ""
  # Network budget: unauthenticated api.github.com allows 60 requests/hour. A stuck poll loop
  # can eat that quietly and then every later call (this script, the agent, CI queries) fails
  # 403 with no clue why. Count polls and stop early when the allowance gets thin.
  $polls = 0
  $maxPolls = 24
  $pollStart = Get-Date
  while ((Get-Date) -lt $deadline) {
    if ($polls -ge $maxPolls) {
      $lastNote = "poll budget spent ($polls requests)"
      break
    }
    $polls++
    try {
      $runs = Invoke-RestMethod -Uri ("https://api.github.com/repos/$User/$Repo/actions/runs?head_sha=" + $headSha + "&per_page=1") -Headers $hdr -TimeoutSec 20
      $run = $runs.workflow_runs | Select-Object -First 1
    } catch { $run = $null }
    if (-not $run) {
      # Right after a push the run object does not exist yet; giving up here made the guard a no-op
      # exactly when it mattered (first real push was "unknown -> continue -> install").
      $lastNote = "run not created yet"
      Start-Sleep -Seconds 10
      continue
    }
    if ($run.status -eq "completed") {
      $verdict = if ($run.conclusion -eq "success") { "success" } else { "failure" }
      $lastNote = "$($run.conclusion) ($($run.html_url))"
      break
    }
    $lastNote = "still $($run.status)"
    Start-Sleep -Seconds 15
  }
  $pollSec = [int]((Get-Date) - $pollStart).TotalSeconds
  Say ("    CI poll: " + $polls + " requests, " + $pollSec + "s spent") "DarkGray"
  if ($verdict -eq "success") {
    Say ("    CI green: " + $lastNote) "Green"
  } elseif ($verdict -eq "failure") {
    throw ("CI failed: " + $lastNote + " -- install aborted (local skill left untouched). Fix, push again, or re-run with -NoWaitCi to install anyway.")
  } elseif ($verdict -eq "timeout") {
    Say ("    CI did not finish within " + $CiTimeoutSec + "s (" + $lastNote + ")") "Yellow"
    if (-not $AllowCITimeout) { throw "CI still running; install aborted. Check the badge, or re-run with -AllowCITimeout / -NoWaitCi." }
    Say "    -AllowCITimeout given, continuing" "Yellow"
  } else {
    Say "    cannot read CI status (no network / rate limited) -- continuing without that guard" "Yellow"
  }
}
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
