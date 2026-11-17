# STAGE29 — PAD 实际集成交接（给 ChatGPT 一次性整合用）

> 本文档从 V3 实际源码（`ea66155`）提取，作为 ChatGPT 整合「Windows PAD 原生 Goods Receive 流程」
> 的唯一权威交接。**只交接、不执行**：不建新订单、不重存历史 GRN、不改生产环境。
>
> 关键现状（务必先读）：**PAD 适配器目前是占位（placeholder），尚未连接真实 PAD/IRS**。
> `pad-adapter.mjs` 的 `isReady()` 恒返回 `false`，`saveEntry/commitSave/readBack` 都直接抛
> `PAD_NOT_CONNECTED`。Worker 因此在 PAD 未就绪时**不领取任务**（不 claim），只在账本记 `waiting_pad`。
> 本文档给出的是**要实现的契约**（Worker 侧已锁死，PAD 侧待你实现），不是已连通的现状。

---

## 一、V3 ZIP 与运行时必需文件

ZIP 位置：`/home/hermes/projects/TJ-AI-Ops/artifacts/TJ_STAGE28C_GR_WORKER_V3.zip`
（sha256 `11fc2e85d251d27223ce91ff993c1cea9b2cdd6bbeb66ccf3f7ea4147fa21a49`，46,740 字节）
解压后顶层目录 `TJ_STAGE28C_GR_WORKER_V3/`，**保持相对结构**（Worker 依赖跨目录相对 import）。

运行时必需（缺一 Worker 起不来或算不出 SHA）：
- `scripts/windows/gr-worker/worker.mjs` —— 入口（装配 RPC/账本/PAD 适配器）
- `scripts/windows/gr-worker/worker-core.mjs` —— 七步状态机 + 回执验证 + 纯逻辑（**本轮 V3 核心**）
- `scripts/windows/gr-worker/pad-adapter.mjs` —— **PAD 三接口占位（你要改的正是这个文件）**
- `scripts/windows/gr-worker/ledger.mjs` —— JSONL 持久化状态机（task_id→最新状态+SHA+终态）
- `web/src/lib/core/receipt-core.js` + `web/src/lib/core/receipt-tasks.js` —— 离线 SHA canonical 纯核
  （worker-core 用 `../../../web/...` 相对路径 import，目录结构不能拆散）
- `scripts/tunnel/bridge.js` —— 覆盖 `C:\irs\bridge.js`（含 `GR_Queue\Pending` 写白名单）

部署辅助（非运行时必需，但建议保留）：`config.example.env`（复制为 `.env`）、`verify-deploy.ps1`、
`run-worker.bat` / `run-worker.ps1`。

参考/交叉校验（不部署到生产机）：`tests/gr-worker.test.mjs`、`tests/gr-ledger.test.mjs`、
`tests/helpers/gr-task-fixture.mjs`、`docs/handoffs/stage28c-rpc-receipt.md`。

---

## 二、PAD 三接口合同（Worker 侧契约，PAD 侧待实现）

Worker 对 PAD 的调用全部是 **同步 await**（在 `worker-core.mjs` 的 `processTask` 内），
三接口收到的第一个参数都是 `item.payload`（完整 task payload，见第三节样本）。

### 0) 就绪判断 `isReady(): boolean`
- `true` 仅在 `saveEntry` / `commitSave` / `readBack` 三者**都已实现且可连通**时才返回。
- `isConnected()`（环境开关 `TJ_GR_PAD_CONNECTED=true`）**不等于** `isReady()`。
- 只要三接口仍抛 `PAD_NOT_CONNECTED`，`isReady()` 必须返回 `false`（Worker 不 claim，账本记 `waiting_pad`，非终态）。
- 集成时把 `isReady()` 改为：探测 PAD 流程可达（如能 ping 通 subflow/能读回一个测试值）→ `true`。

### 1) `saveEntry(task) → Promise<draft>`　（未保存录入，草稿，不提交）
- 输入 `task` = `item.payload`。PAD 只读 `task.scope.lines`（本任务 PO 的切片），逐行录入 IRS
  Goods Receive 界面，**不点 Save**。
- `scope.lines[i]` 结构（见第三节）：
  `{ line_id, line_no, item_code, description, uom, unit_price, ordered_qty, accepted_qty, note, sources:[{po_header_id, po_id, po_line_id, ordered_qty, accepted_qty}] }`
