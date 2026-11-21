# Bridge 安全收窄 —— 部署 / 回滚 / 档二设计（待批准，未实施）

> 状态：**仅准备，未部署**。补丁、测试、方案均已产出，等用户批准后才会动生产 bridge。
> 生产 bridge 当前仍是 v3.1（`C:\irs\bridge.js`，4393 字节），未替换、未重启、隧道未动。

---

## 1. 交付物清单（本轮已产出，机器证据）

| 项 | 路径 | 状态 |
|---|---|---|
| 收窄版 bridge 候选 | `scripts/tunnel/bridge.narrow-v1.js` | 已写，未部署 |
| 精确 diff | `private/bridge-narrow-v1.diff`（286 行） | 已生成 |
| 离线安全测试 | `tests/bridge-narrow.test.mjs` | 16/16 通过（`node --test` 实跑） |

diff 统计：新增 +181 / 删除 −76，净增 105 行（主要是新增白名单常量 + realpath 函数 + args 白名单 + 各分支判定）。

---

## 2. 补丁要点（档一）

1. `write`：白名单 `PO_Queue\Pending` / `GR_Queue\Pending` **不变**（保留 `GR_Queue` 字符串，兼容 `verify-deploy.ps1`）；`inAllow` 换成 `realpath` 判定（`realIn`）。
2. `read`：加目录级白名单 `Downloads`、`C:\TJ_STAGE29`、`GR_Queue`、`PO_Queue`、`%TEMP%\TJ_STAGE29FG_ReadOnly` + 文件级白名单 `C:\irs\bridge.log` / `bridge.js` / `start.bat`。
3. `list`：同 `read` 的目录级白名单。
4. `args`：子命令白名单（档一），**禁 `launch`**，同时禁 `open-system-surface`、`clipboard-*`、`batch`、`mcp`、`trace`、`session`、`cursor-overlay`（这些可执行任意 exe / 读任意内容，会让 read 白名单失效）。
5. `realpath` 防护：`realIn` 用 `fs.realpathSync` 解析真实路径 + 归一化分隔符/大小写/`\\?\` 前缀，防 Junction / 符号链接 / 8.3 短路径穿越；目标或父目录不存在一律 fail-closed。

---

## 3. 离线安全测试（16 项，实跑全绿）

覆盖：白名单内放行、白名单外拒绝、不存在路径 fail-closed、子目录前缀匹配、**symlink 穿越白名单被拒（Junction 防护）**、symlink 指向白名单本身仍放行（不误拒合法链接）、父目录放行/不存在 fail-closed/父目录 symlink 穿越被拒、`launch` 拒绝、危险命令全拒、只读/UI/窗口管理命令放行、未知命令 fail-closed、`WRITE_ALLOW` 保留 `GR_Queue` 且仍只放 `Pending`、`buildReadListAllow` 覆盖全部 A.1/A.2 路径、`READ_FILE_ALLOW` 仅 `C:\irs` 三文件。

> 测试用 Linux tmp 目录 + symlink 模拟，**不碰真实 Windows 路径、不投递真实 Queue、不起生产 bridge**（满足用户「回归不能误触正式任务」要求）。

---

## 4. 现有 Auto PO/GR 功能兼容性

现有推送代码只用 `write`，两个目标：
- `scripts/lib/po-push-core.mjs` → `C:\Users\Administrator\Desktop\operation\PO_Queue\Pending\<po_id>.xlsx`
- `scripts/tj-gr-dispatch.mjs` → `C:\Users\Administrator\Desktop\operation\GR_Queue\Pending\<filename>`

收窄版 `WRITE_ALLOW` 完全不变，`write` 逻辑只把 `path.resolve` 前缀匹配换成 `realpath` 前缀匹配；对**正常非 Junction 的 `Pending` 目录**，`realpath(Pending)===Pending`，放行等价。`PO_Queue\Pending`、`GR_Queue\Pending` 已由 `verify-deploy.ps1` 与队列 Runner 维护为真实目录，无 Junction，故现有推送不受影响。

**兼容性验证方式（部署后跑，不投真实任务）**：见 §7 回归清单，其中 write 项用「写一个 `.probe` 临时文件到 `Pending` 后立即删除」，或经 `read` 读回已存在的历史文件字节比对，**不投递会被 Worker 消费的 task 信封**。

---

## 5. 可执行备份 / 部署 / 回滚方案（独立于待改 bridge）

核心原则（用户 A 点）：**回滚不能依赖已断开的 bridge 自行修复**。设计三层，由深到浅：

### 第 0 层：部署前备份（在旧 bridge 仍存活时完成）

1. VPS 经旧 bridge `read C:\irs\bridge.js` 读回当前 v3.1 生产版本，落盘 VPS `private/bridge-prod-backup-<ts>.js`，记 SHA256。
2. 经旧 bridge `args launch powershell` 在 `C:\irs\` 生成一份 `bridge.js.bak-narrow-<ts>`（`Copy-Item`，内容 = 当前 v3.1）。**备份文件先于任何改动落地**。

> 这两步依赖旧 bridge 的 `read`（当前无白名单）与 `args launch`（当前未收窄），部署发生在收窄生效前，符合时序。

### 第 1 层：部署脚本（自带自动回滚，独立 powershell 进程）

`deploy-bridge.ps1`（内容由 VPS 生成，经旧 bridge `args launch powershell` 执行一次）逻辑：

1. `$bak = "C:\irs\bridge.js.bak-narrow-<ts>"`；若不存在则 `Copy-Item bridge.js $bak`。
2. 把新 bridge.js 内容（base64 内嵌）写 `C:\irs\bridge.js`。
3. `Stop-Process` 停掉监听 9000 的旧 node 进程（只停已核实的监听 PID，不杀全部 node）。
4. `Start-Process node -ArgumentList 'C:\irs\bridge.js'` 起新版。
5. 轮询 `Get-NetTCPConnection -LocalPort 9000 -State Listen` 最多 N 秒：
   - 监听到 → 打印 `DEPLOY_OK`，结束。
   - 超时未监听 → **自动回滚**：`Copy-Item $bak C:\irs\bridge.js -Force` → `Start-Process node bridge.js`（旧版）→ 打印 `ROLLED_BACK`。
6. 每一步写回执到 `C:\TJ_STAGE29\bridge_deploy_receipt_<ts>.json`（阶段、结果、SHA），供 VPS 事后 `read` 核对。

> 关键：这个脚本是**独立的 powershell 进程**，不是 bridge 的一部分。即使它停掉旧 bridge、新 bridge 起不来，它自身仍在运行并完成第 5 步回滚，不依赖任何 bridge 版本。这满足「新 bridge 启动失败仍能恢复旧版」。

### 第 2 层：启动器自愈（兜底，可选手动触发）

把 `start.bat` 增强为自愈启动器：启动 node bridge.js 前，检查 9000 是否已监听；启动后 N 秒未监听，自动 `Copy-Item bridge.js.bak-narrow-* bridge.js` 并重启旧版。这样用户**下次手动双击 start.bat** 也能自动回滚（不要求用户会敲命令）。

### 第 3 层：人工兜底（最后手段）

用户经 UltraViewer 远程桌面：`Copy-Item C:\irs\bridge.js.bak-narrow-<ts> C:\irs\bridge.js -Force` → 双击 `C:\irs\start.bat`。

**回滚演练要求（部署批准后先做）**：在不动生产 9000 的前提下，用一个隔离端口（如 9002）跑一遍「写坏版本 → 起不来 → 脚本自动回滚」的演练，证明第 1 层自愈真实有效，再上生产。

---

## 6. 档二设计（固定程序/脚本白名单，暂不启用）

为正式 Auto PO/GRN 准备的精确授权，等需要 `launch` 时启用。设计如下（路径待启用前经只读确认）：

### 6.1 `launch` 目标白名单（`LAUNCH_ALLOW`，绝对路径 + SHA256 固定）

| 用途 | 目标 | SHA256 固定 |
|---|---|---|
| PAD 流程启动 | PAD Designer / Console 的 flow 启动入口（实际 exe/参数待确认） | 启用前算 |
| IRS GUI | `irsPOS.exe`（实际路径待只读确认，不在 `C:\irs` 顶层） | 启用前算 |
| 保存后只读回查 | `C:\TJ_STAGE29\post-save-readback.ps1` | 启用前算 |
| SQL 只读诊断 | 固定 PowerShell 脚本（SELECT-only，无写） | 启用前算 |

### 6.2 明确禁止（无论档二如何开）

- `launch powershell -Command ...` / `-EncodedCommand ...`：禁止一切内联 PowerShell 命令。
- 任意脚本路径：只允许 `LAUNCH_ALLOW` 里列出的固定脚本，路径 + SHA256 双固定。
- 不受控 EXE：不在 `LAUNCH_ALLOW` 的 exe 一律拒。

### 6.3 档二启用前提

1. 档一已上线且回归通过。
2. `LAUNCH_ALLOW` 每个目标的绝对路径 + SHA256 经只读核实并写死。
3. 「launch powershell 跑 readback 脚本」若确为业务必需，改走「固定 .ps1 + 参数白名单」的窄授权（禁 `-c`/`-EncodedCommand`），而不是放开 `powershell.exe` 本身。
4. 实际 Save/Post 仍由单笔/批次业务授权闸控制，档二只放开「启动固定程序」，不放开「任意执行」。

---

## 7. 部署后回归检查清单（批准后才跑）

| 项 | 动作 | 期望 |
|---|---|---|
| write PO/GR 白名单内 | 写 `.probe` 临时文件到 `Pending` 后删除（不投 task） | 仍通 |
| write 白名单外 | 写 `C:\irs\x.txt` | 拒绝 |
| read 白名单内目录 | `read C:\TJ_STAGE29\gr_date_rule_20261121.json` | 仍通 |
| read 白名单内文件级 | `read C:\irs\bridge.log` | 仍通 |
| read 白名单外 | `read C:\Users\Administrator\Desktop\其它` | 拒绝 |
| read `C:\irs` 其它文件 | `read C:\irs\irsType.txt`（文件级白名单外） | 拒绝 |
| list 白名单内 | `list Downloads` / `list C:\TJ_STAGE29` | 仍通 |
| list 白名单外 | `list C:\Windows\System32` | 拒绝 |
| args version | 健康检查 | 仍通 |
| args snapshot/find/list-windows/list-apps | 只读探针 | 仍通 |
| args launch | `args ["launch","..."]` | **拒绝** |
| Junction 穿越 | 白名单内放 junction → read/write 穿越 | 拒绝 |

---

## 8. 下一步（待批准）

1. 用户批准 → 先做第 5 层「回滚演练」（隔离端口），证明自愈有效。
2. 演练通过 → 第 0 层备份 → 第 1 层部署 → 第 7 层回归。
3. 全程不 push、不碰 Stage29F/G worktree、不断现有隧道与 Worker 通道。
