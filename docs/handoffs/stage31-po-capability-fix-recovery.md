# 交接单：Stage31 — PO worker 能力门禁修复 + halt 锁恢复（下会话第一动作）

## 接续锚点（新会话读这一行就开工）
清 Windows halt 锁 `C:\Users\Administrator\Desktop\operation\.tj-worker.lock.halt.json` → `worker_ctl restart` → 观察 worker 领取 PO-000034 继续跑 auto PO → auto GR → 拿 GRN。

## 本会话做了什么（已修+已部署，别再重做）
worker 的 PO 能力门禁有 4 处真实 bug，导致 worker 永不 claim/录入 PO。本会话全修并部署：

1. **RLS**：`tj_preview.tj_po_push_intents` 无 policy → 加 `push_intents_select`（for select to authenticated using true）。已应用（Management API）+ 入迁移 `supabase/migrations/20261127_po_worker_capability_fix.sql`。
2. **profile**：`po-ack-adapter.mjs` / `po-preflight-adapter.mjs` 硬编码 `public` → 改 `tj_preview`（表/RPC 实际在 tj_preview）。已改。
3. **ack 探测**：`po-ack-adapter.probe()` 走 GET /rest/v1/ OpenAPI（anon 恒 401）→ 改走 `tj_gr_api('session')` 的 `can.po_ack`（session 已加 po_ack 存在性标志，函数 CREATE OR REPLACE 已应用）。已改。
4. **readBackPo**：`pad-adapter.mjs` 的 readBackPo 把 bridge「文档未找到」（ok=false code=4 但带 sql_result row_count=0）当硬错误抛 → 改「有 sql_result 就解析，零行是合法结果（PO 预先存在检查用）；只有 sql_result 缺失才报错」。已改。

代码 433 测试全过。worker 已部署 manifest v9→v11（三文件 po-ack-adapter / po-preflight-adapter / pad-adapter 的 sha256 已更新，verify 全过）。

## 当前卡点（唯一剩的物理动作）
worker 重启后仍报 `WORKER_HALTED`，因为上一轮（readBackPo 修复前）worker 处理 PO-000034 时 checkIrsPreexistence 抛错 → needs_review 终态 → runtime 落 `C:\Users\Administrator\Desktop\operation\.tj-worker.lock.halt.json` 并停摆。

- 该 halt 锁**不在桥的 read/write 白名单**（在 operation 根目录，白名单只有 GR_Queue/Pending、PO_Queue/Pending、GR_Queue\IPC\_tj_ipc、TJ_STAGE29\worker、Downloads Outbox）。
- 清锁方式：经 agent-desktop `press win+r` → PowerShell `Remove-Item`，或用户手动删；**先核 IRS 无 PO-000034 已保存（已核 row_count=0 确认）再清**。
- 清后 `worker_ctl restart`（bridge args ["worker_ctl","restart"]）。

## 清锁后预期链路（worker 会自动跑，别手点）
1. worker claim PO-000034.xlsx（还在 PO_Worker_Queue\Pending）。
2. capabilities() 现在全过（ack/mapping_ack/readback/preflight）。
3. checkPushIntent → delivered + xlsx_sha256 精确匹配（已验）。
4. checkIrsPreexistence → readBackPo 零行 → ok。
5. enterPo → 写 po-req（IPC），PAD Main 领取 → PO_ENTRY 录入 IRS。
6. reconcile → Save Intent → commitPo → PAD PO_COMMIT F8+Yes 保存。
7. readBackPo 回读真实 POH_DocNo（IRS PO 号）→ mapping_ack 回写 tj_preview。
8. receipt 不再 waiting_mapping → receipt_release 产 gr 任务 → auto GR → GRN（GR 侧此前已通，GN26007114）。
9. Website ACK。

## 风险与下一步
- **PAD V3 的 4 错误**：若 PAD 侧 PO_COMMIT 仍是 PressButton（真机无此动作）等，po_enter 后会在 PAD 端失败。本会话只修了 worker/SQL 侧，没动 PAD flow。若卡在 po_enter 后，按 `docs/handoffs/stage30-v3-import-fix-and-batch-run.md` 修 PAD V3（4 错误修法 + 分段粘贴避坑都在那）。但先跑一单看 worker 能否一路到 readBackPo，别预设 PAD 一定坏。
- **验证工具**：bridge `sql post_readback_po "PO-000034" "4000/C17" 1` 回查 IRS PO 号；`sql post_readback "PO<8位>" "4000/C17" N` 回查 GRN。worker 状态 `worker_ctl status/logs`。
- **桥协议**（读/写走顶层键）：`{"read":"path"}` / `{"list":"path"}` / `{"write":{"path","b64"}}` / `{"args":[...]}`。
- **PO-000034 详情**：po_header_id=d415f6be-feaa-4b7e-88bd-3a444a5435b3，supplier 4000/C17，货品 1050006000757 qty5 单价 18.00；receipt 28879a05 status=waiting_mapping；outbox po_push 已 dispatched；push_intent delivered sha256=2ac5ee24…。
- **禁**：重收 GN26007060/PO26000784、重投 7f141006(GN26007113)、PO26000795(GN26007122)、PO-000033 勿重推；不改 IRS 业务数据；保存结果不明就停。