- 返回 `draft`：
  ```json
  { "draft_id": "string",
    "lines": [ { "line_id": "<scope 同款 uuid>", "item_code": "...", "uom": "...",
                 "qty": "<accepted_qty 字符串>", "unit_price": "<字符串>",
                 "sources": [ { "po_line_id": "<uuid>", "accepted_qty": "<字符串>" } ] } ] }
  ```
- Worker 会跑 `reconcileDraft(payload, draft)` 逐行比对（**严格字符串相等**）：
  行数、`item_code`、`uom`、`unit_price`、`qty`(=`accepted_qty`)、`sources`(按 `po_line_id|accepted_qty` 排序后比较)。
  任一不一致 → `reconcile_failed`（非终态，不进入 Save Intent）。
- 失败/异常：**抛错** → Worker 记 `draft_failed`（非终态，可安全重试；此时未碰 DB 保存）。

### 2) `commitSave(task, draft) → Promise<result>`　（实际 Save 一次，只能一次）
- 输入：`task`（payload）+ `draft`（上一步返回值）。提交草稿、执行 IRS Save。
- 返回（三态，必须严格区分）：
  - 明确成功：`{ "saved": true, "irs_grn_no": "真实 GRN 号(可选)", "saved_at": "ISO 时间(可选)" }`
  - 明确失败：`{ "saved": false, "error": "原因" }`
  - 超时/断线/结果不明：**抛错**（Worker 转 `needs_review`，**绝不重试**——重复提交=重复过账）
- Worker 判据：`saveResult.saved !== true` → `needs_review`（终态）。
- 注意：`commitSave` 返回的 `irs_grn_no` 只是信息性；**权威 GRN 在 `readBack` 证据里核对**。

### 3) `readBack(task) → Promise<evidence>`　（保存后独立回查）
- 输入：`task`（payload）。真实读回 IRS 单据，逐行核对 GRN/数量/单价/来源分配，返回证据。
- Worker 先过 `verifyReadBackEvidence(readback)`（V3 新增，最小闸门）：
  1. `readback` 必须是非空对象；
  2. `readback.bridge_ok === true`（严格 JSON boolean，`"yes"`/`"true"` 一律不过）；
  3. `readback.irs_grn_no` 非空白 **或** `readback.evidence_ref`/`readback.source` 非空白（二者必有其一致）。
- 之后证据作为 `verified` 回执发给 DB，由 `tj_gr_verify_evidence` 做**逐项强比对**（下表）。

### 4) `readBack` 证据完整字段清单（DB `tj_gr_verify_evidence` 权威要求，逐项必过）
| 字段 | 要求 |
|---|---|
| `bridge_ok` | JSON boolean `true` |
| `irs_po_no` | `=== task.irs_po_no`（mapping 里的 IRS PO 号） |
| `irs_grn_no` | 非空白（真实 GRN 号） |
| `evidence_ref` 或 `source` | 非空白（回查证据来源，如截图/读回记录标识） |
| `saved_at` | 合法 timestamptz |
| `receive_date` | `=== approved_event_snapshot.receive_date` |
| `invoice_date` | `=== approved_event_snapshot.invoice_date` |
| `irs_invoice_no` | `=== (invoice_no 非空 ? invoice_no : delivery_order_no)`，或 mapping.irs_invoice_no |
| `supplier_code` | `=== snapshot.supplier_code` |
| `invoice_no` | `=== snapshot.invoice_no`（空白安全比较） |
| `delivery_order_no` | `=== snapshot.delivery_order_no`（空白安全比较） |
| `lines` | 数组、非空、**line_id 不得重复**、与 scope 行数/行号一致 |
| `lines[i].line_id` / `line_no` / `item_code` / `uom` | 与 scope 对应行一致 |
| `lines[i].qty` | `=== scope.lines[i].accepted_qty`（十进制精确比较，不是 Number 往返） |
| `lines[i].unit_price` | `=== scope.lines[i].unit_price` |
| `lines[i].sources`（或 `source_allocations`） | 数组，逐条 `po_line_id` + `accepted_qty` 与 scope.sources 完全一致（不多不少） |

