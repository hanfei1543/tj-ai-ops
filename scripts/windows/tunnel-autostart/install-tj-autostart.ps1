# install-tj-autostart.ps1 - one-shot, idempotent installer for the IRS bridge + reverse
# SSH tunnel autostart. Creates two scheduled tasks and starts the supervisor now,
# without restarting the bridge or the tunnel that is currently in use.
#
# Tasks created:
#   TJ-Tunnel-Supervisor  ONLOGON          -> wscript tj-tunnel-hidden.vbs (no window)
#   TJ-Tunnel-Watchdog    every 3 minutes  -> powershell tunnel-watchdog.ps1
#
# Nothing under C:\irs is modified. Pure ASCII (PowerShell 5.1).
# Run elevated: INSTALL.bat self-elevates.

$ErrorActionPreference = 'Continue'

$root     = 'C:\TJ_STAGE29\worker'
$logDir   = Join-Path $root 'logs'
$sup      = Join-Path $root 'tunnel-supervisor.ps1'
$vbs      = Join-Path $root 'tj-tunnel-hidden.vbs'
$watchdog = Join-Path $root 'tunnel-watchdog.ps1'
$vbsWd    = Join-Path $root 'tj-tunnel-watchdog-hidden.vbs'
$lockFile = Join-Path $logDir 'tunnel-supervisor.lock'
$receipt  = Join-Path $logDir ('autostart-install-receipt-' + (Get-Date -Format 'yyyyMMddTHHmmss') + '.json')
$ps51     = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'

$result = @{
    ts      = (Get-Date -Format o)
    steps   = @()
    ok      = $false
    port9000= $false
    tunnel  = $false
    supPid  = 0
}

function Step([string]$name, [bool]$ok, [string]$detail) {
    $script:result.steps += @{ name = $name; ok = $ok; detail = $detail }
    $flag = 'FAIL'
    if ($ok) { $flag = 'OK  ' }
    Write-Host ('[' + $flag + '] ' + $name + ' ' + $detail)
}

function Test-LocalPort([int]$p) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $p, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(1500)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch { return $false } finally { try { $client.Close() } catch { } }
}

function Get-TunnelProc {
    return @(Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            $_.CommandLine -and
            ($_.CommandLine -like '*irs_tunnel*') -and
            ($_.CommandLine -like '*127.0.0.1:9000:127.0.0.1:9000*') -and
            ($_.CommandLine -like '*hermes@160.187.210.17*')
        })
}

Write-Host '=== TJ bridge + tunnel autostart installer ==='

# ---- 0. elevation / preflight -------------------------------------------------
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Step 'elevated' $isAdmin ('administrator=' + $isAdmin)
if (-not $isAdmin) {
    Write-Host 'Run INSTALL.bat (it self-elevates) or right-click > Run as administrator.'
    exit 1
}

New-Item -ItemType Directory -Path $logDir -Force | Out-Null

$missing = @()
foreach ($f in @($sup, $vbs, $watchdog, $vbsWd)) { if (-not (Test-Path -LiteralPath $f)) { $missing += $f } }
foreach ($f in @('C:\Program Files\nodejs\node.exe', 'C:\irs\bridge.js', 'C:\Windows\System32\OpenSSH\ssh.exe', (Join-Path $env:USERPROFILE '.ssh\irs_tunnel'))) {
    if (-not (Test-Path -LiteralPath $f)) { $missing += $f }
}
if ($missing.Count -gt 0) {
    Step 'required files' $false ($missing -join ' ; ')
    $result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $receipt -Encoding UTF8
    exit 1
}
Step 'required files' $true 'present'

# ---- 1. scheduled tasks -------------------------------------------------------
# Task command lines: no quotes needed (C:\TJ_STAGE29\worker and system paths contain
# no spaces), which avoids PowerShell 5.1 native-argument quoting pitfalls.
$trSup = 'wscript.exe ' + $vbs
$out = schtasks /Create /TN 'TJ-Tunnel-Supervisor' /TR $trSup /SC ONLOGON /RL HIGHEST /F 2>&1
$q1 = schtasks /Query /TN 'TJ-Tunnel-Supervisor' 2>&1
Step 'task TJ-Tunnel-Supervisor' (($out -join ' ') -match 'SUCCESS') (($out -join ' ').Trim())
$q1 | ForEach-Object { Write-Host ('    ' + $_) }

$trWd = 'wscript.exe ' + $vbsWd
$out2 = schtasks /Create /TN 'TJ-Tunnel-Watchdog' /TR $trWd /SC MINUTE /MO 3 /RL HIGHEST /F 2>&1
$q2 = schtasks /Query /TN 'TJ-Tunnel-Watchdog' 2>&1
Step 'task TJ-Tunnel-Watchdog' (($out2 -join ' ') -match 'SUCCESS') (($out2 -join ' ').Trim())
$q2 | ForEach-Object { Write-Host ('    ' + $_) }

# ---- 2. start the supervisor now (hidden), keep existing tunnel ----------------
$oldTask = schtasks /Change /TN 'TJ-Tunnel-Autostart' /DISABLE 2>&1
Step 'disable old TJ-Tunnel-Autostart' $true (($oldTask -join ' ').Trim())
Start-Process -FilePath 'C:\Windows\System32\wscript.exe' -ArgumentList $vbs -WindowStyle Hidden | Out-Null
Start-Sleep -Seconds 12

$supPid = 0
if (Test-Path -LiteralPath $lockFile) {
    try { $supPid = [int](Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json).pid } catch { $supPid = 0 }
}
$result.supPid = $supPid
Step 'supervisor running' ($supPid -gt 0) ('pid=' + $supPid)

$result.port9000 = Test-LocalPort 9000
Step 'bridge 127.0.0.1:9000' $result.port9000 ''

$tun = @(Get-TunnelProc)
$result.tunnel = ($tun.Count -gt 0)
Step 'ssh reverse tunnel' $result.tunnel ('pids=' + (($tun | ForEach-Object { $_.ProcessId }) -join ','))

$result.ok = ($supPid -gt 0 -and $result.port9000 -and $result.tunnel)
$result | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $receipt -Encoding UTF8

Write-Host ''
if ($result.ok) {
    Write-Host 'RESULT: PASS - autostart installed, supervisor running, bridge + tunnel up.'
    Write-Host 'Receipt: ' $receipt
    Write-Host 'Optional: close the old black cmd window (taskbar). The supervisor will'
    Write-Host 're-open the tunnel hidden within ~20 s.'
    exit 0
} else {
    Write-Host 'RESULT: FAIL - see steps above and log:'
    Write-Host ('  ' + (Join-Path $logDir 'tunnel-supervisor.log'))
    Write-Host ('Receipt: ' + $receipt)
    exit 2
}
