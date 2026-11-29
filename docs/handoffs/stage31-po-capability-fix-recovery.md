# 交接单：Stage31 — PO worker 能力门禁修复 + halt 锁恢复（下会话第一动作）

## 最新进展（2026-11-29 21:39 UTC 核实后刷新，以此段为当前焦点）
- 核实依据：git log 3d34170..HEAD + 项目 SOT ## 1/[机器铁证] 行。
- 本交接单 4 个 worker/SQL bug 修复早已生效：PO 段真机已连续通过，PO-000061→PO26000815 入库+网站 ACK（receipt 3b37730f）闭环；PO-000060 为门禁失配 fail-closed（seq3513 needs_review 终态，勿重投）。
- 新增隐患已修：worker.mjs --loop 进程级单实例锁（worker.loop.lock，O_EXCL+PID 存活判定），部署 sha 026802fb，真机第二实例被 WORKER_LOCKED 拒绝；今后只用单一入口起 worker。
- 当前断点移到 PAD/GRN 侧：GRN_COMMIT fix5（204 动作，sha c0a23a8c，已在 Outbox）未粘进 V3；Designer 动作列表聚焦失败（option/listbox click 全 False、Ctrl+A 不产生 Selected actions），Main 停在 Stopped。
- 下一步第一步：重跑 Main → 解决 Designer 列表聚焦 → 粘 grn_commit_fix5 → Ctrl+S 确认 204 → 用户网站放行 PO-000061 收货跑 GR 段。

## 目标及完成标准
清 Windows halt 锁后重启 worker，让 worker 领取 PO-000034 一路跑通 auto PO → auto GR，拿到 GRN。验收标准 = 连续批量（一次推 3 张 PO 依次过账拿 3 GRN，不只 1 张）。

## 已定结论与理由
worker 的 PO 能力门禁有 4 处真实 bug（已全修+部署，别再重做）：
1. RLS：`tj_preview.tj_po_push_intents` 无 policy → 加 `push_intents_select`（for select to authenticated using true）。已应用（Management API）+ 入迁移 `supabase/migrations/20261127_po_worker_capability_fix.sql`。
2. profile：`po-ack-adapter.mjs` / `po-preflight-adapter.mjs` 硬编码 `public` → 改 `tj_preview`（表/RPC 实际在 tj_preview）。
3. ack 探测：`po-ack-adapter.probe()` 走 GET /rest/v1/ OpenAPI（anon 恒 401）→ 改走 `tj_gr_api('session')` 的 `can.po_ack`（session 已加 po_ack 存在性标志，函数 CREATE OR REPLACE 已应用）。
4. readBackPo：`pad-adapter.mjs` 把 bridge「文档未找到」（ok=false code=4 但带 sql_result row_count=0）当硬错误抛 → 改「有 sql_result 就解析，零行是合法结果（PO 预先存在检查用）；只有 sql_result 缺失才报错」。
代码 433 测试全过，worker 已部署 manifest v9→v11（三文件 po-ack-adapter / po-preflight-adapter / pad-adapter 的 sha256 已更新，verify 全过）。

## 批准边界
真实写入已开（`.env TJ_PO_ALLOW_REAL=true`）。但铁律：保存结果不明先查真实单据、不重复提交；保存后查回核对才能称成功；发票/税务资料/截图/凭据不入 Git 或公开日志；不猜价格、货品编码、单位换算、税额、折扣口径；原单据保持不变。禁：重收 GN26007060/PO26000784、重投 7f141006(GN26007113)、PO26000795(GN26007122)、PO-000033 勿重推；不改 IRS 业务数据。

## 当前事实与证据
- worker 重启后仍报 WORKER_HALTED：上一轮（readBackPo 修复前）处理 PO-000034 时 checkIrsPreexistence 抛错 → needs_review 终态 → runtime 落 halt 锁停摆。
- halt 锁路径 `C:\Users\Administrator\Desktop\operation\.tj-worker.lock.halt.json`，不在桥 read/write 白名单（白名单只有 GR_Queue/Pending、PO_Queue/Pending、GR_Queue\IPC\_tj_ipc、TJ_STAGE29\worker、Downloads Outbox）。
- 已核 IRS 无 PO-000034 已保存（sql readback row_count=0），可安全清锁。
- PO-000034 详情：po_header_id=d415f6be-feaa-4b7e-88bd-3a444a5435b3，supplier 4000/C17，货品 1050006000757 qty5 单价 18.00；receipt 28879a05 status=waiting_mapping；outbox po_push 已 dispatched；push_intent delivered sha256=2ac5ee24…。

## 阻塞与避坑
- 清锁方式：经 agent-desktop `press win+r` → PowerShell `Remove-Item`，或用户手动删。先核 IRS 无 PO-000034 已保存再清。
- PAD V3 的 4 错误：若 PAD 侧 PO_COMMIT 仍是 PressButton（真机无此动作）等，po_enter 后会在 PAD 端失败。本会话只修了 worker/SQL 侧，没动 PAD flow。若卡在 po_enter 后，按 `docs/handoffs/stage30-v3-import-fix-and-batch-run.md` 修 PAD V3（4 错误修法 + 分段粘贴避坑都在那）。但先跑一单看 worker 能否一路到 readBackPo，别预设 PAD 一定坏。
- helper caps 不是开闸手段。

## 下一步
1. 清 halt 锁（win+r PowerShell Remove-Item，或用户手动删）。
2. `worker_ctl restart`（bridge args ["worker_ctl","restart"]）。
3. 观察 worker 自动跑以下链路（别手点）：claim PO-000034.xlsx（PO_Worker_Queue\Pending）→ capabilities 全过（ack/mapping_ack/readback/preflight）→ checkPushIntent delivered + xlsx_sha256 精确匹配（已验）→ checkIrsPreexistence readBackPo 零行 ok → enterPo 写 po-req（IPC）→ PAD Main 领取 → PO_ENTRY 录入 IRS → reconcile → commitPo → PAD PO_COMMIT F8+Yes 保存 → readBackPo 回读真实 POH_DocNo（IRS PO 号）→ mapping_ack 回写 tj_preview → receipt 不再 waiting_mapping → auto GR → GRN → Website ACK。
4. 若 PAD V3 仍卡（PO_COMMIT PressButton 等），按 `docs/handoffs/stage30-v3-import-fix-and-batch-run.md` 修 PAD flow。

## 按需读取
- 验证工具：bridge `sql post_readback_po "PO-000034" "4000/C17" 1` 回查 IRS PO 号；`sql post_readback "PO{8位}" "4000/C17" N` 回查 GRN。worker 状态 `worker_ctl status/logs`。
- 桥协议（读/写走顶层键）：`{"read":"path"}` / `{"list":"path"}` / `{"write":{"path","b64"}}` / `{"args":[...]}`。
- 参考：docs/handoffs/stage30-v3-import-fix-and-batch-run.md、stage30-unified-po-grn-dispatcher.md、stage30-pad-ipc-protocol.md、stage30-manual-main-build.md。
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/。
