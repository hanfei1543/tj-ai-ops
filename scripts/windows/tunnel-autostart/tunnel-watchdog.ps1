# tunnel-watchdog.ps1 - safety net for tunnel-supervisor.ps1.
# Runs every 3 minutes from Task Scheduler (TJ-Tunnel-Watchdog). If the supervisor
# process is gone (crash, killed session, etc.) it relaunches it windowless via
# wscript + tj-tunnel-hidden.vbs. Does NOT touch the bridge or ssh directly:
# that is the supervisor's job, this only guarantees the supervisor exists.
# Pure ASCII (PowerShell 5.1).

$ErrorActionPreference = 'SilentlyContinue'

$root    = 'C:\TJ_STAGE29\worker'
$logDir  = Join-Path $root 'logs'
$lockFile= Join-Path $logDir 'tunnel-supervisor.lock'
$logFile = Join-Path $logDir 'tunnel-watchdog.log'
$vbs     = Join-Path $root 'tj-tunnel-hidden.vbs'
$wscript = 'C:\Windows\System32\wscript.exe'
$selfName= 'tunnel-supervisor.ps1'

function Write-Log([string]$msg) {
    try {
        if ((Test-Path -LiteralPath $logFile) -and ((Get-Item -LiteralPath $logFile).Length -gt 1MB)) {
            Move-Item -LiteralPath $logFile -Destination ($logFile + '.1') -Force
        }
        Add-Content -LiteralPath $logFile -Value ((Get-Date -Format o) + ' ' + $msg)
    } catch { }
}

$alive = $false
if (Test-Path -LiteralPath $lockFile) {
    try {
        $j = Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json
        $supPid = [int]$j.pid
        if ($supPid -gt 0) {
            $p = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $supPid) -ErrorAction SilentlyContinue
            if ($p -and $p.CommandLine -and ($p.CommandLine -like ('*' + $selfName + '*'))) { $alive = $true }
        }
    } catch { }
}

if ($alive) { exit 0 }

if (-not (Test-Path -LiteralPath $vbs)) {
    Write-Log ('supervisor not running, but launcher missing: ' + $vbs)
    exit 0
}

Write-Log 'supervisor not running -> relaunching hidden'
Start-Process -FilePath $wscript -ArgumentList ('"' + $vbs + '"') -WindowStyle Hidden | Out-Null
