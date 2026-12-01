@echo off
rem TJ: repoint IRS tunnel from old VPS (HostHatch) to new VPS (Advin). Safe to run twice.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(Get-Content -LiteralPath '%~f0' -Raw) -split '#==PS==#'; Invoke-Expression $s[-1]"
echo.
pause
exit /b
#==PS==#
$ErrorActionPreference = 'Continue'
$old = '167.104.103.163'
$new = '160.187.210.17'
$hostKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIBAeicPkIU4g5O5JrAvtgMKfZjKkoU3bl3FOC4QyCwZH'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$sshDir = Join-Path $env:USERPROFILE '.ssh'
$report = Join-Path ([Environment]::GetFolderPath('Desktop')) 'VPS-KEYS-send-to-Hermes.txt'

Write-Host '== Step 1: replace old VPS IP in startup scripts ==' -ForegroundColor Cyan
$roots = @('C:\irs', 'C:\TJ_STAGE29', [Environment]::GetFolderPath('Desktop'), 'C:\Users\Administrator\Desktop') | Select-Object -Unique | Where-Object { Test-Path $_ }
$exts = @('.bat', '.cmd', '.ps1', '.vbs', '.js', '.txt', '.json', '.config')
$enc8 = [Text.Encoding]::ASCII
$enc16 = [Text.Encoding]::Unicode
$changed = 0
foreach ($r in $roots) {
  Get-ChildItem -LiteralPath $r -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $exts -contains $_.Extension.ToLower() -and $_.Length -lt 5MB -and $_.Name -notlike '*.bak-*' -and $_.Name -ne 'fix-vps-ip.bat' } |
    ForEach-Object {
      $f = $_.FullName
      $bytes = [IO.File]::ReadAllBytes($f)
      $hit = $false
      foreach ($e in @($enc8, $enc16)) {
        $hex = [BitConverter]::ToString($bytes)
        $oldHex = [BitConverter]::ToString($e.GetBytes($old))
        if ($hex.Contains($oldHex)) {
          $newHex = [BitConverter]::ToString($e.GetBytes($new))
          $hex = $hex.Replace($oldHex, $newHex)
          $bytes = [byte[]]($hex.Split('-') | ForEach-Object { [Convert]::ToByte($_, 16) })
          $hit = $true
        }
      }
      if ($hit) {
        Copy-Item -LiteralPath $f -Destination ($f + '.bak-' + $stamp) -Force
        [IO.File]::WriteAllBytes($f, $bytes)
        Write-Host ('  fixed: ' + $f) -ForegroundColor Green
        $changed++
      }
    }
}
Write-Host ('  files changed: ' + $changed)

Write-Host '== Step 2: trust new VPS host key ==' -ForegroundColor Cyan
if (-not (Test-Path $sshDir)) { New-Item -ItemType Directory -Path $sshDir | Out-Null }
$kh = Join-Path $sshDir 'known_hosts'
$lines = @()
if (Test-Path $kh) { $lines = @(Get-Content -LiteralPath $kh | Where-Object { $_ -notmatch ('^' + [regex]::Escape($new) + '[ ,]') }) }
$lines += ($new + ' ' + $hostKey)
Set-Content -LiteralPath $kh -Value $lines -Encoding ascii
Write-Host '  known_hosts updated'

Write-Host '== Step 3: stop old tunnels pointing to old VPS ==' -ForegroundColor Cyan
Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" | Where-Object { $_.CommandLine -like ('*' + $old + '*') } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  Write-Host ('  stopped ssh pid ' + $_.ProcessId)
}

Write-Host '== Step 4: public keys (send these lines to Hermes) ==' -ForegroundColor Cyan
$out = @('PC: ' + $env:COMPUTERNAME + '  user: ' + $env:USERNAME + '  time: ' + $stamp)
foreach ($k in @('irs_tunnel', 'hermes-xeon', 'id_ed25519', 'id_rsa')) {
  $priv = Join-Path $sshDir $k
  $pub = $priv + '.pub'
  $line = $null
  if (Test-Path $pub) { $line = (Get-Content -LiteralPath $pub -Raw).Trim() }
  elseif (Test-Path $priv) { $line = (& "$env:WINDIR\System32\OpenSSH\ssh-keygen.exe" -y -f $priv 2>$null) -join '' }
  if ($line) { $out += ($k + ' => ' + $line) }
}
$out | Set-Content -LiteralPath $report -Encoding ascii
$out | ForEach-Object { Write-Host $_ -ForegroundColor Yellow }
try { ($out -join "`r`n") | Set-Clipboard; Write-Host '  (copied to clipboard)' } catch {}
Write-Host ('  saved to: ' + $report)

Write-Host '== Step 5: restart tunnel autostart (will keep retrying until Hermes adds the key) ==' -ForegroundColor Cyan
schtasks /Run /TN 'TJ-Tunnel-Autostart' 2>&1 | ForEach-Object { Write-Host ('  ' + $_) }
Write-Host ''
Write-Host 'DONE. Send the yellow lines (or the Desktop file) to Hermes on Telegram.' -ForegroundColor Green
