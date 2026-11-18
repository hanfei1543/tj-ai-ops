# 任务交接单：Stage29F 真实 IRS 未保存录入 + Stage29G 保存前准备

## 目标及完成标准
- 用户决定不建 VM/测试账套，改用现有生产公司 iReliance 做受控未保存录入测试。
- 完成标准：真实 GR 界面 Qty、Invoice/DO、真正 GR Date 写入验证 + 未保存网格独立回读；全程禁止 Save/Yes/Post，不得产生库存变动。

## 已定结论与理由
- 只读 SQL 选定 PO26000784（Reference PO-000026，供应商 4000/C17，POH_Status 空=open）：
  1010001000004 VSL500-B 500ML Qty 3/已收 0/剩余 3/12.60（单行 Qty 首选）、1010001000002 A01 600CC Qty 1/已收 0/剩余 1/19.76。
- GoodReceiveDTL(PO26000784/785)=0 行 → 无先收货；PO26000780/GN26006923 已整单收货，排除不重复收货。
- 生成完整 PAD 原生 TXT：9 个已验证 selector（F6 流 8 个 + Stage10 流 txtInvoiceNo），无虚构控件；硬禁 Save/F8/Yes/Post。
- 静态审核通过：IF/END 20/20 平衡，无未知 selector 引用，Save/Post/commitSave/CALL Main 动作=0。
- Stage29G 保存前准备离线完成（13 测试通过）：Save Intent 持久化、不确定结果禁重复提交、receipt_event_id 去重、独立 GRN 回查设计。

## 批准边界
- 未授权真实 GRN Save/Yes/Post、修改生产数据库/库存/正式 SOT（本交接归档除外）、启动 Worker。
- 本轮只做只读 SQL、生成真实 selector 的 PAD TXT、静态审核、隔离目录文件交付。
- 未亲自驱动生产 IRS 界面（营业中 POS、窗口最小化、无已验证 GUI 通道）；实机步给一次性运行方法。

## 当前事实与证据
- ZIP 已交付 Windows 隔离目录：C:\Users\Administrator\Desktop\operation\GR_Queue\Pending\qa-stage29fg\STAGE29F_REAL_IRS_UNSAVED_ENTRY_V1.zip
  SHA256=57f52f182d5e7ae9540c6bc816e1afa4814ed6bfb1a79071ee0c1fa8b0718dee（303,689 字节），桥读回 SHA 一致，Pending 顶层无可执行 task。
- ZIP 内：STAGE29F_REAL_IRS_UNSAVED_ENTRY_V1.txt（13 控件合并 ControlRepository）、IMPORT_AND_RUN.txt、RUNMETHOD.md、SHA256SUMS.txt。
- 本地 TXT：/home/hermes/worktrees/TJ-AI-Ops-stage29f-safe-input/scripts/windows/gr-worker/stage29f-real-irs-unsaved.txt
- 运行方法：/home/hermes/projects/TJ-AI-Ops/private/stage29f-unsaved-entry/20261117T105117Z/RUNMETHOD.md
- Stage29G 回查设计：同目录 STAGE29G_READBACK_DESIGN.md
- 只读 SQL 证据：private/stage29f-unsaved-entry/ 下 po-select.json、schema.json
- 合并 Repository 源：private/stage29f-mapping/20261117T073835Z/ 下 GRN_F6_*.txt 与 GRN_Stage10_*.txt

## 阻塞与避坑
1. Qty 单元格 selector 从未捕获——现有流只抓 Description row 0/1/2 和 Qty/UOM 表头；不能点 Description 列冒充数量列，需实机捕获一次。
2. 真正 GR Date 控件未识别——表单只确认 deInvoiceDate（=Invoice Date，不是收货日期）；收货日期字段 selector 未捕获，不得猜。
3. 之前确认的 PAD binding=true/source_verified=true 是 Mock Excel→变量绑定，不是真实 IRS 界面 Qty/Invoice/GR Date 写入；这三项写入在旧流程里从未实现或验证。

## 下一步
1. 用户按 IMPORT_AND_RUN.txt 跑一次未保存录入测试（同一次会话内含 Qty + GR Date 两次控件捕获合并为一遍）。
2. 回传：弹窗各步 True/False、网格 TSV、Qty 单元格 selector、真正 GR Date 控件 selector（或"无 GR Date 控件"确认）。
3. 据回传补 Qty/GR Date 写入路径并标 UNVERIFIED→待实机复验；在此之前不宣称任一写入 PASS。

## 按需读取
- docs/SOT.md、docs/SOT-full.md
- docs/handoffs/stage29fg-qa-delivery.md（旧 Bridge 隔离交付，供对照）
- docs/handoffs/stage29-pad-task-handoff.md、docs/handoffs/STAGE29_PAD_HANDOFF.md
