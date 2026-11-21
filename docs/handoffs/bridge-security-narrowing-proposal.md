# Bridge 安全收窄方案（待确认，未实施）

> 状态：**仅方案**。生产 bridge 的权限修改必须先经用户确认后才实施。
> 对象：IRS/PAD 服务器 `WIN-5298T0DF8HM` 上的 `C:\irs\bridge.js`（v3.1，监听 127.0.0.1:9000）。
> 依据：2026-11-21 只读盘点 + 用户 A.1/A.2/A.3 指令原文。VPS 副本 `scripts/tunnel/bridge.js` 与远端 SHA/大小一致（4393 字节），diff 基于该副本。

---

## 1. 现状权限盘点（已核实）

| 通道 | 现状 | 风险 |
|---|---|---|
| `write` | 有白名单 `WRITE_ALLOW`＝`PO_Queue\Pending`、`GR_Queue\Pending`（`inAllow` 用 `path.resolve` 规范化） | 无 `realpath`，白名单目录内放 Junction/符号链接可穿越到目录外 |
| `read` | **无白名单**，任意绝对路径可读（限 100MB） | 可读 `C:\Users\Administrator` 下任意文件（含凭据、浏览器 profile、业务敏感表） |
| `list` | **无白名单**，任意目录可列 | 可枚举整盘目录树 |
| `args` | 拼 `agent-desktop.cmd` + 任意参数；子命令 `launch` 可启动任意 exe（如 `launch powershell -c "读文件"`） | **使 read/list 白名单失效**：文件读取限制会被命令执行入口绕过 |

业务代码（VPS 侧 cron/脚本）实际只调用 `write`，两个目标：
- `scripts/lib/po-push-core.mjs` → `PO_Queue\Pending`
- `scripts/tj-gr-dispatch.mjs` → `GR_Queue\Pending`

`read`/`list`/`args` 在业务代码里**无静态调用点**，均为 Hermes 会话内临时只读探针（本会话已用 read/list/args 做诊断）。

---

## 2. 路径规范化与 Junction/路径穿越风险

现有 `inAllow` 只做 `path.resolve().toLowerCase()`，能处理 `..`、`.`、重复分隔符、大小写，但**不能**处理：