readBack 证据示例（对应第三节「普通收货」样本）：
```json
{ "bridge_ok": true,
  "irs_po_no": "IRS-PO-1001",
  "irs_grn_no": "GRN-REAL-1001",
  "evidence_ref": "irs-readback-20261113T020000Z.png",
  "saved_at": "2026-11-13T02:00:00Z",
  "receive_date": "2026-11-13", "invoice_date": "2026-11-10",
  "irs_invoice_no": "INV-MOCK-1001", "supplier_code": "4000/A01",
  "invoice_no": "INV-MOCK-1001", "delivery_order_no": "DO-MOCK-1001",
  "lines": [ { "line_id": "a4000000-0000-4000-8000-000000000001", "line_no": 1,
                "item_code": "00101", "uom": "UNIT", "qty": "5", "unit_price": "2.5",
                "sources": [ { "po_line_id": "a2000000-0000-4000-8000-000000000001", "accepted_qty": "5" } ] } ] }
```

### 5) 调用顺序（七步状态机，`worker-core.mjs` 已锁死，不得改）
```
delivery → claim → draft(saveEntry + reconcileDraft) → save_intent(回报 save_attempted)
         → commit(commitSave) → saved(回报 saved) → verified(readBack + 回报 verified)
```
关键不变式：
- 实际 Save **之前**必须先回报 `save_attempted`（不可逆 Save Intent 持久化到 DB）。
- 没有 `commitSave.saved===true` 不回报 `saved`；没有真实 readBack 证据不回报 `verified`。
- 四个 RPC 回执（claim/save_attempted/saved/verified）都经 V3 校验函数，null/空/身份串位/SHA/阶段不符
  一律 fail-closed（见第五节错误码）。

---

## 三、真实 Task 数据样本（非敏感测试数据，SHA 为真实复算）

契约版本 `tj.gr.dispatch.v1`（信封）/ `tj.gr.v1`（任务）；`environment=preview`；`mock_only=true`（mock 出队）。
真实出队需 `mode=real` + `task.mock_only=false` + Worker 环境 `TJ_GR_ALLOW_REAL=true`（另需授权，本轮不开）。

### 普通收货（1 PO，1 行，1 来源）— 完整信封
`payload_sha256 = c615907fdab898c70a9b4fc3aa17183f86d0aed79e582826be9243424b868d0f`
`event_payload_sha256 = 7d1c7659f75c7f36a57ea1fbfb0f52f4a69bcf01e6b3404582187d3252974b4a`
```json
{ "schema": "tj.gr.dispatch.v1", "mode": "mock", "dispatched_at": "2026-11-16T00:00:00Z",
  "task": {
    "task_id": "a5000000-0000-4000-8000-000000000001",
    "request_id": "gr:a5000000-0000-4000-8000-000000000001",
    "receipt_event_id": "a3000000-0000-4000-8000-000000000001",
    "po_header_id": "a1000000-0000-4000-8000-000000000001",
    "payload_sha256": "c615907fdab898c70a9b4fc3aa17183f86d0aed79e582826be9243424b868d0f",
    "status": "ready",
    "payload": {
      "task": { "id": "a5000000-0000-4000-8000-000000000001", "type": "GOODS_RECEIVE",
        "schema": "tj.gr.v1", "environment": "preview", "mock_only": true, "event_revision": 1,
        "po_header_id": "a1000000-0000-4000-8000-000000000001", "po_id": "PO-MOCK-0001",
        "irs_po_no": "IRS-PO-1001" },
      "mapping": { "po_header_id": "a1000000-0000-4000-8000-000000000001",
        "po_id": "PO-MOCK-0001", "irs_po_no": "IRS-PO-1001",
        "irs_invoice_no": "INV-MOCK-1001", "evidence_sha256": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" },
      "event_payload_sha256": "7d1c7659f75c7f36a57ea1fbfb0f52f4a69bcf01e6b3404582187d3252974b4a",
      "approved_event_snapshot": {
        "id": "a3000000-0000-4000-8000-000000000001", "event_no": "GR-MOCK-0001", "revision": 1,
        "supplier_code": "4000/A01", "supplier_name": "AMFIX",
        "po_ids": ["a1000000-0000-4000-8000-000000000001"],
        "invoice_no": "INV-MOCK-1001", "delivery_order_no": "DO-MOCK-1001",
        "receive_date": "2026-11-13", "invoice_date": "2026-11-10",
        "checked_by": "Mock Checker", "approved_by": "00000000-0000-4000-8000-00000000aaaa",
        "approved_at": "2026-11-13T01:00:00Z", "allow_exceptions": false,
        "review_note": null, "note": null,
        "lines": [ { "id": "a4000000-0000-4000-8000-000000000001", "line_no": 1,
            "item_code": "00101", "description": "HINGE", "uom": "UNIT", "unit_price": "2.5",
            "ordered_qty": "5", "accepted_qty": "5", "note": null,
            "sources": [ { "po_header_id": "a1000000-0000-4000-8000-000000000001",
                "po_line_id": "a2000000-0000-4000-8000-000000000001",
                "ordered_qty": "5", "accepted_qty": "5" } ] } ],
        "payload_sha256": "7d1c7659f75c7f36a57ea1fbfb0f52f4a69bcf01e6b3404582187d3252974b4a" },
      "scope": { "po_header_id": "a1000000-0000-4000-8000-000000000001",
        "po_id": "PO-MOCK-0001",
        "lines": [ { "line_id": "a4000000-0000-4000-8000-000000000001", "line_no": 1,
            "item_code": "00101", "description": "HINGE", "uom": "UNIT", "unit_price": "2.5",
            "ordered_qty": "5", "accepted_qty": "5", "note": null,
            "sources": [ { "po_header_id": "a1000000-0000-4000-8000-000000000001",
                "po_id": "PO-MOCK-0001", "po_line_id": "a2000000-0000-4000-8000-000000000001",
                "ordered_qty": "5", "accepted_qty": "5" } ] } ] },
      "source_refs": [ { "receipt_line_id": "a4000000-0000-4000-8000-000000000001",
          "line_no": 1, "po_header_id": "a1000000-0000-4000-8000-000000000001",
          "po_id": "PO-MOCK-0001", "po_line_id": "a2000000-0000-4000-8000-000000000001",
          "item_code": "00101", "description": "HINGE", "uom": "UNIT", "unit_price": "2.5",
          "ordered_qty": "5", "accepted_qty": "5" } ] } } }
```

