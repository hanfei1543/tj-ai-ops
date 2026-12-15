# 登记收货「打印 barcode 张数」— 网站 + 数据库 + 任务数据（IRS/PAD 机器人段未做）

状态：代码与迁移已在 worktree 分支 `feature/barcode-print-qty` 本地提交；迁移**未对线上应用**，未 push、未部署。

## 数据路径

店员在「登记收货」每行填「打印 barcode 张数」（空=0=不打印，上限 9999）
→ `buildReceiptSavePayload` 每行 `print_barcode_qty`（整数）→ RPC `tj_gr_api('receipt_save')` → `tj_gr_receipt_save`
校验并写 `tj_gr_receipt_lines.print_barcode_qty` → `receipt_get`（`tj_gr_event_json`）每行返回，详情页显示
→ release 时 `tj_gr_task_payload` 调 `tj_gr_task_print_barcode` 生成 payload 顶层键 `print_barcode`
→ outbox → VPS 派单器 → Windows 队列 → worker → PAD 请求文件。

payload 形状（仅当本任务范围内有行 > 0 才出现；全 0 / 旧任务 = 没有该键 = 不打印）：

```json
"print_barcode": { "schema": "tj.gr.print_barcode.v1", "total": 2,
  "lines": [ { "line_id": "<收货行 uuid，同 scope.lines[].line_id>", "line_no": 1, "item_code": "…", "print_qty": 2 } ] }
```

机器人那段接手时：按 `print_barcode.lines[].line_id`（或 item_code）对应 IRS GRN 行，只打 `print_qty` 张；没有该键 = 不点 Print Barcode。

## 为什么对现役 worker / PAD 透明

- `payload_sha256`：SQL `tj_gr_task_canonical` 与 JS `canonicalTaskPayloadFromPayload`（派单器、worker-core 共用）都是**逐键白名单**拼接，未列出的键不参与哈希；`print_barcode` 是顶层新键，不在白名单 → 哈希不变。
- `event_payload_sha256` / `approved_event_snapshot` 不动。
- PAD 只按固定路径取 `payload.task.* / payload.mapping.* / payload.scope.lines[]`，不读也不拒绝额外顶层键（Windows 在位 worker 把整份 payload 原样写进 IPC 请求；PAD 流程本身的 JSON 解析未真机验证，见报告）。
- 张数**不放进 scope.lines**：`tj_gr_verify_evidence` 第 8 步用 `tj_gr_task_scope` 重算并与存值 `is distinct from` 比较，scope 一旦多键，所有旧任务都会重算不一致。

## 上线顺序

1. 应用迁移 `supabase/migrations/20261215_gr_print_barcode_qty.sql`（幂等，可重复执行）。
2. （同分支另一功能）应用 `20261215b_gr_price_review.sql`，它以本迁移后的 `tj_gr_event_json` 为底，必须在本迁移之后；见 `docs/handoffs/price-review.md`。
3. 再部署新前端。（反过来：新前端传的张数会被旧库忽略。）
4. 不需要重启/重新部署 Windows worker、PAD、派单器。

## 注意

- 迁移基于 2026-12-15 读回的**线上**函数定义增量修改（仓库 origin/main 缺 20261203_* 合并单迁移，线上已有）。应用前如线上函数又变了，先重新读回再比对。
- 已释放/已出任务的收货事件不能再编辑（`tj_gr_receipt_save` 既有规则），所以张数在 release 之后不会变；已经生成的旧任务不会补张数。
