# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：在 Windows PAD Designer 的副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy`（File→Save as 已建，含完整 16 控件 Repository）里粘贴入口动作（`ENTRY_ACTION_CODE.txt` 已在 Windows Downloads Outbox，F6→PO26000784→OK→`>>`→Invoice TEST-INV-784，无 Save）→ 跑入口 → SQL pre_save → Save/Yes 单次 → SQL post_readback 拿真实 GRN。粘贴需剪贴板：桥禁 clipboard-set，故需用户跑一次 `Get-Content -Raw 'C:\Users\Administrator\Downloads\TJ-Hermes-Exchange\Outbox\ENTRY_ACTION_CODE.txt' | Set-Clipboard`，之后全部由我粘贴+运行+核验。
- **当前焦点**：[机器铁证] 本轮 SQL pre_save 独立复核 PASS：PO26000784 未保存、历史 GRN 0、供应商 4000/C17、A01 剩 1 / VSL500-B 剩 3、总额 57.56，与授权一致。[机器铁证] IRS 当前画面：txtCode=4000/C17 已正确、txtCompany 自动带出 CHIN LAI HARDWARE SDN.BHD、gridcInvoiceDTL 空、txtInvoiceNo 空。[机器铁证] 重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt`（修 base64 bug：801301B vs 旧 4.6MB，16 控件 Repository 字节级保留，已写 Windows Downloads Outbox 读回 SHA 一致）。[机器铁证·新发现] PAD Designer 的 File 菜单只有 Save/Save draft/Publish/Save as/Exit，**无 New flow/Open/Import**；但 File→Save as（Ctrl+Shift+S）可建副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy`（UI elements 确认含完整 16 控件 Repository）。PAD Console Host 的 "Flows" 页有 My flows（2 flow：原件+副本）+ New flow/Run/Edit/Stop 按钮全可点。Designer 7 菜单+Console Flows+Create flow 弹窗均无 Import；clipboard-set/get/clear 三条实测全 "not allowed"。现有 2 flow 的 Main 只做 Qty 校验（row1 Qty=2,row2 Qty=1），无 F6/PO/`>>`/Invoice 入口动作。
- **下一步**：① 用户在 Windows PowerShell 跑 `Get-Content -Raw '...\ENTRY_ACTION_CODE.txt' | Set-Clipboard`（入口动作已就位）② 我粘贴进副本 Main → 验证 Repository/变量/动作完整 → 运行 NO SAVE 入口（核对 PO26000784/供应商 4000/C17/Qty 3/1/Price/Reference/总额 57.56）③ SQL pre_save 复核 ④ 接 Save/Yes 单次受控保存 ⑤ SQL post_readback 核 GRN/Supplier/Reference/PostDate/两行 Qty·Price。
- **已排除/勿重试**：Agent Desktop 三路往 IRS 输入；重测 F6 供应商带出；重录 Selector；新增 Mock；伪造 Website 审批；旧 `STAGE29G_MANUAL_TEST_MAIN.txt`（4.6MB base64 bug）勿用；结果不明禁第二次 Save。
- **对外简报**：查库确认这张单还没存、没重复，供应商 4000/C17 已选好。机器人流程文件已修好，PAD 里也建好了副本（有全套控件）。但 PAD 里没有导入入口、也封了剪贴板，要把「F6→选单→带明细→填发票」这几步加进流程，需你在 Windows 跑一条命令把动作代码放进剪贴板（文件已放好），之后我接手跑第一张真实收货单。
- **[待核实]** Save(F8)→Yes 确认机制未真机确认；txtCode PAD 原生 selector 未捕获（本轮供应商已预设 4000/C17，无需输入，SQL 独立核）。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] SQL pre_save 独立复核 PASS（PO26000784 未保存/无重复/供应商 4000/C17/剩 1/3/总额 57.56）；IRS 画面确认 txtCode=4000/C17 已正确、grid 空、invoice 空。
- [PROGRESS] Flow 副本重建完成：修 base64 bug（801301B vs 旧 4.6MB），16 控件 Repository 字节级保留，gate 改 MANUAL_AUTHORIZED_TEST，入口只做 F6→PO→>>→Grid→Invoice 无 Save；写 Windows Downloads Outbox 且读回 SHA 一致。
- [PROGRESS] 两条 PAD 原生入口均实测成功：① File→Save as 建副本 "STAGE29F_QTY_GRID_VERIFIED_V4 - Copy"（UI elements 确认含完整 16 控件 Repository）；② PAD Console "Flows"页有 My flows(2 flow)+New flow/Run/Edit/Stop 按钮全可点。但 Designer 7 菜单+Console Flows+Create flow 弹窗均无 Import；clipboard-set/get/clear 三条实测全 "not allowed"；现有 2 flow 的 Main 只做 Qty 校验（"row1 Qty=2,row2 Qty=1"）无 F6/PO/>>/Invoice 入口动作。故「加入口动作」缺剪贴板粘贴或 Import，需用户一次 Set-Clipboard 或手动逐条插动作。
- [PROGRESS] agent-desktop 驱动 PAD 关键技巧已实机验证：最小化窗口先 restore+focus-window（否则元素 offscreen "not actionable"）；`press` 组合键用 `cmd+`（Ctrl 键，实测 cmd+shift+s 开 Save as、ctrl+shift+s 无效）；Win32 菜单项在窗口快照出现两次（打开下拉+折叠父项子项）→ AMBIGUOUS_TARGET，用 `--surface menu` 或键盘快捷键；独立弹窗是独立 window，用 list-windows 拿 window-id 再 snapshot。
