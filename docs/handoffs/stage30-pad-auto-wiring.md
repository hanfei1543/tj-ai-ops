# 任务交接单：Stage30 — PAD 全自动接线（pad-adapter.mjs 四接口 + 固定 Node Runner）

## 目标及完成标准
- 把第一张真实 GRN 已验证的流程固化成「无 Hermes 参与」的自动运行链路。
- 最终验收：从 Website 提交一张真实已审批收货任务 → IRS 自动生成 GRN → SQL 核验 → Website 自动显示 GRN Number，全程无需 Hermes AI 操作。
- 开发目标集中在真正可上线的自动运行链路，不交付设计文档、不新增 Mock 阶段。

## 已定结论与理由
- 第一张真实 GRN **GN26007060 已完成**（SQL 铁证，见下方证据）。
- pad-adapter.mjs 四接口（isReady/saveEntry/commitSave/readBack）当前纯占位，全部 throw PAD_NOT_CONNECTED。
- 触发方案（用户已核实官方支持）：Run URL `ms-powerautomate:/console/flow/run?workflowId=<实际FlowID>`。
  官方文档：https://learn.microsoft.com/en-us/power-automate/desktop-flows/run-desktop-flows-url-shortcuts
- 优先复用官方机制；只有实际不兼容才考虑受限 Task Scheduler 或其他本地触发方案。不先写自制 Agent Desktop 点击器。

## 批准边界（硬约束）
- **绝不对 GN26007060（PO26000784）再次 Save。**
- 不重测已通过的：IRS F6 选单、Qty V4、Bridge v3.2、第一张 GRN 流程。
- 不新增 Mock 阶段。
- 正常任务只能由固定 Runner + PAD 执行；Hermes AI 不参与日常点击。
- 复用已有 Durable Save Intent、防重复、NEEDS_REVIEW 机制。

## 执行顺序（8 步，按序）
1. 在真实 IRS Windows 服务器确认 PAD 安装类型、版本、登录状态、许可证、实际 Flow ID。
2. 优先验证官方 Run URL / PAD.Console.Host 触发指定 NO SAVE Flow（不写自制点击器）。
3. 检查外部运行确认弹窗、输入参数、runId、运行日志的实际行为。
4. 建 Windows 本地固定 Node Runner，把 Queue 任务映射为指定 PAD Flow，从 PAD 状态文件 + 独立 SQL 取结果。
5. 实现 pad-adapter.mjs 的 isReady/saveEntry/commitSave/readBack；复用 Durable Save Intent / 防重复 / NEEDS_REVIEW。
6. 正常任务只能由固定 Runner + PAD 执行。
7. 接通 Website Approved Receipt → Queue → PAD → IRS → SQL Readback → verified ACK。
8. 完成一次没有 Hermes AI 参与的端到端验收。

## 当前事实与证据
- GRN 铁证（独立 SQL post_readback，经 bridge `args ["sql","post_readback","PO26000784","4000/C17","2"]`）：
  row_count=2，document_found=true，line_count_matches=true，all_rows_same_doc=true，distinct_doc_nos=["GN26007060"]；
  行1 1010001000004 Qty3 @12.60；行2 1010001000002 Qty1 @19.76；GRH_ACCTCODE 4000/C17；GRH_Reference TEST-INV-784；GRH_PostDate/InvoiceDate 2026-11-22。
- pad-adapter.mjs 现状：/home/hermes/projects/TJ-AI-Ops/scripts/windows/gr-worker/pad-adapter.mjs（47 行，四接口 throw PAD_NOT_CONNECTED，isReady 恒 false）。
- 三接口契约见 docs/handoffs/STAGE29_PAD_HANDOFF.md（saveEntry→draft、commitSave→{saved,irs_grn_no}、readBack→evidence 全字段）+ stage28b-security-fix.md 第七节。
- bridge 通道：curl POST http://127.0.0.1:9000，双层信封。args 白名单（agent-desktop 子命令）、sql pre_save/post_readback、read/list/write 白名单。deploy 通道 C:\TJ_STAGE29\deploy-bridge.ps1（SHA 校验）。
- 已验证的录入流程（本轮跑通，供 pad-adapter 固化）：F6 开 PO 列表 → PAD flow 搜索 PO→关列表(btnOK arm)→点>>(sbAddAll)带入 2 行→写 Invoice(TEST-INV-784)；deInvoiceDate 用坐标点击+物理数字键(dd/MMM/yyyy 掩码，点进去带当前业务日期月/年只改日段)；Save=press f8 一次→Confirm「Save Goods Receive?」点 Yes 一次。

## 阻塞与避坑（已踩，勿重蹈）
- agent-desktop type/set-value 往 IRS 文本框输入三路死路（set-value 不响应 / type POLICY_DENIED / type--headed 焦点丢失）；deInvoiceDate(DevExpress DateEdit) 是例外，只能坐标点击+物理数字键。
- 剪贴板注入 PAD 死路；语义 click/select 画布动作 DevExpress 不支持；双击 POH_DOCNO row0 会关 frmSearch 但不带入。
- 重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- PO26000784 在 PO 列表 row 24（分页每页 12 行），须先搜索过滤让 row0 变目标 PO，不能固定点 row0。

## 下一步
- 第一步（新会话接续锚点）：经 bridge 实机确认 PAD 安装类型/版本/登录状态/许可证/实际 Flow ID（list-apps/list-windows/snapshot PAD Console + 读白名单文件），然后验证 Run URL 触发 NO SAVE Flow。
