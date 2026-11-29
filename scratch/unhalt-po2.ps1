# unhalt-po.ps1 - clear the fail-closed worker halt after human review of IRS.
# Only removes the halt file if it is the expected schema/reason; archives a copy to Outbox.
$halt = 'C:\Users\Administrator\Desktop\operation\.tj-worker.lock.halt.json'
$out  = 'C:\Users\Administrator\Downloads\TJ-Hermes-Exchange\Outbox\unhalt-result.txt'
$res  = @()
try {
    if (Test-Path -LiteralPath $halt) {
        $raw = Get-Content -LiteralPath $halt -Raw
        if (($raw -match 'tj\.worker\.halt\.v1') -and ($raw -match 'save_intent_interrupted')) {
            $arch = 'C:\Users\Administrator\Downloads\TJ-Hermes-Exchange\Outbox\halt-archive-' + (Get-Date -Format 'yyyyMMddTHHmmss') + '.json'
            Copy-Item -LiteralPath $halt -Destination $arch -Force
            Remove-Item -LiteralPath $halt -Force -ErrorAction Stop
            $res += 'HALT_CLEARED'
        } else {
            $res += 'HALT_CONTENT_UNEXPECTED_KEPT'
        }
    } else {
        $res += 'NO_HALT'
    }
    $res += ('EXISTS_AFTER=' + (Test-Path -LiteralPath $halt))
} catch {
    $res += ('ERROR=' + $_.Exception.Message)
}
$res -join "`r`n" | Set-Content -LiteralPath $out -Encoding ASCII