### 合并收货（1 事件含 2 个 PO；第 1 行数量拆分到两个 PO 行 = posting group；本样本是 PO B 的切片）
`payload_sha256 = 7ee241ed2d092b7ba00cafd54adcb790349095419f787de5039a28ef47a1dc22`
`event_payload_sha256 = f986db16582ec05d154640e8f86639eb9320cbef5f970d7c394c4362e5218e21`
```json
{ "schema": "tj.gr.dispatch.v1", "mode": "mock", "dispatched_at": "2026-11-16T00:00:00Z",
  "task": {
    "task_id": "b5000000-0000-4000-8000-000000000002",
    "request_id": "gr:b5000000-0000-4000-8000-000000000002",
    "receipt_event_id": "b3000000-0000-4000-8000-000000000001",
    "po_header_id": "b1000000-0000-4000-8000-000000000002",
    "payload_sha256": "7ee241ed2d092b7ba00cafd54adcb790349095419f787de5039a28ef47a1dc22",
    "status": "ready",
    "payload": {
      "task": { "id": "b5000000-0000-4000-8000-000000000002", "type": "GOODS_RECEIVE",
        "schema": "tj.gr.v1", "environment": "preview", "mock_only": true, "event_revision": 1,
        "po_header_id": "b1000000-0000-4000-8000-000000000002", "po_id": "PO-MOCK-0002",
        "irs_po_no": "IRS-PO-2002" },
      "mapping": { "po_header_id": "b1000000-0000-4000-8000-000000000002",
        "po_id": "PO-MOCK-0002", "irs_po_no": "IRS-PO-2002",
        "irs_invoice_no": "INV-MOCK-2001", "evidence_sha256": "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff" },
      "event_payload_sha256": "f986db16582ec05d154640e8f86639eb9320cbef5f970d7c394c4362e5218e21",
      "approved_event_snapshot": {
        "id": "b3000000-0000-4000-8000-000000000001", "event_no": "GR-MOCK-0002", "revision": 1,
        "supplier_code": "4000/A02", "supplier_name": "ACME",
        "po_ids": ["b1000000-0000-4000-8000-000000000002", "c1000000-0000-4000-8000-000000000003"],
        "invoice_no": "INV-MOCK-2001", "delivery_order_no": "DO-MOCK-2001",
        "receive_date": "2026-11-14", "invoice_date": "2026-11-11",
        "checked_by": "Mock Checker", "approved_by": "00000000-0000-4000-8000-00000000bbbb",
        "approved_at": "2026-11-14T01:00:00Z", "allow_exceptions": false,
        "review_note": null, "note": null,
        "lines": [
          { "id": "b4000000-0000-4000-8000-000000000001", "line_no": 1, "item_code": "00202",
            "description": "BRACKET", "uom": "UNIT", "unit_price": "1.8", "ordered_qty": "10",
            "accepted_qty": "10", "note": null,
            "sources": [
              { "po_header_id": "b1000000-0000-4000-8000-000000000002",
                "po_line_id": "b2000000-0000-4000-8000-000000000002", "ordered_qty": "4", "accepted_qty": "4" },
              { "po_header_id": "c1000000-0000-4000-8000-000000000003",
                "po_line_id": "c2000000-0000-4000-8000-000000000003", "ordered_qty": "6", "accepted_qty": "6" } ] },
          { "id": "c4000000-0000-4000-8000-000000000001", "line_no": 2, "item_code": "00303",
            "description": "SCREW", "uom": "BOX", "unit_price": "0.9", "ordered_qty": "20",
            "accepted_qty": "20", "note": null,
            "sources": [
              { "po_header_id": "b1000000-0000-4000-8000-000000000002",
                "po_line_id": "b2000000-0000-4000-8000-000000000002", "ordered_qty": "20", "accepted_qty": "20" } ] } ],
        "payload_sha256": "f986db16582ec05d154640e8f86639eb9320cbef5f970d7c394c4362e5218e21" },
      "scope": { "po_header_id": "b1000000-0000-4000-8000-000000000002",
        "po_id": "PO-MOCK-0002",
        "lines": [
          { "line_id": "b4000000-0000-4000-8000-000000000001", "line_no": 1, "item_code": "00202",
            "description": "BRACKET", "uom": "UNIT", "unit_price": "1.8", "ordered_qty": "4",
            "accepted_qty": "4", "note": null,
            "sources": [ { "po_header_id": "b1000000-0000-4000-8000-000000000002",
                "po_id": "PO-MOCK-0002", "po_line_id": "b2000000-0000-4000-8000-000000000002",
                "ordered_qty": "4", "accepted_qty": "4" } ] },
          { "line_id": "c4000000-0000-4000-8000-000000000001", "line_no": 2, "item_code": "00303",
            "description": "SCREW", "uom": "BOX", "unit_price": "0.9", "ordered_qty": "20",
            "accepted_qty": "20", "note": null,
            "sources": [ { "po_header_id": "b1000000-0000-4000-8000-000000000002",
                "po_id": "PO-MOCK-0002", "po_line_id": "b2000000-0000-4000-8000-000000000002",
                "ordered_qty": "20", "accepted_qty": "20" } ] } ] },
      "source_refs": [
        { "receipt_line_id": "b4000000-0000-4000-8000-000000000001", "line_no": 1,
          "po_header_id": "b1000000-0000-4000-8000-000000000002", "po_id": "PO-MOCK-0002",
          "po_line_id": "b2000000-0000-4000-8000-000000000002", "item_code": "00202",
          "description": "BRACKET", "uom": "UNIT", "unit_price": "1.8", "ordered_qty": "4", "accepted_qty": "4" },
        { "receipt_line_id": "c4000000-0000-4000-8000-000000000001", "line_no": 2,
          "po_header_id": "b1000000-0000-4000-8000-000000000002", "po_id": "PO-MOCK-0002",
          "po_line_id": "b2000000-0000-4000-8000-000000000002", "item_code": "00303",
          "description": "SCREW", "uom": "BOX", "unit_price": "0.9", "ordered_qty": "20", "accepted_qty": "20" } ] } } }
```

