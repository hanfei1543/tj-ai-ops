# IRS 桥 + 反向 SSH 隧道：开机自启 / 无窗口 / 断线自愈 方案（草案，未部署）

机器：WIN-5298T0DF8HM（Windows Server 2022），用户 Administrator，VPS 160.187.210.17。
本目录只放**草案**，未对 IRS 机做任何写操作、未建计划任务、未重启任何进程。

---

## 1. 实测现状（只读证据）

| 项 | 结论 | 证据来源 |
|---|---|---|
| `C:\irs\start.bat` | 343 B，与仓库 `scripts/tunnel/start.bat` 完全一致 | 桥 read 返回 size=343，内容逐字比对相同 |
| 启动方式 | `start "irs-bridge" /min node.exe bridge.js` → `timeout 3` → 前台跑 `ssh -N` | 同上 |
| ssh 参数 | 仅 `StrictHostKeyChecking=accept-new`、`ServerAliveInterval=30`、`ServerAliveCountMax=3`、`-N` | 同上 |
| 缺什么 | 无 `ExitOnForwardFailure`、无 `BatchMode/IdentitiesOnly`、**无重连循环**、node 启动前不检查 9000 | 同上 |
| 桥进程 | 一直在跑，最近一次 `STARTED` 是 2026-11-29T00:41:41Z，今天没有重启记录 | `C:\irs\bridge.log`（9.2 MB） |
| 今天的"断" | 断的是隧道，不是桥。VPS sshd 上的隧道会话起于 **2026-12-03 05:49:14 UTC**（本地 13:49），即用户手动双击那一刻；此前无隧道会话 | VPS `ps -eo lstart,cmd`；首条到达日志 05:50:14Z |
| 黑窗口 | 任务栏有一个最小化的 `cmd.exe`（pid 18468，标题 `C:\Windows\system32\cmd.exe`），就是双击 start.bat 留下的控制台，ssh 跑在里面 | `list-windows` |
| worker | 正常：pid 22176，manifest v13/18 文件，心跳 06:02:10Z | `worker_ctl status` |
| 旧 IP | 现存脚本里没有残留 167.104.103.163（只在 `fix-vps-ip.bat`/`fix-vps-key.bat` 作为"旧→新"映射常量，和 `private/` 历史审计件里） | 仓库 grep |

### 1.1 历史自启到底装过什么

- `C:\TJ_STAGE29\autostart-install-receipt.txt`（2026-11-22T07:51:54+08:00）：
  `copied autostart-tunnel.ps1` / `copied start-hidden.vbs` /
  `schtasks: SUCCESS ... TJ-Tunnel-Autostart`，查询状态 `Ready`。
- 桥日志 2026-11-21T23:51Z 那一轮显示：三个脚本先写到 `GR_Queue\Pending`，再用
  Win+R 跑 `install-autostart.ps1`，然后 `wscript.exe C:\irs\start-hidden.vbs` 试启动，
  并把 `C:\irs\autostart.log` 复制出来 → **这两个脚本落在 `C:\irs`，不在 `C:\TJ_STAGE29`**
  （`C:\TJ_STAGE29` 列目录确认没有这两个文件）。
- `autostart-log-copy.txt` 全文只有一行 `2026-11-22T07:52:25 START autostart-tunnel loop`，
  之后 11 天没有任何新行。

### 1.2 不能直接核实的部分（只读通道限制）

- `C:\irs\autostart-tunnel.ps1` / `start-hidden.vbs` 的**实际内容**读不到（read 白名单只放
  `C:\irs\{bridge.log,bridge.js,start.bat}` 三个文件）。
- 计划任务**当前是否还存在/是否 Enabled** 查不到：桥没有 schtasks 只读入口，
  `C:\Windows\System32\Tasks` 不在白名单。已知的只有 11-22 的创建回执。
- 只有一条 `START` 日志 + 今天没有自动恢复，这两点合起来说明：**那个 loop 现在要么没在跑，
  要么跑着但已经失效**。无论哪种，都不能算作可用的自愈。
