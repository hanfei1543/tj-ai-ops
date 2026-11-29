# watchdog-worker.ps1 —— worker 假死看门狗（v2：先判进程存活，绝不杀正在干活的 worker）
# 背景：v1 只看心跳年龄。worker 一次 runOnce 跨分钟级 PAD 操作时心跳天然会旧，
#       v1 会在保存进行中重启 worker → 账本留 save_attempted → 该单被判 save_intent_interrupted（PO-000062 事故）。
# v2 规则：
#   1) 心跳不存在 → 退出（不误杀刚启动的进程）
#   2) 心跳新鲜（<=180s）→ 退出
#   3) 心跳旧：读 worker.loop.lock 的 pid，进程还活着 → 只记日志、不重启（除非僵死超过 30 分钟才强杀）
#   4) 进程不存在 → 走受控 restart
param()

$ErrorActionPreference = 'SilentlyContinue'

$heartbeat = 'C:\TJ_STAGE29\worker\logs\worker.heartbeat.json'
$lockfile  = 'C:\TJ_STAGE29\worker\worker.loop.lock'
$log       = 'C:\TJ_STAGE29\worker\logs\watchdog.log'
$maxAgeSeconds     = 180    # 心跳超过 3 分钟算旧
$hardMaxAgeSeconds = 1800   # 进程活着但心跳旧超过 30 分钟 → 视为僵死，强杀重启

if (-not (Test-Path $heartbeat)) { exit 0 }

$age = ((Get-Date) - (Get-Item $heartbeat).LastWriteTime).TotalSeconds
if ($age -le $maxAgeSeconds) { exit 0 }

$ts = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'

# 进程存活判定（worker --loop 抢的进程级锁里有 pid）
$alive = $false
$workerPid = 0
if (Test-Path $lockfile) {
    try {
        $j = Get-Content -LiteralPath $lockfile -Raw | ConvertFrom-Json
        $workerPid = [int]$j.pid
        if ($workerPid -gt 0 -and (Get-Process -Id $workerPid -ErrorAction SilentlyContinue)) { $alive = $true }
    } catch { }
}

if ($alive -and $age -lt $hardMaxAgeSeconds) {
    Add-Content -Path $log -Value "$ts watchdog: heartbeat stale $([int]$age)s but worker pid $workerPid alive, skip restart"
    exit 0
}

Add-Content -Path $log -Value "$ts watchdog: heartbeat stale $([int]$age)s, worker pid $workerPid alive=$alive, restarting"
& 'C:\TJ_STAGE29\tj-worker-ctl.ps1' -Action restart | Out-Null
