# tj-worker-ctl.ps1 - Stage30 GR Worker controlled maintenance script.
# Executed ONLY by bridge v3.5 via fixed SHA256 + subcommand whitelist (never arbitrary shell).
# Pure ASCII on purpose (PowerShell 5.1 mis-parses non-ASCII UTF-8 without BOM).
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File tj-worker-ctl.ps1 -Action <action> [-Extra <arg>]
# Actions: verify | deploy | start | stop | restart | status | logs | autostart | watchdog | rollback
param(
  [Parameter(Mandatory=$true)][string]$Action,
  [string]$Extra = ''
)
$ErrorActionPreference = 'Stop'

# ---- fixed paths (project directory whitelist, no user input reaches these) ----
$workerRoot = 'C:\TJ_STAGE29\worker'
$workerDir  = Join-Path $workerRoot 'scripts\windows\gr-worker'
$workerJs   = Join-Path $workerDir 'worker.mjs'
$node       = 'C:\Program Files\nodejs\node.exe'
$logDir     = Join-Path $workerRoot 'logs'
$logOut     = Join-Path $logDir 'worker.out.log'
$logErr     = Join-Path $logDir 'worker.err.log'
$manifest   = Join-Path $workerRoot 'manifest.json'
$backupDir  = Join-Path $workerRoot 'backup'
$queueRoot  = 'C:\Users\Administrator\Desktop\operation\GR_Queue'
$lockFile   = 'C:\Users\Administrator\Desktop\operation\.tj-worker.lock'
$irsDir     = 'C:\irs'

