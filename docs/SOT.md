# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 16:55 10:4X UTC（本会话：worker PO 能力门禁 4 bug 修+部署 manifest v11；worker 被 halt 锁停摆待清锁恢复）

## 1 当前焦点与下一步
- **接续锚点**：PO+GR 全链路已真机跑通并 SQL 回查 —— PO-000034 → PO26000799（已入账/ACK/派发）→ GR 任务 5f9b4930 → **GN26007131**（PO26000799, 4000/C17, 1050006000757 UNIT Qty5 Price18, PostDate/InvoiceDate 2026-11-27, Ref INV-1795775075145，仅 1 张无重复）。audit 链：claim(attempt2 19:22:13Z)→save_attempted(19:23:45Z)→saved_unverified(19:24:16Z)→verified(19:24:17Z, mismatches=[])。
- **当前焦点（关键更正）**：GR 分支本来就是实现的，但**实现只在 V2**（`STAGE30_UNIFIED_IMPORT_V2`：Main 双向接线 + GRN_ENTRY 576 动作含 draft/evidence + GRN_COMMIT 189 动作 F8→Return）；**V3 是回退版**（Main 的 commitSave 只写 commit_failclosed、无 GRN_COMMIT 子流程、GRN_ENTRY 是只写 {schema,kind,…} 的旧桩）——worker 收到的 `business_gate_closed_default_off` 出自 **GRN_ENTRY 内部桩**，不是 Main 分发分支。helper `caps` 只写心跳，不参与业务放行（实测已改 true 心跳即显 true，但光开 caps 不会让 GR 跑）。当前运行中的 PAD 循环 = **V2**（GR 已验），V3 已停。
- **下一步**：把 V2 的两段 GR 体 + V3 Main 的 GR 接线移植进 V3（配方与现成文本：`docs/handoffs/stage30-gr-branch-bodies/`，NOTES.md 有步骤与桥侧限制），保存 0 错误后跑 V3、再做连续 3 张验收。**在移植完成前不要往网站推新 PO**：V2 的 PO 分支仍是旧的 PressButton 写盘（V3 才有 F8 修复）。注意：本次在 V3 Designer 里替换 GRN_ENTRY + 新建空 GRN_COMMIT 之后 Ctrl+S 并关闭，复核 `Designer\Temp` 只剩 V2 工作副本、`Console\Workspace/Scripts` 无 V3 新内容 —— **V3 改动未落盘，V3 仍是旧 stub**；复跑移植时要先确认 Save 真生效（重开看 7 子流程/0 错误/Main 含 `CALL STAGE30_GRN_COMMIT`）。**移植需在有头/交互式 RDP 会话做**：headless UIA 对新建空子流程拿不到焦点（Ctrl+V 不落地）、Ctrl+S 后关闭 Designer 不持久化（`Designer\Temp`/`Workspace/Scripts` 无 V3 新 robin）。
- **已排除/勿重试**：勿再重启 worker 观察 V2（V2 无完整 PO 流程，注定 entry failclosed）；V3 断点已派子代理移除勿重复；PO_COMMIT 第 15 行已删、PO_ENTRY 第 479 行已改 G_PPoId 勿重做；PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态）；清 halt 走 bridge unhalt（不是 stop/restart）。
- **GR_Queue 残留隔离（2026-11-27）**：任务 `8ea8d42c`（PO-000030/PO26000797）经 `sql post_readback` 核实**未入账**（rows=0）后隔离：原始字节存 `Outbox\QUARANTINE-task-8ea8d42c-PO-000030-20261127.json`，Pending 里改写成无效信封 → worker 已将其移入 `Failed`，本轮不会误建第二张 GRN（复核 PO26000797 仍 rows=0）。
- **对外简报**：采购单和收货这一整条已经真的跑通了——同一张单从网站推下来，机器自动在 IRS 建采购单、拿到单号 PO26000799，再自动建收货单拿到 **GN26007131**，数据库回查数量、单价、日期、发票号全部对得上，且只生成了一张、没有重复。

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

- (空)
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:41519aa410d57ca708e1 -->
## CLI 自动交接状态

- 时间：2026-11-27T16:55:42+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/41519aa410d57ca708e1.json`
- 原会话：`20261127_140329_124703`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
