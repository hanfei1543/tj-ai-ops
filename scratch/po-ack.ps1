# po-ack.ps1 - website ACK for PO-000061 using the dedicated ACK worker account.
$envFile = 'C:\TJ_STAGE29\worker\scripts\windows\gr-worker\.env'
$out     = 'C:\Users\Administrator\Downloads\TJ-Hermes-Exchange\Outbox\po-ack-result.json'
$ackB64  = 'eyJzY2hlbWEiOiAiVEpfV0lORE9XU19QT19RVUVVRV9ET05FX0FDS19WMSIsICJldmVudF9pZCI6ICJ0ai5wby5xdWV1ZS5kb25lLnYxLjQwNTZlMGQ2Y2MxNTAxZmUxZWQ3OTU0OWE4NWM4ZDk2ZDg3NmE0MmQ0OTYzOGNhMjE3YTY3ZDI3YzFlNmQ0OWYiLCAiYnVzaW5lc3NfcG9faWQiOiAiUE8tMDAwMDYxIiwgInBvX2lkIjogIlBPLTAwMDA2MSIsICJzb3VyY2Vfc2hhMjU2IjogIkQ3MjBCRkVENzY3MTE3MjRGNzZBOUExM0EwNUNEMzQ4MzJFMTE0MUYxOUUzMDkxRTQ2Q0Q2NDgyODdBNzNGREMiLCAiaXJzX3BvX251bWJlciI6ICJQTzI2MDAwODE1IiwgInZlcmlmaWNhdGlvbiI6ICJNQU5VQUxfUE9TVFNBVkVfVkVSSUZJRUQiLCAicXVldWVfZG9uZV9hY2siOiB0cnVlLCAicXVldWVfZG9uZV9zaGEyNTYiOiAiRDcyMEJGRUQ3NjcxMTcyNEY3NkE5QTEzQTA1Q0QzNDgzMkUxMTQxRjE5RTMwOTFFNDZDRDY0ODI4N0E3M0ZEQyIsICJxdWV1ZV9mb2xkZXIiOiAiRG9uZSIsICJsZWRnZXJfc3RhdGUiOiAiU0FWRURfVkVSSUZJRURfUVVFVUVfRE9ORSIsICJjYWxsYmFja19zdGF0ZSI6ICJPVVRCT1hfTk9UX1NFTlQifQ=='
$res = @{}
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $h = @{}
    foreach ($line in Get-Content -LiteralPath $envFile) {
        $t = $line.Trim()
        if ($t -eq '' -or $t.StartsWith('#') -or ($t -notmatch '=')) { continue }
        $i = $t.IndexOf('=')
        $k = $t.Substring(0, $i).Trim(); $v = $t.Substring($i + 1).Trim().Trim('"').Trim("'")
        $h[$k] = $v
    }
    $res.env_keys = @($h.Keys)
    $base = $h['TJ_SUPABASE_URL']; $anon = $h['TJ_SUPABASE_ANON_KEY']
    $email = $h['TJ_PO_ACK_EMAIL']; $pass = $h['TJ_PO_ACK_PASSWORD']
    if (-not $email -or -not $pass) {
        $email = $h['TJ_GR_EXECUTOR_EMAIL']; $pass = $h['TJ_GR_EXECUTOR_PASSWORD']
        $res.used = 'executor_fallback'
    } else { $res.used = 'po_ack_account' }
    $login = Invoke-RestMethod -Uri "$base/auth/v1/token?grant_type=password" -Method Post -Headers @{ apikey = $anon } -ContentType 'application/json' -Body (@{ email = $email; password = $pass } | ConvertTo-Json -Compress)
    $tok = $login.access_token
    $res.email = $email
    if (-not $tok) { throw 'LOGIN_NO_TOKEN' }
    $hdr = @{ apikey = $anon; Authorization = "Bearer $tok"; 'Content-Profile' = 'tj_preview'; 'Accept-Profile' = 'tj_preview' }
    $ackJson = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($ackB64))
    try {
        $r2 = Invoke-RestMethod -Uri "$base/rest/v1/rpc/tj_po_ack_ingest" -Method Post -Headers $hdr -ContentType 'application/json' -Body ('{"p_payload":' + $ackJson + '}')
        $res.ack = $r2
    } catch {
        $res.ack_error = $_.Exception.Message
        try { $sr2 = New-Object IO.StreamReader($_.Exception.Response.GetResponseStream()); $res.ack_error_body = $sr2.ReadToEnd() } catch {}
    }
} catch {
    $res.fatal = $_.Exception.Message
}
($res | ConvertTo-Json -Depth 12) | Set-Content -LiteralPath $out -Encoding UTF8
