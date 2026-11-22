# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22 06:48（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：编辑完成后顺序跑——press f6（开 PO 列表）→ 入口 flow（搜 PO26000784+`>>` 带入+写 Invoice TEST-INV-784）→ 读 grid Qty（`>>` 带入默认值待实测）→ 如≠[3,1] 跑 V4-Copy → SQL pre_save 复核 → press f8 Save → post_readback 拿 GRN。
- **当前焦点**：[机器铁证·本轮] SQL pre_save PASS（PO26000784 无历史 GRN·剩余 VSL500-B=3/A01=1·合计 57.56·供应商 4000/C17）；V4 完整 141 动作已读（Qty 写入=点 `Qty row 0` 单元格→frmNumpad 弹窗输入框 `Edit'..._r8_ad1' 2`→Ctrl+A→Q29_TargetQty→Enter；target 定义在 #9='2'；写入后校验 #108 Qty=2；无 F6/Supplier/Save）；入口 flow 161 动作已读（无 F6 按键·#122 写 TEST-NO-SAVE-784·供应商只赋变量无输入·Qty/GRDate BLOCKED）；IRS 当前空单（供应商 4000/C17 已填·明细 grid 无数据行）；Save=F8（Ribbon Save 按钮）；GR Date 系统自动写 GRH_PostDate；IRS 文本框 role=textfield 可读值；agent-desktop press 支持 f1~f12。
- **下一步**：① 子代理编辑 3 处（入口 flow #122 TEST-NO-SAVE-784→TEST-INV-784；V4-Copy #9 '2'→'3'；V4-Copy #108 校验 Qty 期望 2→3）② 编辑验证后顺序跑：press f6 → 入口 flow → 读 grid Qty → 如≠[3,1] 跑 V4-Copy → SQL pre_save 复核 → press f8 Save → post_readback。
- **已排除/勿重试**：剪贴板 Set-Clipboard→PAD Paste 注入（死路）；Agent Desktop 三路往 IRS 输入（set-value/type/type--headed）；File→Import；Console 无 Import；clipboard-set/get/clear（桥拦）；逐条手动拖 PAD 动作；结果不明禁第二次 Save；语义 click/select 打开 flow（DevExpress grid 不支持，须 mouse-click --xy 抢前台后 double-click）。
- **对外简报**：数据库查过这张单没重复、数量对得上（3 支 + 1 支，合计 57.56）。机器人两个流程的内容都读透了：一个管搜单带入写发票，一个管改数量。现在把三处文字改掉（发票号改成测试号、数量目标从 2 改成 3），改完就顺序跑、保存、拿单号。
- **[待核实]** `>>` 带入后 Qty 默认值（[1,1] 还是 [3,1]）；press f6/f8 对 IRS 是否有效（物理按键待实测）；V4-Copy 内容是否与 V4 原件一致（编辑前需确认）。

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
