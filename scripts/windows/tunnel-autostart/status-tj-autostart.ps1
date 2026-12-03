# status-tj-autostart.ps1 - read-only health report for the bridge + tunnel autostart.
# Prints one JSON object. Changes nothing; safe to run at any time.
# Pure ASCII (PowerShell 5.1).

$ErrorActionPreference = 'SilentlyContinue'

$root     = 'C:\TJ_STAGE29\worker'
$logDir   = Join-Path $root 'logs'
$lockFile = Join-Path $logDir 'tunnel-supervisor.lock'

function Test-LocalPort([int]$p) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $p, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(1500)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch { return $false } finally { try { $client.Close() } catch { } }
}

$r = @{ ts = (Get-Date -Format o) }

$r.tasks = @{}
foreach ($tn in @('TJ-Tunnel-Supervisor', 'TJ-Tunnel-Watchdog', 'TJ-Worker-Autostart', 'TJ-Worker-Watchdog', 'TJ-Tunnel-Autostart')) {
    $q = schtasks /Query /TN $tn /FO LIST 2>&1
    $text = ($q -join "`n")
    $r.tasks[$tn] = @{
        exists = -not ($text -match 'cannot find|ERROR')
        status = $(if ($text -match 'Status:\s+(\S+)') { $Matches[1] } else { $null })
        state  = $(if ($text -match 'Scheduled Task State:\s+(\S+)') { $Matches[1] } else { $null })
    }
}

$supPid = 0
if (Test-Path -LiteralPath $lockFile) {
    try { $supPid = [int](Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json).pid } catch { $supPid = 0 }
}
$r.supervisor_pid = $supPid
$r.supervisor_alive = $false
if ($supPid -gt 0) {
    $p = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $supPid)
    $r.supervisor_alive = [bool]($p -and $p.CommandLine -and ($p.CommandLine -like '*tunnel-supervisor.ps1*'))
}
$r.bridge_port_9000 = Test-LocalPort 9000
$tun = @(Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" |
    Where-Object { $_.CommandLine -like '*irs_tunnel*' -and $_.CommandLine -like '*127.0.0.1:9000:127.0.0.1:9000*' })
$r.tunnel_pids = @($tun | ForEach-Object { $_.ProcessId })

$wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
$r.autologon = (Get-ItemProperty -Path $wl -Name AutoAdminLogon).AutoAdminLogon

$supLog = Join-Path $logDir 'tunnel-supervisor.log'
$r.supervisor_log_tail = ''
if (Test-Path -LiteralPath $supLog) {
    $r.supervisor_log_tail = (Get-Content -LiteralPath $supLog -Tail 8) -join "`n"
}

$r | ConvertTo-Json -Depth 5
