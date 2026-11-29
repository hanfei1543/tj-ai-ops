# test-loop-lock.ps1 - prove the --loop single-instance guard on the real machine.
# Starts a SECOND worker --loop directly (bypassing tj-worker-ctl) and captures its output.
$out = 'C:\Users\Administrator\Downloads\TJ-Hermes-Exchange\Outbox\loop-lock-test.json'
$node = 'C:\Program Files\nodejs\node.exe'
$wd   = 'C:\TJ_STAGE29\worker\scripts\windows\gr-worker'
$res  = @{}
try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $node
    $psi.Arguments = '"C:\TJ_STAGE29\worker\scripts\windows\gr-worker\worker.mjs" --loop'
    $psi.WorkingDirectory = $wd
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $p = [System.Diagnostics.Process]::Start($psi)
    Start-Sleep -Seconds 6
    if (-not $p.HasExited) {
        $res.exited = $false
        try { $p.Kill() } catch {}
    } else {
        $res.exited = $true
        $res.exit_code = $p.ExitCode
    }
    $res.stdout = $p.StandardOutput.ReadToEnd()
    $res.stderr = $p.StandardError.ReadToEnd()
} catch {
    $res.error = $_.Exception.Message
}
($res | ConvertTo-Json -Depth 6) | Set-Content -LiteralPath $out -Encoding UTF8