> 说明：合并收货 = 一个事件多 PO，**每个 PO 各一个 task**（`scope` = 该 PO 的切片，`source_refs` 只含该 PO 的来源）。
> 上面的「合并」样本是 PO B 那个 task；PO C 会是另一个独立 task（`scope.po_header_id=c1...`）。
> `approved_event_snapshot.lines` 保留**全部行**与**全部来源**（含跨 PO 的 posting group 拆分），
> 而 `scope.lines` 只保留本 PO 的切片与来源。

---

## 四、Windows 调用协议（Node Worker ↔ PAD Subflow）

### 现状（务必如实标记）
- `pad-adapter.mjs` 是**占位实现**：三接口都 `throw new Error('PAD_NOT_CONNECTED: ...')`，`isReady()` 恒 `false`。
- **目前没有** Node 调 PAD subflow、传 Task、取回结果的任何机制——这部分由你（ChatGPT）设计实现。
- 仓库里唯一的跨进程先例是 `bridge.js` 的 `args` 命令：它执行 `agent-desktop.cmd` 并回传 stdout（Auto-PO snapshot 用），
  但**GR 流程尚未接它**，不要假设 GR 已经能用它驱动 PAD。

### 要实现的最小契约（Worker 侧已固定，你只需在 adapter 内实现三函数）
1. `saveEntry(task)`：把 `task.scope.lines` 传给 PAD subflow → PAD 录入草稿 → 返回 draft（含逐行镜像）。
2. `commitSave(task, draft)`：把 draft 提交给 PAD subflow → PAD 点 Save → 返回三态结果（见第二节）。
3. `readBack(task)`：PAD subflow 读回 IRS 单据 → 返回 evidence（逐行核对）。

