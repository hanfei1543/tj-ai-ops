# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 12:45（本会话：离线结构 60/60 + 真机只读侦察完成；用户授权真实受控 TEST GRN Save 拿新单号）

## 1 当前焦点与下一步
- **接续锚点**：副本 STAGE29F_GRN_TEST_PO26000776（Designer 窗口 w-6557772）已建好、5 处硬编码已改并 ctrl+s 保存，已独立读回画布摘要核实：动作30 F_IRSPO='PO26000776'、31 F_REFERENCE='PO-000005'、33 F_TEST_ITEM=1010001000005、35 F_EXPECTED_ROWS=1、126 SendKeys='TEST-INV-776'；32 F_VENDOR='4000/C17'、34 F_TEST_QTY='1' 不变。下一步 Run 副本做 GRN 录入（先 SQL pre_save 防重）。
- **当前焦点**：副本已就绪待 Run。注意画布动作行号与 PAD 内部 action 编号偏移 1（SOT 原记"动作127 SendKeys"实为画布行号 126，已按唯一值 'TEST-INV-784' 定位改正）；画布 Set variable 动作赋值 ≠ Variables 面板默认值（面板 F_IRSPO 仍显示旧默认值 PO26000784/F_EXPECTED_ROWS 2，运行时被动作30/35 覆盖，不影响）。
- **下一步**：① Run 副本 STAGE29F_GRN_TEST_PO26000776 做 GRN 录入（SQL pre_save 防重、结果不明禁再 Save）② bridge 补 deInvoiceDate(坐标点+物理数字键)+press f8+Yes ③ SQL post_readback 回查新 GRN 逐行核对 Supplier/来源PO/Item/UOM/Qty/实际PostDate ④ 拿到 GRN 后接 Auto PO+GRN 统一 Main。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重复收历史已完成单据；不重测已通过 F6/Qty V4/Bridge v3.2/第一张 GRN；不在原 flow STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 上改值（已 Save as 副本、原 flow 保基线）；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；不把 Invoice Date 自动当 GR Post Date；不对子代理开放无约束任意 Save。
- **对外简报**：PAD 副本已建好并改完 5 处参数、逐项核实改对并保存，待 Run 录入做真实收货拿新 GRN；全程标清机器自动 vs 人工辅助。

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
