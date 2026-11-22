# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22 06:48（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：改 V4（STAGE29F_QTY_GRID_VERIFIED_V4）target Qty [2,1]→[3,1]，再顺序跑入口 flow→V4→SQL pre_save→受控 Save→post_readback。
- **当前焦点**：[机器铁证·本轮] 入口 flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED` 已打开并逐条读出 161 动作（原始数据落盘 scratch/flow_params.json，已由主脑逐条复核）。真实内容：**无 F6 按键动作**（#28 注释注明 F6 采购单列表须操作者人工先打开）；PO26000784 经变量 %F_IRSPO% 输入（#30 赋值 + #65 Send keys）；点 Button `>>`（#96-100，UNVERIFIED 仅一次）；Invoice 写的是 **TEST-NO-SAVE-784**（#122，非 SOT 旧预期的 TEST-INV-784）；供应商 4000/C17 只赋 F_VENDOR 变量（#32）**无任何输入动作**；Qty 与 GR Date 明确 **BLOCKED**（#127-130 注释，selector 从未捕获）；全程无 Save/Yes/Post/F8（#25 注释 + #161 Display message）。
- **下一步**：① 改 V4 target Qty [2,1]→[3,1]（授权 VSL500-B×3+A01×1=57.56）② 顺序跑：入口 flow（人工先开 F6 列表）→ V4 写 Qty → SQL pre_save → 受控 Save → post_readback ③ 定 Invoice 号：真实写 TEST-NO-SAVE-784 还是改真实发票号（待用户拍板）。
- **已排除/勿重试**：剪贴板 Set-Clipboard→PAD Paste 注入（死路）；Agent Desktop 三路往 IRS 输入；File→Import；Console 无 Import；clipboard-set/get/clear（桥拦）；逐条手动拖 PAD 动作；结果不明禁第二次 Save；语义 click/select 打开 flow（DevExpress grid 不支持，须 mouse-click --xy 抢前台后 double-click）。
- **对外简报**：入口流程读出来了。它其实不是「自动搜单」——F6 采购单列表要人工先打开，它只负责按 PO 号搜、点 >>、写发票号；发票号写的是「测试不保存」占位符，数量栏它故意留空（之前从没抓到过数量格）。下一步改数量流程的数字，再顺序跑。
- **[待核实]** V4 target Qty 需 [2,1]→[3,1]；Invoice 真实值（TEST-NO-SAVE-784 vs TEST-INV-784 待定）；Qty/GR Date selector 仍未捕获（入口 flow 故意 BLOCKED，V4 是否已含 Qty selector 待打开 V4 核对）。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] 2026-11-22 入口 flow STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 经子代理物理双击打开（focus-window 失败，改用 mouse-click --xy 抢前台后 double-click 成功），逐条读出 161 动作，落盘 scratch/flow_params.json；主脑逐条复核确认：无 F6 按键（F6 列表须人工先开）、PO26000784 经 %F_IRSPO% 输入、点 >>、Invoice=TEST-NO-SAVE-784（非 TEST-INV-784）、供应商只赋变量无输入、Qty/GR Date BLOCKED、无 Save/Yes/Post/F8。语义 click/select 打开 flow 无效已记入已排除。
