# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 12:45（本会话：离线结构 60/60 + 真机只读侦察完成；用户授权真实受控 TEST GRN Save 拿新单号）

## 1 当前焦点与下一步
- **接续锚点**：STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED（PAD Designer 窗口 w-6557772）已完整反解，需改 5 处硬编码后 Run：①动作30 F_IRSPO 'PO26000784'→'PO26000776' ②动作31 F_REFERENCE 'PO-000026'→'PO-000005' ③动作33 F_TEST_ITEM '1010001000004'→'1010001000005' ④动作35 F_EXPECTED_ROWS '2'→'1' ⑤动作127 SendKeys 'TEST-INV-784'→'TEST-INV-776'（动作65 搜索发的是 %F_IRSPO% 变量，改动作30 即同时改搜索+校验；动作32 F_VENDOR='4000/C17'、动作34 F_TEST_QTY='1' 不变）。备份=File 菜单→"Save as ..." 建副本（上次点击返回 AMBIGUOUS_TARGET，需重抓 ref 或按坐标点）。改完 Run flow 录入 → bridge 补 deInvoiceDate 坐标+物理数字键 / press f8 / Yes → SQL post_readback 回查新 GRN。
- **当前焦点**：真机只读侦察已完成——irsPOS 停在 frmGoodsReceive（GRN 页）；gridcPO 9 列/gridcInvoiceDTL 18 列已抓到、当前 0 行空白；无独立收货日期控件（走 deInvoiceDate Invoice Date，UIA 读不到值，靠坐标点+物理键）；Qty 是 grid 列无 native_id；桥无写保护闸（全命令透传，须自建白名单挡写命令）；PAD 2.74 无 Import + 桥 clipboard 阻（导入需用户手动粘一次或逐条插）。
- **下一步**：① File 菜单→"Save as ..." 建副本（原 flow 保基线）② 按序改 5 处硬编码（动作30/31/33/35/127，见接续锚点）③ 改完逐项读回核对（snapshot listbox 看 summary 已变）④ Save 副本 ⑤ Run 副本做 GRN 录入 ⑥ bridge 补 deInvoiceDate(坐标点+物理数字键)+press f8+Yes ⑦ SQL post_readback 回查新 GRN Number 逐行核对 Supplier/来源PO/Item/UOM/Qty/实际PostDate ⑧ 结果不明只读调查禁再 Save ⑨ 拿到 GRN 后接 Auto PO+GRN 统一 Main。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重复收历史已完成单据；不重测已通过 F6/Qty V4/Bridge v3.2/第一张 GRN；不新增 Mock 阶段；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；不把 Invoice Date 自动当 GR Post Date；不对子代理开放无约束任意 Save。
- **对外简报**：已获授权做一笔真实受控 TEST 收货拿新 GRN 单号；先 SQL 挑有效 PO、防重、留保存意图，再录入保存并 SQL 回查；全程标清是机器自动还是人工辅助，不冒充全自动。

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