### 跨进程/超时/异常处理约定（必须遵守，否则破坏状态机）
- `commitSave` 结果不明（超时/断线/无法确认是否已落账）→ **抛错**，Worker 转 `needs_review`，**绝不重试**。
  PAD subflow 若用 `bridge.js` 的 `args` 通道，注意 bridge 的 exec 超时是 **120s**、`maxBuffer 200MB`；
  超过 120s 会被 kill 且 `ok:false`——此时必须判定为「结果不明」→ 抛错，不能当明确失败或成功。
- `saveEntry`/`readBack` 失败可抛错 → 分别转 `draft_failed`（非终态，可重试）/ `needs_review`（终态）。
- 区分「明确失败」（`saved:false`）与「结果不明」（抛错）：只有前者是确定性失败，后者绝不自动重试。
- Worker 的 `TJ_GR_RPC_TIMEOUT_MS`（默认 30000ms）**只作用于 Supabase RPC**（claim/save_attempted/saved/verified），
  不作用于 PAD；PAD 的超时由你的 adapter 内部自行实现（建议独立、显式超时，超时即抛错）。

---

## 五、错误码速查（`worker-core.mjs` / `pad-adapter.mjs`）

WorkerError code（抛错码）：
- 信封/契约：`GR_WORKER_INVALID` / `GR_WORKER_SCHEMA` / `GR_WORKER_MODE` / `GR_WORKER_TASK_ID` /
  `GR_WORKER_ENV` / `GR_WORKER_MOCK` / `GR_WORKER_TYPE` / `GR_WORKER_HASH` / `GR_WORKER_PAYLOAD` /
  `GR_WORKER_HASH_MISMATCH` / `GR_WORKER_EVENT_HASH_MISMATCH`
- RPC 回执验证（V3）：`GR_RPC_EMPTY`（null/空/缺明确业务接受）/ `GR_RPC_TASK_MISMATCH` /
  `GR_RPC_EVENT_MISMATCH` / `GR_RPC_SHA_MISMATCH` / `GR_RPC_STATE_MISMATCH`
- RPC 传输：`GR_RPC_TIMEOUT` / `GR_RPC_AUTH` / `GR_RPC_REJECTED` / `GR_RPC_ERROR`
- readBack 证据（V3）：`GR_READBACK_EMPTY` / `GR_READBACK_BRIDGE` / `GR_READBACK_EVIDENCE`
- PAD 占位：`PAD_NOT_CONNECTED`

终态集合（不再自动重试）：`verified` / `needs_review` / `duplicate_skipped` / `sha_conflict` / `claim_rejected`
非终态（可安全重试，因为尚未实际保存）：`waiting_pad` / `claim_leased` / `claim_rpc_error` / `draft_failed` / `reconcile_failed`

---

## 六、Bridge 部署接口（无凭据）

