# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 10:15 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：worker 卡 waiting_capability 未领 3 张 PO——先定位缺哪个能力闸（优先查 po_readback SQL 回查通道，br.sql post_readback_po 返回 inner=null 可疑），修好再跑 3 张。
- **当前焦点**：护栏三缺口改代码+部署完毕；3 张测试单已建（PO-000039/40/41）+已派单到 Windows PO_Worker_Queue\Pending，但 worker 静默未领（processItem 能力闸 waiting_capability，PO 心跳 po_enter/po_commit/po_ipc_expiry 均 true、push_intent delivered、outbox dispatched）。
- **下一步**：① 定位缺的能力（读 PO ledger 或逐个测 padPo/po_ack/po_mapping_ack/po_readback isReady）→ ② 修好 → ③ 跑 3 张拿 3 GRN。
- [机器铁证] 3 张已建+派单：PO-000039/40/41 → 收货单 GR-20261128-393fb6bc/46def8a3/473c2aa5（均 waiting_mapping）；push_intent delivered、outbox dispatched、预览窗已关。
- [待核实] 缺口3 skip_safe 真机生效待 3 张跑通验证。
- [机器铁证] 缺口3 已部署：manifest v12、verify 18/18、worker pid 14600 running、backup 20261128T183207。
- [机器铁证] 全部 5 张闭环：PO 34→799/35→800/36→802/37→801/38→803；GRN 34→GN26007131/35→142/36→141/37→140/38→143。
- **已排除/勿重试**：勿重跑账本重置脚本（38 已 verified）；5 张已收勿重收；勿重跑建单脚本（3 张已建）；agent-desktop 对 IRS 字段 click/type POLICY_DENIED；勿 double-click V3 row；PO-000033/34 历史终态勿动；勿碰 V3 Designer（w-11471606）；worker deploy 的 .env 保护机制勿强行覆盖 .env。
- **对外简报**：三块代码都改好并部署进电脑了，3 张测试单也建好投进电脑。但 worker 一直没领取去录入，卡在一个能力自检闸上，我正在定位是哪个闸没开。定位修好就能连跑 3 张拿单号。

## 2 交接上下文
- REQUIRED: docs/handoffs/po-form-cleanup-20261128.md
- （说明：本会话子代理清表单改动全记录——诊断机制＋73 行清表单段＋26 行供应商早校验段＋未验证卡点）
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

- [PROGRESS] 缺口3 worker deploy 完成：推 3 文件（po-worker-core/worker-core/worker-runtime）→ manifest 换哈希（.env 基线 45e4cd31、version 11→12）→ verify 18/18 → deploy_ok → restart pid 14600 running。
- [PROGRESS] 3 张测试单已建+派单（create-test-order.mjs ×3 + tj-po-dispatch.mjs --once）：PO-000039/40/41 + 收货单 waiting_mapping；预览窗已关（子代理 focus-window+alt+f4）。但 worker 未领 PO——processItem 能力闸 waiting_capability，疑 po_readback（br.sql post_readback_po 返回 inner=null）或 po_ack/po_mapping_ack/po_pad 未就绪，诊断中。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:116c3881f264f91d9a7d -->
## CLI 自动交接状态

- 时间：2026-11-28T10:15:27+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/116c3881f264f91d9a7d.json`
- 原会话：`20261128_090343_d0e4f0`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
