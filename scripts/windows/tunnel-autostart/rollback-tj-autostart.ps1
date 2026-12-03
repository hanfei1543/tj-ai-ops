# rollback-tj-autostart.ps1 - undo install-tj-autostart.ps1.
# Deletes both scheduled tasks and stops the supervisor process only.
# The bridge (node, port 9000) and the current ssh tunnel are left running, so
# remote access is NOT interrupted; the old C:\irs\start.bat still works.
# Pure ASCII (PowerShell 5.1), run elevated.

$ErrorActionPreference = 'Continue'

$root    = 'C:\TJ_STAGE29\worker'
$lockFile= Join-Path $root 'logs\tunnel-supervisor.lock'
$selfName= 'tunnel-supervisor.ps1'

Write-Host '=== rollback: remove TJ bridge + tunnel autostart ==='

foreach ($tn in @('TJ-Tunnel-Supervisor', 'TJ-Tunnel-Watchdog')) {
    $o = schtasks /Delete /TN $tn /F 2>&1
    Write-Host ('  delete ' + $tn + ' -> ' + (($o -join ' ').Trim()))
}

$killed = @()
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and ($_.CommandLine -like ('*' + $selfName + '*')) } |
    ForEach-Object {
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
        $killed += $_.ProcessId
    }
Write-Host ('  stopped supervisor pids: ' + ($killed -join ','))

if (Test-Path -LiteralPath $lockFile) { Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue }

$listen = @(Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 9000 -State Listen -ErrorAction SilentlyContinue)
$tun = @(Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*irs_tunnel*' -and $_.CommandLine -like '*127.0.0.1:9000:127.0.0.1:9000*' })
Write-Host ('  bridge listener : ' + $(if ($listen.Count -gt 0) { 'up' } else { 'down' }))
Write-Host ('  ssh tunnel      : ' + $(if ($tun.Count -gt 0) { 'up' } else { 'down' }))
Write-Host 'Rollback done. Manual start still available: C:\irs\start.bat'
