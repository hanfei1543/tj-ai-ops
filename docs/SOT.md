# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22 06:48（SQL 复核 + Flow 重建 + PAD 两入口实测）

## 1 当前焦点与下一步
- **接续锚点**：重跑入口 flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED`——先 `press f6 --app irsPOS.exe --headed` 打开 PO 列表并 find 验证 `Purchase Order List` 窗口稳定出现、等几秒，再点 Designer 的 Run（StartFlowButton 坐标约 903,259），观察选单（点 POH_DOCNO row 0 选中行→点 OK→明细两行带入）。
- **当前焦点**：[机器铁证·本轮] 三处 flow 编辑已核实（入口 flow #122 Send keys = TEST-INV-784；V4-Copy #9 Q29_TargetQty=3；V4-Copy #108 正则 row1 Qty 期望 2→3）；入口 flow 已补「点 Data Item 'POH_DOCNO row 0' 选中行」动作（#72 Then 块现为 点行→点OK，原缺此步直接点 OK 导致 IRS 打开空白 PO 窗体 frmPurchaseOrder 而卡住，已保存 Status:Ready）；SQL pre_save PASS（PO26000784 无历史 GRN·剩余 VSL500-B=3/A01=1·合计 57.56·供应商 4000/C17）；agent-desktop 往 IRS 文本框输入仍死路（type 语义 POLICY_DENIED、type --headed 焦点丢失，已复测确认），搜 PO 只能靠 PAD flow；Save=F8（Ribbon Save 按钮）；GR Date 系统自动写 GRH_PostDate；`>>` 带入后 Qty 默认 [1,1]（SOT-full 铁证 before_qty=[1,1]），需 V4 修正到 [3,1]。
- **下一步**：① 重跑入口 flow（press f6 后确认 Purchase Order List 窗口稳定打开再跑）② 观察点行→点OK→明细两行带入 ③ 读 grid 两行 Qty（预期 [1,1]）→ 跑 V4-Copy 改 Qty→[3,1] ④ SQL pre_save 复核 ⑤ press f8 Save（一次）⑥ post_readback 拿 GRN Number。
- **已排除/勿重试**：剪贴板 Set-Clipboard→PAD Paste 注入（死路）；Agent Desktop type/set-value/type--headed 往 IRS 文本框输入（三路死路，已复测）；File→Import；Console 无 Import；clipboard-set/get/clear（桥拦）；结果不明禁第二次 Save；语义 click/select 打开 flow（DevExpress grid 不支持，须 mouse-click --xy 抢前台后 double-click）。
- **对外简报**：数据库确认这张单干净、数量对得上（3 支 + 1 支 = 57.56）。机器人流程的三处文字改好了（发票号、数量目标从 2 改 3）。但跑入口流程时卡在「选单」——它漏了「先点中采购单那一行」这步，直接点确定就弹了个空白窗口。已经补上这步。下一步重跑入口流程，选单成功后改数量、保存、拿单号。
- **[待核实]** `>>` 带入后 Qty 默认值（推断 [1,1]，待实跑确认）；补丁后「点行→点OK」是否把明细两行正确带入（未重跑验证）；press f8 后是否有 Yes/Post 确认弹窗（保存机制细节待 Save 时观察）；PO List 搜索框 selector 稳定性（第二次跑 searchFound=False，疑 press f6 timing，需确认列表稳定后再跑）。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] 2026-11-22 三处 flow 编辑核实完成（入口#122=TEST-INV-784、V4-Copy#9 Q29_TargetQty=3、V4-Copy#108 Qty期望3）；重跑入口 flow 卡在点 OK 后（打开空白 PO 窗体 frmPurchaseOrder），根因=MAIN_FIXED 缺「点 POH_DOCNO row 0 选中行」动作直接点 OK；已补该动作（#72 Then 块=点行→点OK，保存 Status:Ready，未重跑验证）。agent-desktop 往 IRS 输入三路死路复测确认（type 语义 POLICY_DENIED、type --headed 焦点丢失）。SQL pre_save PASS。
