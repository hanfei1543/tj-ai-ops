# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 12:45（本会话：离线结构 60/60 + 真机只读侦察完成；用户授权真实受控 TEST GRN Save 拿新单号）

## 1 当前焦点与下一步
- **接续锚点**：真实 GRN 已交付——SQL post_readback 权威回查 GN26007074（PO26000776 收货完成），字段全核对 PASS：供应商 4000/C17、来源 PO PO26000776、Item 1010001000005、UOM UNIT、Qty 1、Price 11.10、Reference TEST-INV-776、PostDate 2026-11-23（业务日期 23/Nov 正确）。执行方式 PAD_AUTO(flow 录入)+MANUAL_ASSISTED(补日期+Save)。
- **当前焦点**：GN26007074 已交付（第二张 GRN）。关键避坑经验（要写进技能）：①重新登录后 Account 空→F6 按钮/frmSearch 不显示、press f6 失效，必须先填 Account=4000/C17（type --interval-ms 100 成功写 txtCode，DevExpress 编辑框 set-value 仍写不进但 type --interval-ms 可写普通 TextBox）→F6 按钮才出现；②flow 开头注释 ASSUMES frmSearch 已打开，Run 前必须：填 Account→点 F6 按钮(sbPOList, 物理坐标)→再 Run flow；③登录框 UserID/Password 用 type --interval-ms 100 成功（focus 独立 Login 窗口 w-1181778 而非主窗口）。
- **下一步**：接 Auto PO+GRN 统一 Main——第二条 GRN 如实标 MANUAL_ASSISTED，不冒充全自动；推进 Auto PO + Auto GRN 一次 Run 自动化。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重复收 PO26000776（已整单收货，GRN GN26007074）；不在原 flow STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 上改值；剪贴板注入 PAD（死路）；不把 Invoice Date 当 GR Post Date（PostDate 由 Business Date 自动写入）；不对子代理开放无约束任意 Save；业务日期与授权不一致不得擅自 Save；Run flow 前不填 Account 就 press f6（失效）。
- **对外简报**：真实收货测试已完成，拿到 GRN 单号 GN26007074，供应商/PO/货品/数量/价格/日期全部核对无误。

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

- [PROGRESS] 2026-11-23：冻结 PO26000776(PO-000005, 4000/C17, VSL500-C 1010001000005 qty1 @11.10)，pre_save 通过(0历史GRN,剩余1)，Save Intent 落盘 tmp/grn-save-intent-PO26000776.json。完整反解 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED(w-6557772)：动作30 F_IRSPO='PO26000784'/31 F_REFERENCE='PO-000026'/32 F_VENDOR='4000/C17'/33 F_TEST_ITEM='1010001000004'/34 F_TEST_QTY='1'/35 F_EXPECTED_ROWS='2'/65 SendKeys=%F_IRSPO%变量/127 SendKeys='TEST-INV-784'。PAD Designer 机制：canvas=listbox(role=listbox)，scroll --amount N 滚动，双击 action 开对话框改值，File 菜单→Save as... 建副本（上次点击 AMBIGUOUS_TARGET，需重抓）。irsPOS 已停 frmGoodsReceive，F6 可开 frmSearch(靠左屏0-956，主窗右953-1927)。复验 agent-desktop type=POLICY_DENIED/set-value 死/press 焦点不可靠；仅 deInvoiceDate DateEdit 可坐标+物理数字键。
- [PROGRESS] 2026-11-23：完成 File→Save as 建副本 STAGE29F_GRN_TEST_PO26000776（Designer 窗口 w-6557772 标题已切到副本，原 flow 保基线），并在副本上改 5 处硬编码并 ctrl+s 保存，独立读回画布摘要核实：动作30 F_IRSPO='PO26000776'、31 F_REFERENCE='PO-000005'、33 F_TEST_ITEM=1010001000005、35 F_EXPECTED_ROWS=1、126 SendKeys='TEST-INV-776'；32 F_VENDOR='4000/C17'、34 F_TEST_QTY='1' 不变。关键发现：①画布动作行号与 PAD 内部 action 编号偏移 1（原记"动作127 SendKeys"实为画布行号 126）；②画布 Set variable 动作赋值 ≠ Variables 面板默认值（面板 F_IRSPO 仍显旧默认 PO26000784/F_EXPECTED_ROWS 2，运行时被动作30/35 覆盖不影响）；③File 菜单项与画布动作双击均报 AMBIGUOUS_TARGET，统一改物理坐标点击/双击；④纯数字值（F_TEST_ITEM/F_EXPECTED_ROWS）不能带引号否则画布摘要出现双引号。证据落盘 tmp/grn/（RESULT_evidence.json + dlg_*.json + snap_*.json）。原 flow 基线已独立核实保留：Console Flows 搜索 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 命中 1 行(Status=Not running, Modified=1 day ago)、副本 STAGE29F_GRN_TEST_PO26000776 命中 1 行(Currently editing, 10 min ago)。下一步 Run 副本做 GRN 录入。
- [PROGRESS] 2026-11-23：真实 GRN Save 前置检查——SQL pre_save 真实读回全过（PO26000776 在/供应商 4000/C17/Item 1010001000005 UNIT/价 11.10/剩余 1/0 历史 GRN/duplicate_risk=false），Save Intent 冻结参数与授权逐项一致。但截图核实 IRS 底部状态栏 Business Date=22/Nov/2026，与授权测试日期 23/Nov/2026 不一致，按授权"日期不一致不得继续 Save"已停止、未 Run 未 Save。irsPOS 停在干净 frmGoodsReceive（Account=T、DocNo/Invoice/InvoiceDate/DueDate/PO# 全空、两表 0 行）。截图落盘 tmp/grn/irs_date_shot.png。待用户定日期口径。
- [PROGRESS] 2026-11-23：**[机器铁证] 真实 GRN 交付完成——SQL post_readback 权威回查 GN26007074**。全程：①用户授权日期用 23 号→Log Off(BOTP 确认框点 Yes)→重新登录(UserID/Password 各 BOTP，type --interval-ms 100 成功，focus 独立 Login 窗口 w-1181778)→Business Date 刷新 22→23/Nov/2026；②导航 Vendor tab→Transaction→Goods Received 打开 frmGoodsReceive；③填 Account=4000/C17(type --interval-ms 成功写 txtCode)→F6 按钮(sbPOList)出现→点 F6 打开 frmSearch(Purchase Order List modal)；④Run 副本 flow(物理点 Run 903,242)→flow 内部搜索 PO26000776→点 OK→点 >>→写 Invoice TEST-INV-776，录入成功(Account=4000/C17/PO=PO26000776/明细 1010001000005 VSL500-C Qty1 UNIT 11.10/Invoice TEST-INV-776)；⑤补 Invoice Date=23/Nov/2026(坐标点 deInvoiceDate 1459,262+物理键 2,3+tab)；⑥press f8→确认框"Save Goods Receive ?"→点 Yes；⑦SQL post_readback 回查 GN26007074 全字段核对 PASS。关键避坑：重新登录后 Account 空→F6/frmSearch 不显示，必须先填 Account；flow 开头注释 ASSUMES frmSearch 已打开；type --interval-ms 可写普通 TextBox(登录框/txtCode)但 set-value 写不进 DevExpress 编辑框。证据 tmp/grn/（gr_result.png/date_filled.png/after_grn_saved.png 等截图 + 全命令回执）。