function Get-WorkerProcess {
  return Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*worker.mjs*' }
}
function Test-WorkerRunning {
  return ($null -ne (Get-WorkerProcess))
}
function Get-Sha256([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try { return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLower() }
  catch { return $null }
}
function Read-Json([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try { return Get-Content -LiteralPath $path -Raw | ConvertFrom-Json } catch { return $null }
}
function Ts { return (Get-Date -Format 'yyyyMMddTHHmmss') }

# ---- verify (read-only): node / .env / file sha256 vs manifest / queue dirs ----
function Do-Verify {
  $r = @{ action='verify'; ts=(Ts) }
  $r.node_version = $null
  try { $r.node_version = (& $node --version 2>$null) } catch { $r.node_version = $null }
  $r.env_exists = Test-Path -LiteralPath (Join-Path $workerDir '.env')
  $m = Read-Json $manifest
  if ($null -eq $m) {
    $r.manifest_ok = $false
    $r.manifest_error = 'manifest.json missing or invalid'
  } else {
    $files = @($m.files)
    if ($files.Count -eq 0) { $files = @($m.files) }
    $bad = @()
    $good = 0
    foreach ($f in $files) {
      $rel = $f.path
      $full = Join-Path $workerRoot $rel
      $expect = $f.sha256
      $actual = Get-Sha256 $full
      if ($null -eq $actual -or $actual -ne $expect) {
        $bad += @{ path=$rel; expect=$expect; actual=$actual }
      } else { $good++ }
    }
    $r.manifest_ok = ($bad.Count -eq 0)
    $r.manifest_good = $good
    $r.manifest_bad = $bad
    $r.worker_version = $m.version
  }
  $r.queue_root_exists = Test-Path -LiteralPath $queueRoot
  $r.queue_subdirs = @{}
  foreach ($s in 'Pending','Processing','Done','Failed','NeedsReview') {
    $r.queue_subdirs[$s] = Test-Path -LiteralPath (Join-Path $queueRoot $s)
  }
  $r.running = Test-WorkerRunning
  return $r
}

# ---- deploy: verify manifest + backup current version ----
function Do-Deploy {
  $v = Do-Verify
  if (-not $v.manifest_ok) {
    $v.action = 'deploy'
    $v.backup = $null
    $v.deploy_ok = $false
    $v.error = 'manifest verify failed; deploy aborted'
    return $v
  }
  $ts = Ts
  $dest = Join-Path $backupDir $ts
  New-Item -ItemType Directory -Path $dest -Force | Out-Null
  Copy-Item (Join-Path $workerRoot 'scripts') $dest -Recurse -Force -ErrorAction SilentlyContinue
  Copy-Item (Join-Path $workerRoot 'web') $dest -Recurse -Force -ErrorAction SilentlyContinue
  $v.action = 'deploy'
  $v.backup = $dest
  $v.deploy_ok = $true
  return $v
}

# ---- start: launch worker --loop (hidden, log redirect) if not running ----
function Do-Start {
  $r = @{ action='start'; ts=(Ts) }
  if (Test-WorkerRunning) {
    $r.started = $false
    $r.already_running = $true
    return $r
  }
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
  $p = Start-Process -FilePath $node `
    -ArgumentList "`"$workerJs`" --loop" `
    -WorkingDirectory $workerDir `
    -WindowStyle Hidden `
    -RedirectStandardOutput $logOut `
    -RedirectStandardError $logErr `
    -PassThru
  Start-Sleep -Seconds 2
  $r.started = $true
  $r.pid = $p.Id
  $r.running = Test-WorkerRunning
  return $r
}

# ---- stop: kill worker process(es), clear stale lock ----
function Do-Stop {
  $r = @{ action='stop'; ts=(Ts); killed=@() }
  $procs = Get-WorkerProcess
  foreach ($p in $procs) {
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    $r.killed += $p.ProcessId
  }
  Start-Sleep -Seconds 1
  # lock is fail-closed but a controlled stop means no in-flight instance; clear it so restart works.
  if (Test-Path -LiteralPath $lockFile) {
    Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
    $r.lock_cleared = $true
  } else {
    $r.lock_cleared = $false
  }
  $r.running = Test-WorkerRunning
  return $r
}

# ---- restart: stop then start ----
function Do-Restart {
  $s = Do-Stop
  Start-Sleep -Seconds 2
  $t = Do-Start
  return @{ action='restart'; ts=(Ts); stop=$s; start=$t; running=(Test-WorkerRunning) }
}

# ---- status: running + pid + heartbeat + recent log ----
function Do-Status {
  $r = @{ action='status'; ts=(Ts) }
  $procs = Get-WorkerProcess
  $r.running = ($null -ne $procs)
  $r.pids = @($procs | ForEach-Object { $_.ProcessId })
  $r.env_exists = Test-Path -LiteralPath (Join-Path $workerDir '.env')
  $hb = Join-Path $queueRoot 'IPC\heartbeat.json'
  if (Test-Path -LiteralPath $hb) {
    $hbj = Read-Json $hb
    $r.heartbeat = $hbj
  } else { $r.heartbeat = $null }
  $r.queue_root_exists = Test-Path -LiteralPath $queueRoot
  if (Test-Path -LiteralPath $logOut) {
    $tail = Get-Content -LiteralPath $logOut -Tail 20 -ErrorAction SilentlyContinue
    $r.log_tail = ($tail -join "`n")
  } else { $r.log_tail = '' }
  $r.manifest = $null
  $m = Read-Json $manifest
  if ($null -ne $m) { $r.manifest = @{ version=$m.version; files=@($m.files).Count } }
  return $r
}

# ---- logs: tail of worker stdout ----
function Do-Logs {
  $n = 50
  if ($Extra -match '^[0-9]+$') { $n = [int]$Extra }
  $r = @{ action='logs'; ts=(Ts); lines=$n }
  if (Test-Path -LiteralPath $logOut) {
    $r.out = (Get-Content -LiteralPath $logOut -Tail $n -ErrorAction SilentlyContinue) -join "`n"
  } else { $r.out = '' }
  if (Test-Path -LiteralPath $logErr) {
    $r.err = (Get-Content -LiteralPath $logErr -Tail $n -ErrorAction SilentlyContinue) -join "`n"
  } else { $r.err = '' }
  return $r
}

# ---- autostart: copy self-heal scripts to C:\irs + register ONLOGON task ----
function Do-Autostart {
  $r = @{ action='autostart'; ts=(Ts) }
  $srcSw = Join-Path $workerRoot 'start-worker.ps1'
  $srcVbs = Join-Path $workerRoot 'start-worker-hidden.vbs'
  if ((Test-Path -LiteralPath $srcSw) -and (Test-Path -LiteralPath $srcVbs)) {
    Copy-Item $srcSw (Join-Path $irsDir 'start-worker.ps1') -Force
    Copy-Item $srcVbs (Join-Path $irsDir 'start-worker-hidden.vbs') -Force
    $r.copied = $true
  } else {
    $r.copied = $false
    $r.error = 'start-worker.ps1 or start-worker-hidden.vbs missing in worker root'
    return $r
  }
  $sch = schtasks /Create /TN 'TJ-Worker-Autostart' /TR 'wscript.exe C:\irs\start-worker-hidden.vbs' /SC ONLOGON /F 2>&1
  $r.schtasks = ($sch -join "`n")
  $q = schtasks /Query /TN 'TJ-Worker-Autostart' 2>&1
  $r.task_query = ($q -join "`n")
  return $r
}

# ---- watchdog: register scheduled task to run watchdog-worker.ps1 every 2 minutes ----
function Do-Watchdog {
  $r = @{ action='watchdog'; ts=(Ts) }
  $wd = Join-Path $workerRoot 'watchdog-worker.ps1'
  if (-not (Test-Path -LiteralPath $wd)) {
    $r.ok = $false
    $r.error = 'watchdog-worker.ps1 missing in worker root'
    return $r
  }
  $sch = schtasks /Create /TN 'TJ-Worker-Watchdog' /TR 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\TJ_STAGE29\worker\watchdog-worker.ps1' /SC MINUTE /MO 2 /F 2>&1
  $r.schtasks = ($sch -join "`n")
  $q = schtasks /Query /TN 'TJ-Worker-Watchdog' 2>&1
  $r.task_query = ($q -join "`n")
  $r.ok = ($null -ne ($q | Select-String -Pattern 'TJ-Worker-Watchdog' -Quiet))
  return $r
}

# ---- rollback: restore latest backup over current worker files ----
function Do-Rollback {
  $r = @{ action='rollback'; ts=(Ts) }
  if (-not (Test-Path -LiteralPath $backupDir)) {
    $r.ok = $false; $r.error = 'no backup dir'; return $r
  }
  $dirs = Get-ChildItem -LiteralPath $backupDir -Directory | Sort-Object Name -Descending
  if ($dirs.Count -eq 0) { $r.ok = $false; $r.error = 'no backup snapshot'; return $r }
  $latest = $dirs[0].FullName
  $r.restored_from = $latest
  Copy-Item (Join-Path $latest 'scripts') $workerRoot -Recurse -Force
  Copy-Item (Join-Path $latest 'web') $workerRoot -Recurse -Force
  $r.ok = $true
  return $r
}

# ---- cleanup: delete orphan task files in terminal dirs (NeedsReview/Failed) only ----
# 只清终态目录里的 task-*.json 孤儿（Supabase 侧任务已删的残留）；不碰 Pending/Processing/Done。
function Do-Cleanup {
  $r = @{ action='cleanup'; ts=(Ts); deleted=@(); skipped=@() }
  foreach ($sub in 'NeedsReview','Failed') {
    $dir = Join-Path $queueRoot $sub
    if (-not (Test-Path -LiteralPath $dir)) { continue }
    $files = Get-ChildItem -LiteralPath $dir -File -Filter 'task-*.json' -ErrorAction SilentlyContinue
    foreach ($f in $files) {
      Remove-Item -LiteralPath $f.FullName -Force -ErrorAction SilentlyContinue
      if (-not (Test-Path -LiteralPath $f.FullName)) {
        $r.deleted += ($sub + '\' + $f.Name)
      } else {
        $r.skipped += ($sub + '\' + $f.Name)
      }
    }
  }
  $r.ok = $true
  return $r
}

# ---- cleanup-desk: delete fixed-list diagnostic/temp files under operation root ----
# Fixed path list only (no user input reaches paths). Never touches GR_Queue/PO_Queue/PO_Worker_Queue
# live data, TJ-AI-Ops.bat, PAD url, ledger.jsonl (live). Keeps the latest ledger backup.
function Do-CleanupDesk {
  $r = @{ action='cleanup_desk'; ts=(Ts); deleted=@(); skipped=@(); kept=@() }
  $opRoot = 'C:\Users\Administrator\Desktop\operation'

  # 1. root-level diagnostic files (data already in Supabase)
  $files = @('gridvStockListing.xlsx','gridvStockListing.html','gridvVendorListing.xlsx','PAD_PO_Read_Test.xlsx')
  foreach ($f in $files) {
    $p = Join-Path $opRoot $f
    if (Test-Path -LiteralPath $p) {
      Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
      if (-not (Test-Path -LiteralPath $p)) { $r.deleted += $f } else { $r.skipped += $f }
    }
  }

  # 2. temp/ diagnostic txt + TEST dirs
  $tempDir = Join-Path $opRoot 'temp'
  $tempFiles = @('5 elements.txt','IRS_ADD_ITEM.txt','IRS_EDIT_ITEM.txt','IRS_EDIT_UOM.txt','IRS_OPEN_PO.txt','IRS_PO_REFERENCE- half way.txt','Main.txt','test.txt')
  foreach ($f in $tempFiles) {
    $p = Join-Path $tempDir $f
    if (Test-Path -LiteralPath $p) {
      Remove-Item -LiteralPath $p -Force -ErrorAction SilentlyContinue
      if (-not (Test-Path -LiteralPath $p)) { $r.deleted += ('temp\' + $f) } else { $r.skipped += ('temp\' + $f) }
    }
  }
  $tempDirs = @('TJ_GRN_READONLY_TEST','TJ_IRS_ISOLATED_PO900003_TEST','TJ_QUEUE_READONLY_AUDIT_TEST','TJ_WEBSITE_CONTRACT_TEST')
  foreach ($d in $tempDirs) {
    $p = Join-Path $tempDir $d
    if (Test-Path -LiteralPath $p) {
      Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue
      if (-not (Test-Path -LiteralPath $p)) { $r.deleted += ('temp\' + $d + '\') } else { $r.skipped += ('temp\' + $d + '\') }
    }
  }

  # 3. ledger backups: keep latest, delete older (ledger.jsonl live file is untouched)
  $poq = Join-Path $opRoot 'PO_Worker_Queue'
  foreach ($pattern in 'ledger.jsonl.bak-*','ledger.jsonl.head.bak-*') {
    $baks = @(Get-ChildItem -LiteralPath $poq -File -Filter $pattern -ErrorAction SilentlyContinue | Sort-Object Name)
    if ($baks.Count -gt 1) {
      $keep = $baks[-1]
      $r.kept += ($pattern + ' -> ' + $keep.Name)
      foreach ($b in $baks[0..($baks.Count-2)]) {
        Remove-Item -LiteralPath $b.FullName -Force -ErrorAction SilentlyContinue
        if (-not (Test-Path -LiteralPath $b.FullName)) { $r.deleted += $b.Name } else { $r.skipped += $b.Name }
      }
    } elseif ($baks.Count -eq 1) {
      $r.kept += ($pattern + ' -> ' + $baks[0].Name)
    }
  }
  $r.ok = $true
  return $r
}

# ---- dispatch ----
$out = $null
switch ($Action.ToLower()) {
  'verify'   { $out = Do-Verify }
  'deploy'   { $out = Do-Deploy }
  'start'    { $out = Do-Start }
  'stop'     { $out = Do-Stop }
  'restart'  { $out = Do-Restart }
  'status'   { $out = Do-Status }
  'logs'     { $out = Do-Logs }
  'autostart'{ $out = Do-Autostart }
  'watchdog' { $out = Do-Watchdog }
  'rollback' { $out = Do-Rollback }
  'cleanup'  { $out = Do-Cleanup }
  'cleanup-desk' { $out = Do-CleanupDesk }
  default    { $out = @{ action=$Action; ok=$false; error="unknown action (verify|deploy|start|stop|restart|status|logs|autostart|watchdog|rollback|cleanup|cleanup-desk)" } }
}
$out | ConvertTo-Json -Depth 6
