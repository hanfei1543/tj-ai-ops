# Stage30 — GR（收货）分支：真实实现所在版本 + 移植配方

## 结论（真机取证 2026-11-27）

- **GR 分支不是"没实现"，而是实现留在兄弟 flow `STAGE30_UNIFIED_IMPORT_V2` 里**：
  `Main` 已双向接线（prepare/complete + `CALL STAGE30_GRN_ENTRY` / `CALL STAGE30_GRN_COMMIT`），
  `STAGE30_GRN_ENTRY` 576 动作（含 draft+evidence、`receive_date` 拆日/月/年、`Goods Received` 导航）、
  `STAGE30_GRN_COMMIT` 189 动作（F8 一次 → Return 一次 → 判 Qty row 消失）。
- **V3 是回退版**：`Main` 的 `commitSave` 分支只写 `{"kind":"commit_failclosed"}`、**没有** `CALL STAGE30_GRN_COMMIT`，
  flow 里**根本没有** GRN_COMMIT 子流程；`STAGE30_GRN_ENTRY` 是旧桩（result.json 只写
  `{schema,kind,channel,action,request_id,task_id,reason}`，SAVE_ALLOWED=False）。
  这正是 worker 收到的 `{kind:business_gate_closed, reason:business_gate_closed_default_off}` 的来源
  ——回执出自 **GRN_ENTRY 内部桩**，不是 Main 的分发分支。
- helper 的 `caps` 只写心跳展示，**不参与**业务放行；单开 caps 不会让 GR 跑起来（实测对照）。

## 文件

| 文件 | 字节 | sha256 | 来源 |
|---|---|---|---|
| `STAGE30_GRN_ENTRY_V2.body.txt` | 33691 | `83d7cb96…84a97` | V2 `script.robin` 的 `FUNCTION STAGE30_GRN_ENTRY` 体，去 4 空格基准缩进 |
| `STAGE30_GRN_COMMIT_V2.body.txt` | 9886 | `caae517b…246dc` | V2 `FUNCTION STAGE30_GRN_COMMIT` 体，同上 |
| `STAGE30_MAIN_V3_GR_WIRED.body.txt` | 9059 | `bca83ffd…33719f7` | V3 `Main` 体（104 动作）把 `commitSave` 桩换成 `SET G_RequestJson/G_GrSessionDir/G_SessionDir + CALL STAGE30_GRN_COMMIT`（106 动作） |

以上是 PAD 原生文本格式（反斜杠按 PAD 序列化为 `\\`，粘贴前不要再转义一次）。

## 移植到 V3 的步骤

1. 停止 V3 的 Main 循环（Designer 工具栏 Stop），避免边改边跑。
2. `STAGE30_GRN_ENTRY`：进入子流程 tab → 动作列表 Ctrl+A → Ctrl+X → 剪贴板设为
   `STAGE30_GRN_ENTRY_V2.body.txt` → Ctrl+V → 等 15s → Ctrl+S。
3. 新建子流程 `STAGE30_GRN_COMMIT`（Subflows → 新建），粘 `STAGE30_GRN_COMMIT_V2.body.txt`。
4. `Main`：Ctrl+A → Ctrl+X → 粘 `STAGE30_MAIN_V3_GR_WIRED.body.txt` → Ctrl+S。
5. 保存后关闭 Designer 再重开（磁盘真值），确认 7 子流程、0 错误、Main 含 `CALL STAGE30_GRN_COMMIT`。

## 桥侧限制（本次踩到）

- 剪贴板只能经 `clip_set <白名单内文件路径>` 设置（传字符串会报 `source file not in whitelist`）。
- PAD Designer 的 `listbox:Actions` 经 UIA 点击返回 `Target is not actionable: supported_action`（无 Invoke 模式，headless 拒绝物理点击）；
  切到某个已有子流程 tab 后 Ctrl+A/Ctrl+X/Ctrl+V 会落在该 tab 的动作列表（本次 GRN_ENTRY 就是这样替换成功的，
  Errors list (0) 且"Search inside the flow"命中 1 次）；但**新建子流程**的空列表拿不到焦点，Ctrl+V 不落地（搜索 0 命中）。
- **持久化真相**：本次在 V3 Designer 里改完（GRN_ENTRY 已换体、新建了空 STAGE30_GRN_COMMIT），
  `Ctrl+S` 后关闭 Designer，再核 `Designer\Temp` / `Console\Workspace` / `Console\Scripts` 均无 V3 新内容 ——
  V3 仍是旧的 stub（`Designer\Temp` 只剩 V2 的 97139B 工作副本）。**结论：这版 PAD 的 V3 改动没有落盘，
  必须在 Designer 里确认 Save 真正生效（重开复核 7 子流程 / 0 错误 / Main 含 `CALL STAGE30_GRN_COMMIT`）才算完成。**
  flow 的持久化存储不在 `%LOCALAPPDATA%\Microsoft\Power Automate Desktop` 下的 Workspace/Scripts，别按文件级手术去改。

