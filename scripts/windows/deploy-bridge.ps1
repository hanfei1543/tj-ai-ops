# deploy-bridge.ps1 —— Bridge 部署脚本（自带自动回滚，独立于 bridge 进程）
# 职责：备份 → 停旧 → 替换 → 起新 → 探活 → 失败自动回滚。写分阶段回执 JSON 供 VPS 事后 read 核对。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File deploy-bridge.ps1 -NewBridge <新版bridge.js绝对路径> [-Port 9000]
# 关键：本脚本是独立 powershell 进程，即使新 bridge 起不来，它仍继续执行回滚（不依赖任何 bridge 版本）。
param(
  [Parameter(Mandatory=$true)][string]$NewBridge,
  [int]$Port = 9000,
  [string]$Bridge = 'C:\irs\bridge.js',
  [string]$Receipt = 'C:\TJ_STAGE29\bridge_deploy_receipt.json'
)
$ErrorActionPreference = 'Stop'
$ts = Get-Date -Format 'yyyyMMddTHHmmss'
$node = 'C:\Program Files\nodejs\node.exe'
$backup = "$Bridge.bak-narrow-$ts"
$log = @()
function W($m) { $script:log += "[$(Get-Date -Format o)] $m"; Write-Host $m }
function Test-Port([int]$p) {
  return ($null -ne (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue))
}
function Stop-BridgeListener([int]$p) {
  $listeners = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
  foreach ($l in $listeners) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)" -ErrorAction SilentlyContinue
    if ($proc -and $proc.Name -match 'node') {
      W "stop node pid=$($l.OwningProcess)"
      Stop-Process -Id $l.OwningProcess -Force -ErrorAction SilentlyContinue
    }
  }
}
$result = 'UNKNOWN'
try {
  W "START deploy new=$NewBridge port=$Port"
  # 1) 备份当前 bridge.js（先于任何改动落地）
  if (Test-Path $bridge) {
    Copy-Item $bridge $backup -Force
    W "backup -> $backup"
  } else {
    W "WARN no existing $bridge"
  }
  # 2) 停旧 bridge（只停监听 $Port 的 node，不杀全部 node；隧道 ssh 进程不受影响）
  Stop-BridgeListener $Port
  Start-Sleep -Seconds 2
  # 3) 替换 + 启动新版
  Copy-Item $NewBridge $bridge -Force
  W "installed new bridge.js from $NewBridge"
  $p = Start-Process -FilePath $node -ArgumentList "`"$bridge`"" -WorkingDirectory 'C:\irs' -WindowStyle Hidden -PassThru
  W "started new node pid=$($p.Id)"
  # 4) 探活（最多 20 秒）
  $up = $false
  for ($i=0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Port $Port) { $up = $true; break }
  }
  if ($up) {
    W "DEPLOY_OK port=$Port listening"
    $result = 'DEPLOY_OK'
  } else {
    # 5) 自动回滚
    W 'ROLLBACK: new bridge not listening, restore backup'
    Stop-BridgeListener $Port
    if (Test-Path $backup) {
      Copy-Item $backup $bridge -Force
      W "restored $backup -> bridge.js"
    }
    $p2 = Start-Process -FilePath $node -ArgumentList "`"$bridge`"" -WorkingDirectory 'C:\irs' -WindowStyle Hidden -PassThru
    W "started rolled-back node pid=$($p2.Id)"
    Start-Sleep -Seconds 3
    if (Test-Port $Port) {
      W "ROLLED_BACK_OK port=$Port listening"
      $result = 'ROLLED_BACK'
    } else {
      W "ROLLED_BACK_FAIL port=$Port still down (manual restore needed)"
      $result = 'ROLLED_BACK_FAIL'
    }
  }
} catch {
  W "ERROR $($_.Exception.Message)"
  if (Test-Path $backup) {
    try {
      Copy-Item $backup $bridge -Force
      Start-Process -FilePath $node -ArgumentList "`"$bridge`"" -WorkingDirectory 'C:\irs' -WindowStyle Hidden | Out-Null
      W 'emergency rollback attempted'
      $result = 'ERROR_ROLLBACK_ATTEMPTED'
    } catch { $result = 'ERROR_NO_ROLLBACK' }
  } else {
    $result = 'ERROR_NO_BACKUP'
  }
}
# 6) 写回执
$receipt = @{ ts=$ts; result=$result; bridge=$bridge; backup=$backup; new=$NewBridge; port=$Port; log=$log }
$receipt | ConvertTo-Json -Depth 4 | Set-Content $Receipt -Encoding UTF8
W "receipt -> $Receipt (result=$result)"
exit 0
