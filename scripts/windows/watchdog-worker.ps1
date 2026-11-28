# watchdog-worker.ps1 —— worker 假死看门狗
# 每 2 分钟由 Windows 计划任务跑一次：读 worker 心跳文件，超过 3 分钟没更新就自动重启 worker。
# 心跳文件由 worker.mjs 每轮 runOnce 后写入（C:\TJ_STAGE29\worker\logs\worker.heartbeat.json）。
param()

$ErrorActionPreference = 'SilentlyContinue'

$heartbeat = 'C:\TJ_STAGE29\worker\logs\worker.heartbeat.json'
$log = 'C:\TJ_STAGE29\worker\logs\watchdog.log'
$maxAgeSeconds = 180  # 3 分钟

if (-not (Test-Path $heartbeat)) {
    # 心跳文件不存在：worker 可能尚未启动或从未写完第一轮心跳。不动作，避免误杀刚启动的 worker。
    exit 0
}

$age = (Get-Date) - (Get-Item $heartbeat).LastWriteTime
if ($age.TotalSeconds -gt $maxAgeSeconds) {
    $ts = Get-Date -Format 'yyyy-MM-ddTHH:mm:ssK'
    Add-Content -Path $log -Value "$ts watchdog: heartbeat stale $([int]$age.TotalSeconds)s, restarting worker"
    # 重启 worker（复用 tj-worker-ctl.ps1 的受控重启；脚本本身 SHA256 已由 bridge worker_ctl 校验，
    # 这里本地调用同一脚本，路径固定，不接受任意命令）
    & 'C:\TJ_STAGE29\tj-worker-ctl.ps1' -Action restart | Out-Null
} else {
    # 心跳新鲜，正常
    exit 0
}
