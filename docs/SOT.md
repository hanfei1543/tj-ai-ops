# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 10:4X UTC（本会话：worker PO 能力门禁 4 bug 修+部署 manifest v11；worker 被 halt 锁停摆待清锁恢复）

## 1 当前焦点与下一步
- **接续锚点**：清 worker halt 锁 `C:\Users\Administrator\Desktop\operation\.tj-worker.lock.halt.json`（IRS 已核 PO-000034 未保存、row_count=0，可安全清）→ `worker_ctl restart` → 观察 PO-000034 继续跑 auto PO。
- **当前焦点**：worker PO 能力门禁 4 处真实 bug 已修+部署（manifest v11，433 测试全过）：①tj_po_push_intents 无 RLS policy ②两适配器硬编码 public（应为 tj_preview）③ack 探测走 OpenAPI（anon 恒 401）→ 改 session.can.po_ack ④readBackPo 把「文档未找到 ok=false code=4」当硬错误 → 改零行合法。worker 重启后仍被 .tj-worker.lock.halt.json 挡住（上一轮 needs_review 触发，fail-closed 设计）。
- **下一步**：① 清 halt 锁（不在桥读写白名单，需 win+r+PowerShell 或用户手动删）→ worker_ctl restart；② worker claim PO-000034 → po_enter → PAD 录入 → F8 保存 → SQL 回读 POH_DocNo → mapping ack → 转 auto GR → GRN；③ 若 PAD V3 的 4 错误（PO_COMMIT PressButton 等）仍在，按 docs/handoffs/stage30-v3-import-fix-and-batch-run.md 修 PAD flow。
- **已排除/勿重试**：PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 的 po_push 已 dispatched 勿重推；helper caps 不是开闸手段。
- **对外简报**：收货自动化 PO 侧之前卡在权限 bug（worker 读不到投递记录），已修好并部署；机器现停在安全暂停锁，清锁重启后继续自动建 PO 再收货。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage31-po-capability-fix-recovery.md
- 参考: docs/handoffs/stage30-v3-import-fix-and-batch-run.md（PAD V3 的 4 错误修法，若 PAD 侧仍卡）
- 参考: docs/handoffs/stage30-unified-po-grn-dispatcher.md（统一 Dispatcher 构建全史）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.5 已部署（C:\irs\bridge.js sha256 49766096，新增 worker_ctl 受控维护通道 + write 白名单扩 C:\TJ_STAGE29\worker）。worker Stage30 v5 已部署 C:\TJ_STAGE29\worker\（18 文件 + .env + manifest，node v26 跑 --loop）。helper 两文件在 GR_Queue\IPC\_tj_ipc\helper。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.4（sha256 b7da6416）已替换。worker 自启任务 TJ-Worker-Autostart（ONLOGON）已建，与 TJ-Tunnel-Autostart 隔离。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970，5 子流程，当前在跑 Main 循环）→ 已复制出 STAGE30_UNIFIED_IMPORT_V3（6 子流程，4 函数 + 控件 24/24，draft 未 Run，待修 4 错误后启用）。旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- [PROGRESS] worker PO 能力门禁 4 bug 修+部署 manifest v11（RLS policy / public→tj_preview / ack 探测走 session.can.po_ack / readBackPo 零行合法），433 测试全过；worker 因上一轮 needs_review 落 halt 锁停摆，待清锁 restart。schema 已应用 tj_preview（RLS + tj_gr_api CREATE OR REPLACE 加 po_ack），迁移入 supabase/migrations/20261127_po_worker_capability_fix.sql。

- [PROGRESS] 业务 Windows、现有只读桥和 Worker v9 在线，清单 18/18；未证实独立接收部署任务的执行端。现有 PAD Run 只用于就绪后的业务启动，不是部署交接。没有改 caps、历史任务、服务或库存。
- [PROGRESS] 同库交叉核验仅获历史一致证据；PO26000795 实际已全收。V3 合成候选独立复跑通过 13 项 helper 和 7 项 adapter 契约测试，PAD 确认控件仍未解析；未部署、未过账。
- [PROGRESS] 店方明确以现有正式账套作受控 TEST 验收，不要求另建数据库或 VM；先核同库与旧任务，禁止重复创建、重投旧单或直接改 SQL 业务数据。
- [PROGRESS] IRS 窗口只读核对显示公司名和本机服务器地址，未暴露数据库标识；部署回查仍指向历史识别的生产库。没有修改界面、投递或过账。
- [PROGRESS] V3 的 PO_COMMIT 和 PO_ENTRY 已在目标机保存、重开核验设计器零错误；旧任务已独立 SQL 核实，未动归档、未改 caps、未新过账。运行接线差异详见 REQUIRED 交接单。
- [PROGRESS] 单行回执已用目标机读回的 helper 离线验证；独立复跑超时及审计修复用例与相关回归，候选未合并、未部署、未过账。
- [PROGRESS] 独立复跑三张 PO 的离线验证，两轮均 20/20，通过顺序、数量与来源匹配、回写及重放防重检查。复跑入口为 `~/.hermes/cache/scratch/stage30-po-grn-sim/run.sh`；PAD、IRS、SQL 和网站回执为模拟，未触及正式库存。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:7a6f79e26e41108a2226 -->
## CLI 自动交接状态

- 时间：2026-11-26T19:26:29+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/7a6f79e26e41108a2226.json`
- 原会话：`20261126_180843_7159d0`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
