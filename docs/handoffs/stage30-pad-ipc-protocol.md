# Stage30 PAD 双向 IPC 协议（MANUAL 模式）

> Worker 侧已实现（pad-adapter.mjs）。本文档是 PAD Main flow 侧的契约，构建 PAD Main 时照此实现。

## 目录结构

```
C:\Users\Administrator\Desktop\operation\GR_Queue\IPC\
  heartbeat.json         # PAD Main flow 心跳（每次循环刷新）
  req\                   # Worker → PAD 请求
    req-<request_id>.json
  resp\                  # PAD → Worker 响应
    resp-<request_id>.json
```

## 心跳（isReady 依据）

PAD Main flow 每次循环写：
```json
{ "schema": "tj.gr.pad_ipc.heartbeat.v1", "updated_at": "2026-11-22T15:00:00Z" }
```
Worker `isReady()` = 心跳存在且年龄 < `TJ_GR_PAD_HEARTBEAT_MAX_AGE_MS`（默认 5 分钟）。
PAD 未 Run（无心跳）→ Worker 不 claim，任务留 Pending，不污染 DB。

## 请求（Worker → PAD）

```json
{
  "schema": "tj.gr.pad_ipc.v1",
  "request_id": "<uuid>",
  "task_id": "<uuid>",
  "action": "saveEntry | commitSave",
  "payload": { "...完整 task payload，含 scope.lines / mapping / approved_event_snapshot..." },
  "draft": { "...仅 commitSave 带；saveEntry 的返回值..." },
  "created_at": "ISO"
}
```

## 响应（PAD → Worker）

```json
{ "request_id": "<uuid>", "ok": true, "result": { ... } }
{ "request_id": "<uuid>", "ok": false, "error": "..." }
```

## PAD Main flow 行为（循环骨架）

```
loop:
  1. 写 heartbeat.json（updated_at = 现在）
  2. 列 req\ 目录，找 req-*.json（按文件名排序取第一个）
  3. 无 req → 记 idle 次数，连续 idle ≥ N（如 15 分钟）→ 退出；否则 sleep 2s 继续
  4. 有 req：
     a. 读 req JSON，取 request_id / action / payload / draft
     b. 检查 resp\<request_id>.json 是否已存在 → 已存在则跳过（防重复处理），删 req 继续
     c. 按 action 执行子流程（见下），得到 result 或 error
     d. 原子写 resp\<request_id>.json（先 .part 再改名）
     e. 删 req 文件
     f. 回到 loop
```

## 子流程

### saveEntry（未保存录入，不 Save）
按 payload.scope.lines 录入 IRS Goods Receive：
- F6 开 PO 列表 → 搜索 PO（payload.mapping.irs_po_no）→ 关列表(btnOK arm) → 点 >>(sbAddAll) 带入明细
- 写 Invoice 号（payload.approved_event_snapshot.invoice_no，即 TEST-INV-xxx 逻辑）
- **不点 Save**（不 press f8）
- 返回 draft：
```json
{ "draft_id": "<uuid 或 request_id 派生>",
  "lines": [ { "line_id": "<scope 同款>", "item_code": "...", "uom": "...",
               "qty": "<accepted_qty 字符串>", "unit_price": "<字符串>",
               "sources": [ { "po_line_id": "...", "accepted_qty": "..." } ] } ] }
```
draft.lines 必须逐行镜像 scope.lines（Worker reconcileDraft 严格比对）。

### commitSave（实际 Save 一次）
- press f8 一次 → Confirm「Save Goods Receive?」点 Yes 一次
- 明确成功 → `{ "saved": true, "saved_at": "ISO" }`
- 明确失败（弹错/确认框未出现）→ `{ "saved": false, "error": "..." }`
- 结果不明（超时/界面无法确认）→ 不要写 resp，让 Worker 超时转 needs_review（绝不重试）

### readBack
**不在 PAD 侧实现**——Worker 直接经 bridge 受控 sql post_readback 通道独立回查，不经过 IPC。

## 超时 / 恢复

- Worker 写 req 后轮询 resp，超时 `TJ_GR_PAD_REQUEST_TIMEOUT_MS`（默认 120s）→ 抛错。
  - saveEntry 超时 → draft_failed（非终态，可重试，未碰 Save）。
  - commitSave 超时 → needs_review（终态，绝不重试，防重复过账）。
- PAD 崩溃（flow 中断）：req 残留，Worker 超时；PAD 重启后若 resp 已存在则跳过重复处理。
- Worker 崩溃：resp 残留，Worker 下次启动时清理过期 resp（pad-adapter 读后即删 + 启动清理）。

## 死锁避免

Worker 与 PAD 只经文件系统异步交互，从不互相同步等待：
- Worker 写 req 后「轮询 + 超时」，不阻塞 PAD。
- PAD 循环「读 req → 执行 → 写 resp → 删 req」，不等 Worker 确认。
- Worker 串行处理（同一时刻一个任务在飞），PAD 串行响应（一次一个 req），天然单执行器。
