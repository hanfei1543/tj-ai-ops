# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 07:52 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：35/36/37 收货已 verified 拿 GRN（SQL 铁证：37→GN26007140、36→GN26007141、35→GN26007142）；38 重跑 PO 又失败（EVIDENCE_MISSING），根因=IRS 残留 GOODS RECEIVED NOTE 表单挡 PO 录入。
- **当前焦点**：完整闭环 3 张已跑通——重新 receipt_release→dispatcher 投递→电脑 worker→PAD 录 GRN→SQL 回查 verified。剩 38 一张，PO 录入卡在 IRS 界面残留 GRN 表单（35/36/37 收货后未复位）。
- **下一步**：① 关闭残留 GOODS RECEIVED NOTE 表单（小心保存提示）→ ② 38.xlsx 移回 PO_Worker_Queue\Pending 重跑 → ③ release 38 收货单（GR-20261128-34c444c1）→ ④ dispatcher 投递 + 电脑 GR 收货验 GRN。
- [机器铁证] 35/36/37 GRN 已拿：37→GN26007140、36→GN26007141、35→GN26007142（tj_gr_tasks verified + tj_gr_receipt_events irs_grn_no 已写）。38 账本 seq907 记录 entry needs_review（error=PO_ENTER_EVIDENCE_MISSING_FAILCLOSED: draft_lines,evidence_header,evidence_full_grid）。
- **已排除/勿重试**：agent-desktop 对 IRS 字段 click/type 一律 POLICY_DENIED；勿 double-click V3 row；账本重置脚本 scratch/po-ledger-reset.mjs 勿重跑；PO-000033/34 历史终态勿动；GN26007131/140/141/142 已收勿重收。
- **对外简报**：你要的完整闭环跑通了——35、36、37 三张已经从网站推任务、电脑自动录单、自动收货，拿到了收货号（GN26007140/141/142）。剩最后一张 38 卡在电脑界面残留的收货单挡路，正在清理后补上。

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

- (空)
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:8f27e5986480cc747042 -->
## CLI 自动交接状态

- 时间：2026-11-28T07:52:33+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8f27e5986480cc747042.json`
- 原会话：`20261128_050733_b4714d`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
