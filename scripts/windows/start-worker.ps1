# start-worker.ps1 - Stage30 worker self-heal loop (run ONLOGON via start-worker-hidden.vbs).
# Does NOT blindly restart on halt/lock: those are fail-closed flags needing human review.
# Pure ASCII (PowerShell 5.1).
$ErrorActionPreference = 'SilentlyContinue'
$node      = 'C:\Program Files\nodejs\node.exe'
$worker    = 'C:\TJ_STAGE29\worker\scripts\windows\gr-worker\worker.mjs'
$workDir   = 'C:\TJ_STAGE29\worker\scripts\windows\gr-worker'
$logOut    = 'C:\TJ_STAGE29\worker\logs\worker.out.log'
$logErr    = 'C:\TJ_STAGE29\worker\logs\worker.err.log'
$loopLog   = 'C:\irs\worker-autostart.log'
$lockFile  = 'C:\Users\Administrator\Desktop\operation\.tj-worker.lock'
$haltFile  = 'C:\Users\Administrator\Desktop\operation\.tj-worker.lock.halt.json'

function Write-Log([string]$m) {
    try { Add-Content -Path $loopLog -Value ("{0} {1}" -f (Get-Date -Format o), $m) -ErrorAction SilentlyContinue } catch {}
}
function Test-WorkerRunning {
    $t = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -like '*worker.mjs*' }
    return ($null -ne $t)
}

Write-Log 'START worker self-heal loop'

while ($true) {
    if (Test-Path $haltFile) {
        Write-Log 'skip: halt file present (human review required)'
    }
    elseif (Test-Path $lockFile) {
        Write-Log 'skip: lock file present (possible in-flight instance)'
    }
    elseif (-not (Test-WorkerRunning)) {
        Write-Log 'worker not running -> starting'
        try {
            Start-Process -FilePath $node `
                -ArgumentList "`"$worker`" --loop" `
                -WorkingDirectory $workDir `
                -WindowStyle Hidden `
                -RedirectStandardOutput $logOut `
                -RedirectStandardError $logErr
            Write-Log 'worker started'
        } catch { Write-Log ('start fail: ' + $_.Exception.Message) }
    }
    Start-Sleep -Seconds 60
}
