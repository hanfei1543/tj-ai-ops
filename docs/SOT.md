# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 21:54 21:5X UTC（本会话：V3 GR 移植完成+保存持久化；切 V3 运行；推 PO-000035 测试单；卡在 PAD PO_ENTRY 导航 bug 切错表单）

## 1 当前焦点与下一步
- **接续锚点**：V3 GR 移植已完成并保存持久化（重开验证 7 子流程/0 错误/Main 106 动作含 CALL STAGE30_GRN_COMMIT、GRN_ENTRY 576、GRN_COMMIT 189）；已切 V3 运行（停 V2）；推 PO-000035 测试单跑 PO 全链路，卡在 PAD PO_ENTRY 导航 bug（切错表单）。
- **当前焦点**：PO-000035 前半段已通（worker claim→capabilities→preflight→irs_preexistence 全过），卡在 PAD PO_ENTRY 录入。真机根因已钉死：PO/GR 两表单都是最大化 MDI 子窗口（bounds 相同），Account 编辑框屏幕 y 同为 189（重叠）；Supplier 填写 selector 虽已锚定 window[Id=frmPurchaseOrder]>txtCode，但 PAD 的 Populate 是「坐标点击+键入」，PO 表单在后台时点击被前台 GR 表单截胡，供应商 4000/C17 落进 GR 的 Account。且导航预检「PO 已可见」只查 frmPurchaseOrder 在 UIA 树存在、不查是否前台活动——PO 残留空白单在后台时跳过 Vendor→Purchase Order 导航、未激活。
- **下一步**：① 修 PO_ENTRY 导航：填 Supplier 前强制激活 PO 表单到前台（点 Vendor→Purchase Order 会把 frmPurchaseOrder 提到前台，或插入「激活 frmPurchaseOrder」动作），确保焦点在 PO 再填 Account/Reference/加行/UOM；② 清 halt + 移 PO-000035.xlsx NeedsReview→Pending（先 worker_ctl stop 再移再 start）+ 重跑；③ 单张通后连续 3 张验收。
- **已排除/勿重试**：勿再重启 worker 观察 V2（V2 无完整 PO 流程，注定 entry failclosed）；V3 断点已派子代理移除勿重复；PO_COMMIT 第 15 行已删、PO_ENTRY 第 479 行已改 G_PPoId 勿重做；PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态）；清 halt 走 bridge unhalt（不是 stop/restart）。
- **GR_Queue 残留隔离（2026-11-27）**：任务 `8ea8d42c`（PO-000030/PO26000797）经 `sql post_readback` 核实**未入账**（rows=0）后隔离：原始字节存 `Outbox\QUARANTINE-task-8ea8d42c-PO-000030-20261127.json`，Pending 里改写成无效信封 → worker 已将其移入 `Failed`，本轮不会误建第二张 GRN（复核 PO26000797 仍 rows=0）。
- **对外简报**：采购单自动化的「收货段」已成功搬进新版流程（保存已验证），推了第一张测试采购单，机器前半段（领单、校验、查重）都通了，卡在「填单位」这一步——机器点错了界面（在收货单界面而不是采购单界面填），正在修这个切错界面问题。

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
<!-- cli-handover:5e8c56d0864ee0102607 -->
## CLI 自动交接状态

- 时间：2026-11-27T21:54:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5e8c56d0864ee0102607.json`
- 原会话：`20261127_203148_148044`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
