# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 11:32（本会话：GR scope.lines 直接绑定 + PO request_json 绑定，两子流程集成进同一 Main，59/59 离线全绿）

## 1 当前焦点与下一步
- **接续锚点**：合并 PO+GR 双 ControlRepository 进单一导入包（byte-exact 不重编码截图；PO 9 控件有 8 个不在现导入包的 GR 16 控件仓库里，导入前必须补齐），并复核 IRS_Add_Item 子流程第 8 行自带 `PressButton 'Button Yes'`（加货确认 vs 保存确认，po/sidecar 已记 child_subflow_audit）。
- **当前焦点**：离线结构已基本完成并独立验收——GR scope.lines 直接绑定 + PO request_json 绑定，两子流程都集成进同一 Main（3 个 GLOBAL 函数 Main/STAGE30_GRN_ENTRY/STAGE30_PO_ENTRY，run_all.sh 59/59 全绿）。po_enter→CALL STAGE30_PO_ENTRY、saveEntry→CALL STAGE30_GRN_ENTRY；po_commit/commitSave 仍 fail-closed 不接保存。业务门全 CLOSED，未真机、未部署。
- **下一步**：① 合并 PO+GR 双 ControlRepository 进单一导入包（byte-exact） ② 真机 selector 捕获（PO 明细 grid、GR 收货日期、Qty row N>0） ③ 独立 Save（F8/Yes，SQL 前置） ④ SQL 回查拿 PO/GRN 号 + 网站 ACK 回写 ⑤ 真机导入 + 员工点一次 Run。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重测已通过的 F6/Qty V4/Bridge v3.2/第一张 GRN；不新增 Mock 阶段；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）；重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- **对外简报**：统一 Main 已离线一次跑通 PO+GRN 两路但业务门全关；采购单和入货的真机证据（草稿号、空表/整表、收货日期）与保存仍未接，尚未真机运行或生成新单。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main：Auto PO 审计 + 两条成功记录 + 统一架构 + 下一步）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建：循环骨架 + 参数化录入 + Save + SQL 核对，含批准边界/避坑/下一步）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md（第一张 GRN GN26007060 已交付）、stage30-pad-auto-wiring.md（Run URL 方案，PREMIUM_AUTO 预留）
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] GR scope.lines 直接绑定（去 G_InputXlsx）+ PO request_json 绑定（去 vIpc*），两子流程集成进同一 Main（3 GLOBAL 函数），run_all.sh 59/59；业务门全 CLOSED，未真机。新缺口：导入包只含 GR 16 控件仓库、PO 9 控件缺 8 个；IRS_Add_Item 自带 PressButton Yes 待复核。