1. **Junction（目录联接，`mklink /J`）**：在 `PO_Queue\Pending` 下放 `evil -> C:\Windows\System32`，再 `write PO_Queue\Pending\evil\x`，`path.resolve` 后仍是白名单内路径，但实际落到 System32。
2. **符号链接（`mklink /D`）**：同理。
3. **`8.3` 短路径 / `\\?\` 前缀**：`path.resolve` 不折叠，需 realpath 才归一。

修法（唯一可靠）：用 `fs.realpathSync()` 解析**真实路径**后再判定白名单。

- `read`/`list`：目标必须已存在，直接 `realpathSync(target)`。
- `write`：目标文件可能尚不存在，改对**父目录** `realpathSync(path.dirname(target))`（`mkdirSync` 之前判定即可，因为真实目录必须已存在）。

---

## 3. 最小 diff 方案

### 3.1 新增白名单常量（在 `WRITE_ALLOW` 后）

```js
// read/list 只读白名单（目录级）：只允许读这些目录及其子路径
const READ_LIST_ALLOW = [
  'C:\\Users\\Administrator\\Downloads',              // A.1：整个 Downloads 只读
  'C:\\TJ_STAGE29',                                   // A.2：PAD/SQL/Stage29 诊断证据
  'C:\\Users\\Administrator\\Desktop\\operation\\GR_Queue',  // A.2：GR 任务/账本/状态
  'C:\\Users\\Administrator\\Desktop\\operation\\PO_Queue',  // A.2：PO 队列/日志
  (process.env.TEMP || 'C:\\Users\\Administrator\\AppData\\Local\\Temp') + '\\TJ_STAGE29FG_ReadOnly', // A.2：SQL 报告
];
// read 精确文件白名单（目录级白名单之外、单独放行的文件）
const READ_FILE_ALLOW = [
  'C:\\irs\\bridge.log',   // A.2：Bridge 诊断
  'C:\\irs\\bridge.js',    // A.2：必要时
  'C:\\irs\\start.bat',
];
const MAX_READ_BYTES = 100 * 1024 * 1024;
```

> 说明：`C:\irs` 下还有 IRS 程序自带的 `DATA`、`irsPOS_SQL`、`Manual`、`SendAlayaEmail` 等子目录，**不在**白名单。A.2 只点名了 `bridge.log`/`bridge.js`，故对 `C:\irs` 采用**文件级**白名单，不放整个目录，避免把 IRS 程序目录整体暴露为可读。

### 3.2 新增 realpath 判定函数（替换/补充 `inAllow`）

```js
function realIn(target, allowList) {
  let rp;
  try { rp = fs.realpathSync(target); } catch (e) { return false; } // 不存在/无法解析 → 拒绝
  const t = rp.toLowerCase();
  for (const d of allowList) {
    let base;
    try { base = fs.realpathSync(d).toLowerCase(); } catch (e) { continue; }
    if (t === base || t.startsWith(base + '\\')) return true;
  }
  return false;
}
function realParentIn(target, allowList) {
  return realIn(path.dirname(target), allowList);
}
```

### 3.3 `read` 分支：加白名单

```js
if (cmd.read) {
  if (!realIn(cmd.read, READ_LIST_ALLOW.concat(READ_FILE_ALLOW))) {
    log('READ DENY ' + cmd.read);
    reply(res, { ok: false, error: 'read path not allowed' });
    return;
  }
  try { /* 原读逻辑不变 */ } ...
}
```

### 3.4 `list` 分支：加白名单

```js
if (cmd.list) {
  if (!realIn(cmd.list, READ_LIST_ALLOW)) {
    log('LIST DENY ' + cmd.list);
    reply(res, { ok: false, error: 'list path not allowed' });
    return;
  }
  try { /* 原列目录逻辑不变 */ } ...
}
```

### 3.5 `write` 分支：`inAllow` 换 realpath

```js
if (!realParentIn(wp, WRITE_ALLOW)) { /* 原 DENY 分支不变 */ }
```

### 3.6 `args` 分支：子命令白名单（分两档）

**档一（推荐先上，最小收窄）**：只允许 agent-desktop 的只读/交互子命令，**禁 `launch`**，堵住「执行任意 exe 绕过 read 白名单」。

```js
if (cmd.args && Array.isArray(cmd.args)) {
  const sub = String(cmd.args[0] || '').toLowerCase();
  const ARGS_ALLOW = [
    'version','snapshot','find','list-windows','list-apps','screenshot',
    'click','type','set-value','focus','select','toggle','scroll','press',
    'double-click','mouse-click','mouse-move','hover','drag','key-down','key-up','clear','read',
  ];
  if (ARGS_ALLOW.indexOf(sub) < 0) {
    log('ARGS DENY ' + sub);
    reply(res, { ok: false, error: 'args subcommand not allowed: ' + sub });
    return;
  }
  /* 原 exec 逻辑不变 */
}
```

**档二（需要 `launch` 时再开，白名单收窄）**：允许 `launch`，但目标 exe 必须落在允许目录。

```js
const LAUNCH_ALLOW = [
  'C:\\TJ_STAGE29',   // 诊断脚本、post-save-readback.ps1 等
  'C:\\irs',          // irsPOS.exe（实际子目录待实施前只读确认）
  // + irsPOS.exe / PAD.Designer.exe 实际安装目录（实施前经 list-apps/WMI 只读确认后补齐）
];
// 在 sub === 'launch' 时：
if (sub === 'launch') {
  const exe = cmd.args[1];
  if (!exe || !realIn(exe, LAUNCH_ALLOW)) {
    log('LAUNCH DENY ' + exe);
    reply(res, { ok: false, error: 'launch target not allowed' });
    return;
  }
}
// 另：launch powershell 内联命令（-c / -Command / -EncodedCommand）一律拒绝，防止读任意文件
```

> 档二把 `launch` 的 exe 约束到 `LAUNCH_ALLOW` 目录内，`powershell.exe`（在 `C:\Windows\System32`，不在白名单）自然被拒 → 内联读文件被堵死；但会同时挡掉「launch powershell 跑 readback 脚本」这种用法，需另行决策（见 §6 决策点 2）。

---

## 4. 备份与回滚方案

**备份（改前必做）**：
1. `read C:\irs\bridge.js` 读回当前生产版本，落盘 VPS，记 SHA256。
2. 在 `C:\irs\` 下 `write` 一份 `bridge.js.bak-narrow-<时间戳>`（复制当前内容，不覆盖运行中的 bridge.js）。
3. `C:\irs` 现已有 `bridge.js.bak-stage29fg-*` 多份，沿用该命名惯例。

**回滚**：
1. `write C:\irs\bridge.js` 写回备份内容（桥的 write 走 `.part`→原子改名，旧 bridge 进程仍持有旧句柄，需重启才加载新内容）。
2. 经 `args` 或用户手工 `start.bat` 重启 bridge（重启会断开当前 HTTP 连接，属「结果不明」，须重启后 `args version` 探活确认）。
3. 回滚后跑 §5 回归清单确认恢复。

**风险提示**：bridge 重启导致 HTTP 断开是「结果不明」，不直接重放部署；先查回磁盘/监听者/回执，确认后才继续。见 windows-tunnel-bridge 技能「已授权 Windows 执行与会话保持」节。

---

## 5. 现有功能回归检查清单（实施后必跑）

| 项 | 命令/动作 | 期望 |
|---|---|---|
| PO 推送 | `write PO_Queue\Pending\*.xlsx` | 仍通（白名单内） |
| GR 推送 | `write GR_Queue\Pending\*.json` | 仍通 |
| read 白名单内 | `read C:\TJ_STAGE29\gr_date_rule_20261121.json` | 仍通 |
| read 白名单内文件级 | `read C:\irs\bridge.log` | 仍通 |
| read 白名单外 | `read C:\Users\Administrator\Desktop\其它文件` | **拒绝** |
| list 白名单内 | `list C:\Users\Administrator\Downloads` | 仍通 |
| list 白名单外 | `list C:\Windows\System32` | **拒绝** |
| args version | `args ["version"]`（ensure-connection.ps1 健康检查依赖） | 仍通 |
| args snapshot/find/list-windows/list-apps | 只读探针 | 仍通 |
| Junction 穿越 | 在 Pending 放 junction → write/read 穿越 | **拒绝** |

---

## 6. 需用户确认的决策点

1. **`C:\irs` 用文件级白名单**（只放 bridge.log/bridge.js/start.bat）还是整个目录？本方案取文件级（更小），若后续需读 `C:\irs` 下其它文件再追加。
2. **`launch` 何时开、白名单列哪些 exe**：档一禁 launch（最安全，只读探针不受影响）；档二需 `launch` 跑 PAD flow / post-save-readback.ps1 时再开，但「launch powershell 跑脚本」这种用法会被 LAUNCH_ALLOW 挡掉——如果业务确实需要，得单独给 `powershell.exe` + 限定脚本路径的窄白名单（禁 `-c`/`-EncodedCommand`）。请定：先上档一，还是档一+档二一起定。
3. **白名单路径是否有遗漏**：A.2 最后一条「其他经实际依赖盘点确认的 Auto PO/GR 必需路径」——本方案已列 PO_Queue/GR_Queue 目录级，若 Worker 还读别处（如 `C:\irs\DATA` 的导入格式探测文件 `irs-import-format-probe.txt`），需补充。

---

## 7. 下一步（待确认）

用户确认 §6 决策点后，我才：
1. 生成最终 patch（对 VPS 副本 `scripts/tunnel/bridge.js` 改，产出精确 diff 供审）。
2. 备份远端 bridge.js → 实施 write 替换 → 重启 → 跑 §5 回归。
3. 全程不 push、不碰其它 worktree、不断现有 PO/GR/Worker 通道。
