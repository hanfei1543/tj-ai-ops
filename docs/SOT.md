# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：分步跑方案——先打开入口 flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED` 核对入口动作与参数，再与 V4（Qty 校验）顺序跑，不合并注入。
- **当前焦点**：[机器铁证·本轮] 剪贴板注入确认死路（PAD Edit→Paste 已 enabled 但点击后 0 动作，PAD 不把 Windows 剪贴板纯文本解析成动作）；V4 原件 STAGE29F_QTY_GRID_VERIFIED_V4 = 纯 Qty 校验（141 动作·仅 Main·无 subflow·target Qty [2,1]·前置 PO/供应商已填）；Console My flows 有 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED/TJ_STAGE29F_NATIVE_INPUT_ONLY 等候选入口 flow；IRS 当前画面 Goods Received Note #4000/C17·业务日期 22/Nov·供应商已填。
- **下一步**：① 打开 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 核对入口动作（F6→PO26000784→`>>`→Invoice TEST-INV-784）与参数 ② 改 V4 target Qty [2,1]→[3,1]（授权 VSL500-B×3+A01×1=57.56）③ 顺序跑入口→Qty→SQL pre_save→受控 Save→post_readback 拿真实 GRN。
- **已排除/勿重试**：剪贴板 Set-Clipboard→PAD Paste 注入（死路）；Agent Desktop 三路往 IRS 输入；File→Import；Console 无 Import；clipboard-set/get/clear（桥拦）；逐条手动拖 PAD 动作；结果不明禁第二次 Save。
- **对外简报**：剪贴板粘动作这条路走不通（机器人不认 Windows 剪贴板里的文字）。但发现 PAD 里早就有两个现成流程：一个管「搜单转明细写发票」，一个管「数量校验」，顺序跑就能完成，不用再合并。现在卡在机器人没法双击打开流程看内容（电脑前台被占用），需要你搭把手。
- **[待核实]** 入口 flow STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 的内容与参数（F6/PO/`>>`/Invoice 是否完整·PO/Invoice 值是否正确）；V4 target Qty 需 [2,1]→[3,1]；headed 前台锁根因（疑似 UltraViewer 远控占用前台）。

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
- [PROGRESS] [机器铁证] 真机确认剪贴板注入死路：PAD Designer Edit→Paste 已 enabled（非 disabled），点击后画布动作总数仍 141（0 新增），PAD 不把 Windows 剪贴板纯文本解析成动作。V4 原件 STAGE29F_QTY_GRID_VERIFIED_V4 打开核对=纯 Qty 校验（141 动作·仅 Main 1 subflow·无额外 subflow·第1-7行注释 target Qty [2,1] 前置 PO26000784/4000-C17 已填）。Console My flows 列出 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED、TJ_STAGE29F_NATIVE_INPUT_ONLY 等候选入口 flow。IRS 画面 Goods Received Note #4000/C17·业务日期 22/Nov。
- [PROGRESS] 新阻塞：headed 物理操作失败（focus-window/double-click --headed 均 "Target window did not become foreground"，疑似 UltraViewer 远控占前台）；Console Edit 按钮 headless click 持续 TIMEOUT（应用 busy）；headless click/snapshot/find 正常。致无法打开入口 flow 核对内容。