### 配置项（`config.example.env` → 本机 `.env`；不含真实值）
```
TJ_SUPABASE_URL=          # Supabase 连接（tj_preview 隔离 schema）
TJ_SUPABASE_ANON_KEY=
TJ_GR_EXECUTOR_EMAIL=     # executor 成员 Supabase Auth 登录（claim/result 身份）
TJ_GR_EXECUTOR_PASSWORD=
TJ_GR_QUEUE_DIR=C:\Users\Administrator\Desktop\operation\GR_Queue
TJ_GR_LEDGER_FILE=C:\Users\Administrator\Desktop\operation\GR_Queue\ledger.jsonl
TJ_GR_POLL_MS=5000
TJ_GR_PAD_CONNECTED=false   # 只表「已配置 PAD」，不等于真实就绪（isReady 决定）
TJ_GR_ALLOW_REAL=false      # 真实出队授权前保持 false
TJ_GR_RPC_TIMEOUT_MS=30000
```

### GR Queue 路径（Worker 自动创建子目录）
```
C:\Users\Administrator\Desktop\operation\GR_Queue\
  Pending\       # 待处理（dispatcher 经 bridge 写入 task-<task_id>.json）
  Processing\    # 处理中（崩溃恢复时放回 Pending）
  Done\          # 终态 verified / duplicate_skipped
  Failed\        # 信封/契约/SHA 校验失败（保留现场）
  NeedsReview\   # needs_review / sha_conflict / claim_rejected
  ledger.jsonl   # JSONL 状态机账本
```
bridge.js 写白名单只含 `PO_Queue\Pending` 与 `GR_Queue\Pending`（只写 Pending，其余由 Worker 本地管理）。

### Worker 启动入口
```
# 单轮（推荐先用这个验证；输出含 "worker_version":"3" 即 V3 已部署）
node scripts\windows\gr-worker\worker.mjs --once
# 或双击/命令行 run-worker.bat --once   /   powershell -File run-worker.ps1 -Once
# 常驻轮询（本轮不启用、不开自启，待授权后再用 --loop）
node worker.mjs --loop
```

### Bridge 备份 / 替换 / 回滚（不涉及凭据）
1. 只读检查：`powershell -ExecutionPolicy Bypass -File scripts\windows\gr-worker\verify-deploy.ps1`
2. 备份：`copy C:\irs\bridge.js C:\irs\bridge.js.bak-<日期>`
3. 确认启动入口：查 `C:\irs\bridge.log` 末尾 `STARTED v3.1` 与拉起方式（计划任务 / `start bridge.js` / SSH 会话 `node bridge.js`），替换前先停旧进程
4. 替换：用 ZIP 内 `scripts\tunnel\bridge.js` 覆盖 `C:\irs\bridge.js`（含 `GR_Queue\Pending` 白名单）
5. 重启：用原方式拉起，`bridge.log` 出现 `STARTED`
6. 验证 GR Queue 通：从 VPS 跑 dispatcher 或手动 `write` 一个 `GR_Queue\Pending\task-*.json`，Windows 侧 `list` 能读到；确认 `PO_Queue\Pending` 旧 Auto-PO 流程不受影响
7. 失败回滚：停 bridge，`copy /Y C:\irs\bridge.js.bak-<日期> C:\irs\bridge.js`，重启旧 bridge，PO 流程恢复

---

## 七、给 ChatGPT 的最小开工清单（避免重复）
1. 只改 `pad-adapter.mjs` 实现 `saveEntry` / `commitSave` / `readBack` + 把 `isReady()` 改为真实就绪探测；
   **不要**改 `worker-core.mjs` 的七步顺序、`reconcileDraft`、`verify*Receipt`、`verifyReadBackEvidence`。
2. 数量/单价一律按**十进制字符串**处理（不用 Number 往返），否则 SHA 与 `qty/unit_price` 比对会失真。
3. 读回证据按第二节表格逐字段对齐 `approved_event_snapshot`；`lines` 用 `line_id` 对齐 scope、来源用 `po_line_id`+`accepted_qty` 对齐。
4. 用第三节两份样本做 PAD 自测的输入与期望值；真实数据只读、不重存历史 GRN。
5. 真实验证前保持 `TJ_GR_ALLOW_REAL=false` 与 `mock_only=true`；转真实出队需单独授权并显式 `mock_only=false`。