- 开机自动登录（AutoAdminLogon）状态读不到（注册表不可读）。今天没有重启过（桥 11-29 起未重启），
  所以也没有"重启后是否自动进桌面"的直接证据。

---

## 2. 现有自启覆盖到哪、缺什么

| 计划任务 | 触发 | 作用 | 覆盖桥/隧道? |
|---|---|---|---|
| `TJ-Worker-Autostart` | ONLOGON | `wscript C:\irs\start-worker-hidden.vbs` → 隐藏跑 `start-worker.ps1` 自愈循环，掉线就重启 worker | 否，只管 worker |
| `TJ-Worker-Watchdog` | 每 2 分钟 | `watchdog-worker.ps1`：心跳旧且进程死 → `worker_ctl restart` | 否 |
| `TJ-Tunnel-Autostart`（11-22 建） | ONLOGON | 号称循环检查 9000 监听 + ssh 进程并拉起 | 曾声称覆盖，现状不可信（见 1.2） |

`worker_ctl` 的 `autostart` / `watchdog` 两个 action **不能复用**：
`autostart` 里任务名、TR、目标（`start-worker.ps1` + `start-worker-hidden.vbs`）全是硬编码；
`watchdog` 固定建 `TJ-Worker-Watchdog` 跑 `watchdog-worker.ps1`。
而且 `tj-worker-ctl.ps1` 的 SHA256 焊死在 bridge 常量里（`994764ff…`），改脚本就整条 worker_ctl 通道失效，
要改必须连带重部署 bridge。为了加隧道自启去做 bridge 重部署，风险远大于收益。

三个真正的缺口：

1. **隧道无重连循环**：`ssh -N` 在网络抖动/对端重启后直接退出，没有任何东西把它拉起来。
   今天就是这种情况，必须人到机器上双击。
2. **桥 node 无守护**：node 挂了以后，只有"重新登录"或人工双击才会起来。
3. **"隐藏"只在走 vbs 时成立**：人工双击 start.bat 必然留一个控制台窗口（现在那个 pid 18468）。
   另外 start.bat 不检查 9000，重复双击会再起一个 node（绑不上端口，静默退出）——无害但误导。

关于"开机未登录"：IRS POS + PAD 的桌面自动化要求 **Administrator 的交互式会话**，
所以 ONLOGON 是正确形态；但没有自动登录的话，断电重启后会停在登录界面，谁都起不来。
要真正做到"开机即恢复"，必须开 AutoAdminLogon（一次性，见 §6）。ONLOGON 任务 + 自动登录 = 可用的开机链路。

---

## 3. 能不能纯远程落地？

可以写文件，不能凭空执行。桥的写白名单含 `C:\TJ_STAGE29\worker`（目录级），所以本目录的脚本
可以经桥 `write` 直接推到那台机器；但**没有任何受控通道能在不点界面的前提下执行一个新脚本**：

| 路径 | 可行性 | 代价/限制 |
|---|---|---|
| A. 推到 `C:\TJ_STAGE29\worker` + 用户在 IRS 机上双击一次 `INSTALL.bat` | **推荐** | 一次双击（含 UAC 的 Yes），30 秒；不动 `C:\irs`，不重启桥 |
| B. 同上 + 用 agent-desktop 的 Win+R 自动化去跑安装（11-22 就是这么干的） | 技术可行 | 属于点 IRS 界面，本次明令禁止；且要占用前台会话 |
| C. 升级 bridge 加 `tunnel_ctl` 通道（新 SHA + 新 tj-worker-ctl） | 可行但要重部署 | 部署脚本会 kill 当前 bridge；写 `C:\irs` 不在白名单，只能走 deploy 通道替换；等于拿唯一通道赌一次 |
| D. 复用 `worker_ctl autostart/watchdog` | **不可行** | 任务名/目标全硬编码，只服务 worker |

