# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本轮 SQL 复核 + Flow 重建）

## 1 当前焦点与下一步
- **接续锚点**：在 Windows PAD Designer（已开、agent-desktop 可读其 UI）导入并运行已重建的 `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt`（Downloads Outbox，801301B，SHA 4e8b1c49…），走 F6→PO26000784→OK→`>>`→Grid 核对→Invoice TEST-INV-784；Save/Yes 为独立一步，真机确认机制后才触发。VPS 桥无 launch/PAD 触发通道，导入+运行必须在 Windows PAD Designer 桌面完成。
- **当前焦点**：[机器铁证] 本轮 SQL pre_save 独立复核 PASS：PO26000784 未保存、历史 GRN 0、供应商 4000/C17、A01 剩 1 / VSL500-B 剩 3、总额 57.56，与授权一致。[机器铁证] IRS 当前画面：txtCode=4000/C17 已正确、txtCompany 自动带出 CHIN LAI HARDWARE SDN.BHD、gridcInvoiceDTL 空、txtInvoiceNo 空。[机器铁证] Flow 副本已重建（修 base64 展开 bug：801301B vs 旧 4.6MB），16 控件 Repository 字节级保留、gate 改 MANUAL_AUTHORIZED_TEST、无 Save/Post 动作，已写 Windows Downloads Outbox 且读回 SHA 一致。[机器铁证] agent-desktop 实测可驱动 PAD Designer：restore/focus/click File 菜单/遍历 File·Edit·Debug·Tools·View·Advanced·Help 全部成功。[机器铁证·新发现] PAD Designer File 菜单只有 Save/Save draft/Publish/Save as/Exit，**无 New flow/Open/Import**；六个菜单+整个 accessibility tree 均无 back/home/my flows/import 导航——流程列表是独立屏幕，agent-desktop 读不到通往它的入口。桥白名单禁 launch（实测）、无 schtasks 通道、写白名单不含 C:\TJ_STAGE29（deploy 通道不可用）也不含 PAD 流程库目录。
- **下一步**：① 用户在 PAD Designer 导入重建 Flow 并跑入口（F6→PO→`>>`→Grid→Invoice，无 Save）② 真机确认 Save(F8)→Yes 弹窗机制（防重复触发）③ SQL post_readback 独立核验 GRN/Supplier/Reference/PostDate/两行 Qty·Price ④ 全通过才报真实 GRN。
- **已排除/勿重试**：Agent Desktop 三路往 IRS 输入；重测 F6 供应商带出；重录 Selector；新增 Mock；伪造 Website 审批；旧 `STAGE29G_MANUAL_TEST_MAIN.txt`（4.6MB base64 bug）勿用；结果不明禁第二次 Save。
- **对外简报**：查库确认这张单还没存、没重复，供应商 4000/C17 已正确选好。机器人流程文件已修好（之前那个体积异常是坏的，已按原件重建并放到 Windows）。但把流程导进 PAD 设计器并点运行这一步，必须在 Windows 那台机器的 PAD 设计器里手动做——VPS 这边没有启动 PAD 的通道。下一步：导入并运行入口流程，真机确认保存弹窗，再查库核对拿第一张收货单号。
- **[待核实]** Save(F8)→Yes 确认机制未真机确认；txtCode PAD 原生 selector 未捕获（本轮供应商已预设 4000/C17，无需输入，SQL 独立核）。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\，SHA 4e8b1c49…）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建为 STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] SQL pre_save 独立复核 PASS（PO26000784 未保存/无重复/供应商 4000/C17/剩 1/3/总额 57.56）；IRS 画面确认 txtCode=4000/C17 已正确、grid 空、invoice 空。
- [PROGRESS] Flow 副本重建完成：修 base64 bug（801301B vs 旧 4.6MB），16 控件 Repository 字节级保留，gate 改 MANUAL_AUTHORIZED_TEST，入口只做 F6→PO→>>→Grid→Invoice 无 Save；写 Windows Downloads Outbox 且读回 SHA 一致。
- [PROGRESS] 两条 PAD 原生入口均实测成功：① File→Save as 建副本 "STAGE29F_QTY_GRID_VERIFIED_V4 - Copy"（UI elements 确认含完整 16 控件 Repository：frmSearch/PO行/OK/txtPO/>>/Grid/txtInvoiceNo/frmNumpad 全在）；② PAD Console "Flows"页有 My flows(2 flow)+New flow/Run/Edit/Stop 按钮全可点。但 Designer 7 菜单+Console Flows+Create flow 弹窗均无 Import；clipboard-set/get/clear 三条实测全 "not allowed"；现有 2 flow 的 Main 只做 Qty 校验（"row1 Qty=2,row2 Qty=1"）无 F6/PO/>>/Invoice 入口动作。故「加入口动作」缺剪贴板粘贴或 Import，需用户一次 Set-Clipboard 或我手动逐条插动作。
