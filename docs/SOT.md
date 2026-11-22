# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：Windows PAD Designer 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已就位（16 控件 Repository 全在，Main 只 Qty 校验 Q29_*）。下一步：解决「剪贴板对 PAD 为空」→ 让 `ENTRY_ACTION_CODE.txt` 内容真正进剪贴板 → Edit→Paste 粘进副本 Main 顶部 → 运行 NO SAVE 入口（F6→PO26000784→`>>`→Grid→Invoice）→ 核对 Qty 3/1·总额 57.56。
- **当前焦点**：[机器铁证·本轮关键] 用户已跑 Set-Clipboard 放入口动作，但 PAD Designer **Edit 菜单 Paste 状态=disabled**（Undo/Cut/Copy 也 disabled），cmd+v 粘贴后 0 个入口动作出现——剪贴板对 PAD 而言为空/格式未识别，粘贴未落地。副本 Main 经当前 Windows 实际核对=仅 Qty 校验（Q29_Reason/Status/EditorFound/QtyWriteAttempted/AfterOK + Write text to file），无 F6/PO/`>>`/Invoice，与历史 V4 导出有差异但属实（不覆盖）。[已定结论] SQL pre_save PASS：PO26000784 未保存/无重复/供应商 4000/C17/A01 剩 1·VSL500-B 剩 3/总额 57.56；IRS 画面 txtCode=4000/C17 已正确、grid 空、invoice 空。两 PAD 入口：File→Save as 建副本 ✓、Console My flows+New flow/Run/Edit ✓；但无 Import（Designer 7 菜单+Console+Create flow 全查）；clipboard-set/get/clear 桥全拦。
- **下一步**：① 查明剪贴板为何对 PAD 为空（Set-Clipboard 是否真执行、文件路径/UTF-8 BOM、或 PAD 要求特定剪贴板格式；可经桥受控通道写剪贴板或改用 type/记事本中转）② Edit→Paste 粘入口动作进副本 Main 顶部 ③ 运行 NO SAVE 入口，核对 PO26000784/供应商 4000/C17/Qty 3/1/Price/Reference/总额 57.56 ④ SQL pre_save 复核 ⑤ 接 Save/Yes 单次受控保存 → SQL post_readback 拿真实 GRN。
- **已排除/勿重试**：Agent Desktop 三路往 IRS 输入；File→Import（不存在）；Console 无 Import；旧 `STAGE29G_MANUAL_TEST_MAIN.txt`(4.6MB bug)；clipboard-set/get/clear（桥拦）；逐条手动拖 PAD 动作（用户明确不要）；结果不明禁第二次 Save。
- **对外简报**：两条 PAD 入口都打通了（能建副本、能看到流程列表），但发现 PAD 里根本没有「导入」按钮，而且把动作代码放剪贴板后 PAD 菜单里的「粘贴」是灰的（剪贴板没进内容）。所以入口动作还没加进流程。下一步先解决剪贴板，再把入口动作粘进副本跑不保存的录入测试，核对数量 3/1、总额 57.56。
- **[待核实]** 剪贴板为何对 PAD 为空（Set-Clipboard 是否成功/编码/格式）；Save(F8)→Yes 弹窗机制未真机确认；txtCode PAD selector 未捕获（本轮供应商已预设 4000/C17）。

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
- [PROGRESS] 本轮：用户已跑 Set-Clipboard 放入口动作，但 PAD Designer Edit 菜单 Paste/Undo/Cut/Copy 全部 disabled，cmd+v（headed）粘贴后 0 入口动作出现——剪贴板对 PAD 为空/格式未识别，粘贴未落地。副本 Main 经当前 Windows 实际核对=仅 Qty 校验（Q29_* + Write text to file），无 F6/PO/>>/Invoice。阻断在「剪贴板内容未进 PAD」。