结论：**最少、最稳的是 A —— 用户本人双击一次 `INSTALL.bat`**。之后所有恢复都不再需要人。

---

## 4. 方案（本目录文件）

| 文件 | 作用 |
|---|---|
| `tunnel-supervisor.ps1` | 常驻守护：每 20 s 检查 9000 监听 + `ssh -R` 进程，缺哪个补哪个；ssh 带 `ExitOnForwardFailure/ServerAliveInterval=20/CountMax=3`，链路死了自己退出、由循环重连；单实例（lock+命令行校验）；日志 1 MB 轮转 |
| `tj-tunnel-hidden.vbs` | `wscript` 无窗启动上面的 ps1（`shell.Run ..., 0, False`），全程没有控制台 |
| `tunnel-watchdog.ps1` | 每 3 分钟：supervisor 进程不在就无窗重启它（防 supervisor 自身崩） |
| `install-tj-autostart.ps1` | 建 `TJ-Tunnel-Supervisor`(ONLOGON, wscript vbs) + `TJ-Tunnel-Watchdog`(每 3 分钟)；立即无窗启动；12 s 后自检端口/隧道/pid；写回执 JSON 到 `logs\`；幂等 |
| `INSTALL.bat` | **用户唯一要点的东西**：自提权 → 跑安装 → 显示 PASS/FAIL，`pause` 留结果 |
| `rollback-tj-autostart.ps1` | 删两个任务 + 停 supervisor，**不杀桥、不杀隧道**，远程连接不断 |
| `status-tj-autostart.ps1` | 只读体检：任务状态、supervisor、9000、隧道 pid、自动登录、日志尾部，输出 JSON |
| `push_to_irs.py` | 经桥 `write` 把以上文件推到 `C:\TJ_STAGE29\worker`（默认 dry-run，`--confirm` 才写） |
| `README.md` | 本文件 |

设计取舍：

- **不碰 `C:\irs`**：不改 `start.bat`、不换 `bridge.js`、不重启 node。当前隧道/桥照旧跑，
  supervisor 认领现有 ssh 进程（命令行匹配 `irs_tunnel` + `127.0.0.1:9000:127.0.0.1:9000` + `hermes@160.187.210.17`），
  不产生第二个 `-R`（`ExitOnForwardFailure` 保证抢端口失败就退出，不会静默半通）。
- **隐藏**：任务 → `wscript.exe`（GUI 宿主，无控制台）→ `powershell -WindowStyle Hidden`；node/ssh 本身也都 `-WindowStyle Hidden`。
- **断线重连**：靠"ssh 自己判死（20 s×3）+ 20 s 轮询"而不是 autossh（机器上没有 autossh）。
  重连间隔约 20–80 s；VPS 侧无需任何配合。
- **始终连 VPS**：`BatchMode=yes`（不会卡在密码提示）、`IdentitiesOnly=yes`（只认 `irs_tunnel` 这把 key）、
  `StrictHostKeyChecking=yes`（host key 必须已 pin，防中间人；`fix-vps-ip.bat` 已把 160.187.210.17 的
  ed25519 key 写进 `known_hosts`，现在的隧道也是这么连的）。

---

## 5. 落地步骤（批准后）

1. VPS：`python3 push_to_irs.py --confirm`（只写 `C:\TJ_STAGE29\worker`，7 个文件）。
2. IRS 机上**一次**：打开 `C:\TJ_STAGE29\worker\`，右键 `INSTALL.bat` → 以管理员身份运行
   （或直接双击，脚本会自己弹 UAC），看到 `RESULT: PASS` 即完成。
3. 可选清理：关掉任务栏那个旧的 cmd 黑窗口。约 20 s 内 supervisor 会把隧道以隐藏方式重建。
4. VPS 侧验证：
   ```bash
   curl -s -X POST http://127.0.0.1:9000 -H 'Content-Type: application/json' -d '{"args":["version"]}'
   # 经桥读守护日志（确认 bridge=up tunnel=up，且没有反复重启）
   curl -s -X POST http://127.0.0.1:9000 -H 'Content-Type: application/json' \
     -d '{"read":"C:\\TJ_STAGE29\\worker\\logs\\tunnel-supervisor.log"}' -o /tmp/sup.log.b64
   # 确认没有新的可见 cmd 窗口
   curl -s -X POST http://127.0.0.1:9000 -H 'Content-Type: application/json' -d '{"args":["list-windows"]}'
   ```
   回执：`C:\TJ_STAGE29\worker\logs\autostart-install-receipt-<ts>.json`。

### 5.1 真断线演练（可选，验证用；会短暂断开 VPS→桥）
在 IRS 上（管理员 PowerShell）：
```powershell
Stop-Process -Id (Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" |
  Where-Object { $_.CommandLine -like '*irs_tunnel*' }).ProcessId -Force
