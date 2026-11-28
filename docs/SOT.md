# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 05:07 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：子代理正跑 PO-000038 录入；下一步＝等 38 结果→查网站侧 4 个 waiting_mapping 收货单→推进 release→dispatcher 投递→电脑 GR worker 收货验 GRN。
- **当前焦点**：用户要完整闭环＝网站推送→auto PO→auto GR 三张一起。真相已查清：PO 段 34/35/36/37 已录（mapping 已登记 irs_po_no），38 在跑；GR 段仅 34 收过货(GN26007131)，35/36/37 收货单在网站侧卡 waiting_mapping 未 release→outbox 无 GR 任务→电脑没收货任务。36 已 verified 无需纠正；38 已重置 received+halt 清+预览关+子代理跑 38 中。
- **下一步**：① 等子代理回报 38 PO 结果并 SQL 验收 → ② 查网站侧 4 个 waiting_mapping 收货单对应哪几张 PO，推进 release（mapping 已登记却仍 waiting_mapping 的原因待查）→ ③ dispatcher 投递 + 电脑 GR worker 收货，验收 GRN。
- **已排除/勿重试**：agent-desktop 对 IRS 字段 click/type 一律 POLICY_DENIED；勿 double-click V3 row；账本重置脚本 scratch/po-ledger-reset.mjs 勿重跑；PO-000033/34 历史终态勿动；GN26007131 已收勿重收。
- **对外简报**：你要的完整闭环（网站推任务→电脑自动录单→电脑自动收货）查清了：录单 34/35/36/37 都完成、38 在跑；收货只有 34 做过，35/36/37 的收货单还卡在网站侧没释放，所以电脑没收到收货任务。下一步把这三张的收货单在网站侧放行，电脑就能自动收货。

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
<!-- cli-handover:4bdce0df16d43e6d08e8 -->
## CLI 自动交接状态

- 时间：2026-11-28T05:07:33+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/4bdce0df16d43e6d08e8.json`
- 原会话：`20261128_041013_efad42`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
