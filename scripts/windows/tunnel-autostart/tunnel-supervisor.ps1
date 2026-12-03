# tunnel-supervisor.ps1 - keep the IRS bridge (node, 127.0.0.1:9000) and the reverse SSH
# tunnel to the VPS alive. Started windowless by tj-tunnel-hidden.vbs (wscript), so no
# console window is ever created. Pure ASCII on purpose (PowerShell 5.1 mis-parses
# UTF-8 without BOM).
#
# Design:
#   * one instance only (lock file + process command line check)
#   * every 20 s: bridge port listening?  -> start node hidden if not
#                 ssh -R process present? -> start ssh hidden if not
#   * the ssh session itself detects dead links (ServerAliveInterval=20 / CountMax=3)
#     and exits; the loop restarts it, which is the auto-reconnect.
#   * log file is rotated at 1 MB; state is only logged on change to keep it small.

$ErrorActionPreference = 'SilentlyContinue'

$node     = 'C:\Program Files\nodejs\node.exe'
$bridgeJs = 'C:\irs\bridge.js'
$sshExe   = 'C:\Windows\System32\OpenSSH\ssh.exe'
$keyFile  = Join-Path $env:USERPROFILE '.ssh\irs_tunnel'
$vps      = '160.187.210.17'
$vpsUser  = 'hermes'
$port     = 9000
$selfName = 'tunnel-supervisor.ps1'

$root    = 'C:\TJ_STAGE29\worker'
$logDir  = Join-Path $root 'logs'
$logFile = Join-Path $logDir 'tunnel-supervisor.log'
$lockFile= Join-Path $logDir 'tunnel-supervisor.lock'
$sshErr  = Join-Path $logDir 'tunnel-last.err.log'
$bOut    = Join-Path $logDir 'bridge.stdout.log'
$bErr    = Join-Path $logDir 'bridge.stderr.log'

function Write-Log([string]$msg) {
    try {
        if ((Test-Path -LiteralPath $logFile) -and ((Get-Item -LiteralPath $logFile).Length -gt 1MB)) {
            Move-Item -LiteralPath $logFile -Destination ($logFile + '.1') -Force
        }
        Add-Content -LiteralPath $logFile -Value ((Get-Date -Format o) + ' ' + $msg)
    } catch { }
}

function Test-LocalPort([int]$p) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $p, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne(1500)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch {
        return $false
    } finally {
        try { $client.Close() } catch { }
    }
}

function Get-TunnelProc {
    $pattern = '*-R 127.0.0.1:' + $port + ':127.0.0.1:' + $port + '*'
    return @(Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
        Where-Object {
            $_.CommandLine -and
            ($_.CommandLine -like ('*' + $keyFile + '*')) -and
            ($_.CommandLine -like $pattern) -and
            ($_.CommandLine -like ('*' + $vpsUser + '@' + $vps + '*'))
        })
}

function Test-SelfAlreadyRunning {
    if (-not (Test-Path -LiteralPath $lockFile)) { return $false }
    try {
        $j = Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json
        $otherPid = [int]$j.pid
        if ($otherPid -le 0 -or $otherPid -eq $PID) { return $false }
        $p = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $otherPid) -ErrorAction SilentlyContinue
        if ($null -eq $p) { return $false }
        return ($p.CommandLine -and $p.CommandLine -like ('*' + $selfName + '*'))
    } catch {
        return $false
    }
}

function Start-Bridge {
    Start-Process -FilePath $node `
        -ArgumentList ('"' + $bridgeJs + '"') `
        -WorkingDirectory 'C:\irs' `
        -WindowStyle Hidden `
        -RedirectStandardOutput $bOut `
        -RedirectStandardError $bErr | Out-Null
}

function Start-Tunnel {
    $argLine = @(
        '-N',
        '-i', ('"' + $keyFile + '"'),
        '-o', 'IdentitiesOnly=yes',
        '-o', 'BatchMode=yes',
        '-o', 'StrictHostKeyChecking=yes',
        '-o', 'ExitOnForwardFailure=yes',
        '-o', 'ServerAliveInterval=20',
        '-o', 'ServerAliveCountMax=3',
        '-o', 'TCPKeepAlive=yes',
        '-o', 'ConnectTimeout=10',
        '-o', 'LogLevel=ERROR',
        '-R', ('127.0.0.1:' + $port + ':127.0.0.1:' + $port),
        ($vpsUser + '@' + $vps)
    ) -join ' '
    $p = Start-Process -FilePath $sshExe -ArgumentList $argLine -WindowStyle Hidden `
        -RedirectStandardError $sshErr -PassThru
    Start-Sleep -Seconds 4
    try { $p.Refresh() } catch { }
    if ($p -and $p.HasExited) {
        $tail = ''
        if (Test-Path -LiteralPath $sshErr) {
            $tail = (Get-Content -LiteralPath $sshErr -Tail 3 -ErrorAction SilentlyContinue) -join ' | '
        }
        Write-Log ('ssh exited immediately code=' + $p.ExitCode + ' err=' + $tail)
        return $false
    }
    return $true
}

Write-Log ('SUPERVISOR start pid=' + $PID)

if (Test-SelfAlreadyRunning) {
    Write-Log 'another supervisor already running -> exit'
    exit 0
}
@{ pid = $PID; started = (Get-Date -Format o) } | ConvertTo-Json -Compress |
    Set-Content -LiteralPath $lockFile -Encoding ASCII

$lastState = ''
$bridgeFailLogged = $false

while ($true) {
    try {
        $bridgeUp = Test-LocalPort $port
        if (-not $bridgeUp) {
            if (-not $bridgeFailLogged) { Write-Log 'bridge port 9000 closed -> starting node'; $bridgeFailLogged = $true }
            if (-not (Test-Path -LiteralPath $bridgeJs)) {
                Write-Log ('missing ' + $bridgeJs + ' -> cannot start bridge')
            } else {
                Start-Bridge
            }
            Start-Sleep -Seconds 4
            $bridgeUp = Test-LocalPort $port
        } else {
            $bridgeFailLogged = $false
        }

        $tunnel = @(Get-TunnelProc)
        if ($tunnel.Count -eq 0) {
            Write-Log 'ssh reverse tunnel absent -> starting'
            Start-Tunnel | Out-Null
            Start-Sleep -Seconds 2
            $tunnel = @(Get-TunnelProc)
        }

        $state = 'bridge=' + $(if ($bridgeUp) { 'up' } else { 'down' }) + ' tunnel=' + $(if ($tunnel.Count -gt 0) { 'up' } else { 'down' })
        if ($state -ne $lastState) {
            Write-Log $state
            $lastState = $state
        }
    } catch {
        Write-Log ('loop error: ' + $_.Exception.Message)
        Start-Sleep -Seconds 10
    }

    Start-Sleep -Seconds 20
}
