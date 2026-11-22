# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22 08:51（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：诊断 PO 带入失败——PO26000784 在 PO 列表 row 24（最后一页），flow 固定点 `Data Item 'POH_DOCNO row 0'`（首行=PO15000005）点错行；需确认搜索框输入 PO26000784 后列表是否过滤到 row 0，以及点 OK 后正确的带入方式。
- **当前焦点**：[机器铁证·本轮] 重跑入口 flow（补选中行后）：searchFound=True/searchEntered=True/poRowFound=True/okClicked=True（补丁生效，flow 不再卡住能跑完），但 poFieldFound=False/poExact=False → STATUS=NEEDS_REVIEW/REASON=PO_FIELD_NOT_EXACT，明细 0 行未带入；Invoice 空。新发现：PO26000784 在 PO 列表 **row 24**（升序分页每页 12 行，最后一页），首行是 PO15000005；flow 点「POH_DOCNO row 0」= 固定第 0 行，选错行。搜索框过滤是否生效未验证（agent-desktop type 死路，无法手动输搜索词）。IRS 现场证据落盘 .stage29f_rerun_evidence.json。
- **下一步**：① 诊断 PO 带入失败：确认搜索框输入 PO26000784 后列表是否过滤到 row 0（PAD 的 PopulateTextField 是否触发过滤）② 若过滤不生效，改 flow 搜索后选中正确行（翻页到 row 24 或改用 POH_DOCNO 值匹配）③ 带入成功后读 grid 两行 Qty → 跑 V4-Copy 改 Qty→[3,1] ④ SQL pre_save 复核 ⑤ press f8 Save（一次）⑥ post_readback 拿 GRN。
- **已排除/勿重试**：剪贴板 Set-Clipboard→PAD Paste 注入（死路）；Agent Desktop type/set-value/type--headed 往 IRS 文本框输入（三路死路，已复测）；File→Import；Console 无 Import；clipboard-set/get/clear（桥拦）；结果不明禁第二次 Save；语义 click/select 打开 flow（DevExpress grid 不支持，须 mouse-click --xy 抢前台后 double-click）。
- **对外简报**：流程补上「点中那一行」后能跑通了（之前卡住，现在能走完），但选中的还是错的那一行——采购单 784 排在列表最后面第 24 行，流程却固定点第 0 行（第一行是别的单号 15000005），所以带进去的东西不对。下一步让它选对行。
- **[待核实]** 搜索框输入 PO26000784 后 PO 列表是否过滤到 row 0；点 OK 后 GR 单 txtPO 字段为何不更新（poFieldFound=False 根因）；flow 点 row 0 是错行（PO26000784 实际在 row 24）。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- (空)
