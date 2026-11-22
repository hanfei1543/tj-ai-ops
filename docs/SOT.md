# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：Stage30 全自动接线启动。**第一动作 = 经 bridge 实机确认 PAD 安装类型/版本/登录状态/许可证/实际 Flow ID，再验证 Run URL `ms-powerautomate:/console/flow/run?workflowId=<FlowID>` 触发 NO SAVE Flow。**
- **当前焦点**：第一张真实 GRN **GN26007060 完成**（SQL 铁证），转入全自动接线（用户已定官方 Run URL 方案 + 8 步顺序 + 验收标准，详见 REQUIRED 交接单）。IRS 停在 GRN 报表预览窗口待关。
- **下一步**：① 实机确认 PAD 环境 + 拿 Flow ID ② 验证 Run URL / PAD.Console.Host 触发 NO SAVE Flow（不写自制点击器）③ 建 Windows 固定 Node Runner → 实现 pad-adapter.mjs 四接口 → Website→Queue→PAD→IRS→SQL→verified ACK 端到端验收。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重测已通过的 F6/Qty V4/Bridge v3.2/第一张 GRN；不新增 Mock 阶段；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）；重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- **对外简报**：第一张真实入库单做成了，单号 GN26007060，两行货、供应商、发票号、金额都核对无误，已写进生产账。现在开始把这条流程做成自动接线——以后收货不用 AI 每次手点，网站下单会自动跑机器人生成入库单。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-pad-auto-wiring.md（全自动接线 8 步 + Run URL 方案 + 验收标准 + 安全边界）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md（第一张 GRN GN26007060 已交付）
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] [机器铁证] 第一张真实 GRN 完成 **GN26007060**（SQL post_readback 亲自验证：2 行 Qty3/1、Price 12.60/19.76、供应商 4000/C17、Reference TEST-INV-784、PostDate/InvoiceDate 2026-11-22、单文档无重复）。deInvoiceDate 填法=坐标点击(mouse-click --xy 1440,262 --headed)+物理按 2 次 2+tab（掩码 dd/MMM/yyyy，点进去带当前业务日期月/年只改日段）；Save=press f8 一次→Confirm「Save Goods Receive?」点 Yes 一次。子代理 deleg_00b4cf4b 执行，纪律正确（无重复 Save/无盲按回车）。
- [PROGRESS] F6 选单根因修正：搜索框 selector 稳定(Id=txtSearch)勿改；searchFound=False 是 flow 不含 F6；真正根因是选行单击应改双击；已打通 agent-desktop 驱动 PAD 改动作通道（focus-window/--headed double-click/搜索 set-value/画布 option name 可读/scroll listbox），已打开动作属性面板确认 Click type 下拉框位置。
- [PROGRESS] 本会话档二：目标 flow 实为 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED（非 V4 Copy）；#73 Click type 改双击又改回单击（双击把 frmSearch 关掉但不带入 PO）；插入 OwnText 前置核对（GetElementDetails Own Text→AttributeValue + If AttributeValue<>F_IRSPO→Stop flow）并保存；搜索过滤实测生效、SQL pre_save 已核 PO26000784 正常；最终确认正确流程=「关 PO 列表(arm)→点>>(sbAddAll)带入明细」，已实测点 >> 后明细 2 行。flow 剩余 bug：click row0+OK 没 arm PO + >> 被 txtPO 校验(错 selector Edit '...ad1 11')挡住。
- [PROGRESS] 档二续：读回 flow #55~#115 结构——OK=button[Id=btnOK]、>>=button[Id=sbAddAll]、txtPO=pane[Id=txtPO]>edit（selector 其实正确，非错 selector）；>> 被 F_POFieldExact 门拦住；根因是多余「Click POH_DOCNO row 0」选行动作（用户不点行）。已删除该动作 166→165 并保存读回确认。正跑 NO SAVE 回归（deleg_b24eb11d）验证「搜索→关列表→点>>」自动走通。