```
VPS 上应看到 curl 先失败，≤80 s 内恢复，且 `tunnel-supervisor.log` 出现
`ssh reverse tunnel absent -> starting` → `tunnel=up`。

---

## 6. "开机即恢复"的最后一环：自动登录

现状未知（注册表读不到）。ONLOGON 任务只有在 Administrator 真正登录进桌面后才触发，
所以要么接受"断电重启后需要有人登录一次"，要么开自动登录（**一次性、在控制台做，RDP 里做不了**）：

- 推荐用 Sysinternals **Autologon64.exe**（密码存 LSA secret，比明文注册表安全）；
  或在 `netplwiz` 里取消"要使用本计算机，用户必须输入用户名和密码"。
- 验收：`reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" /v AutoAdminLogon`
  应为 `1`；再重启一次，确认不碰键盘也能回到桌面，`curl` 直通。
- 附带的必要项：服务器不要休眠（`powercfg /change standby-timeout-ac 0`），BIOS 断电恢复后自动开机。

在自动登录没确认之前，方案的实际保证是：
「只要 Administrator 处于登录状态（含 RDP 断开而非注销），桥和隧道一定在 20–80 s 内自愈；
断电/重启后需要一次登录动作」。

---

## 7. 风险与回滚

| 风险 | 处置 |
|---|---|
| VPS sshd 残留半死会话占着 9000，新隧道 `remote port forwarding failed` | `ExitOnForwardFailure` 让 ssh 立刻退出，循环每约 24 s 重试；sshd 默认 `ClientAliveInterval 0`，可在 VPS 侧设 `ClientAliveInterval 30 / ClientAliveCountMax 3` 加速回收（需 root，另行批准） |
| 与旧 `TJ-Tunnel-Autostart` 的 loop 同时存在，两个 supervisor 抢 ssh | 新 supervisor 单实例；旧 loop 若还活着，只会在隧道消失时也去起一个 ssh，`-R` 冲突会立刻退出，不会双活；建议安装后顺手 `schtasks /Query /TN TJ-Tunnel-Autostart` 确认状态，若 Enabled 则 `/Change /DISABLE` |
| 任务创建需要提权 | `INSTALL.bat` 自提权；`/RL HIGHEST` 必须管理员创建 |
| VPS 重装/换 key 导致 host key 变化 | `StrictHostKeyChecking=yes` 会 fail-closed（宁可连不上也不盲信），届时重跑 `fix-vps-ip.bat` 更新 `known_hosts` |
| 日志膨胀 | supervisor/watchdog 各自 1 MB 轮转 |
| 想撤销 | `rollback-tj-autostart.ps1`（管理员）：删两个任务、停 supervisor，桥与隧道原样保留，远程不断 |

---

## 8. 需要用户在 IRS 机上做的事（就这些）

1. **一次双击**：`C:\TJ_STAGE29\worker\INSTALL.bat`（UAC 弹窗点 Yes），看到 `RESULT: PASS`。
2. （可选，仅当要覆盖"断电重启无人值守"）在控制台开一次自动登录。
3. （可选）关掉任务栏遗留的黑窗口。
