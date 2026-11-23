# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 10:47（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：读统一交接单停机切面及唯一helper包REPORT，先把GR录入从空G_InputXlsx的旧工作簿依赖改为当前payload.scope.lines直接绑定，保持业务关闭，再补PO实际草稿/整表接线。不要再重做消息骨架、重取源码或重做历史单。
- **当前焦点**：真实JSON→唯一helper→同session Main/CALL GR→单结果回执已离线接通，完整候选含原字节ControlRepository且所有引用覆盖；主脑复测通过。业务仍关闭：PO录入/草稿证据尚未合入，GR输入feed/日期/多行Qty/独立保存未接，未真机导入，绝非全线跑通。
- **下一步**：① GR用当前payload.scope.lines替代旧工作簿中间层，保持关闭并验证同一消费路径 ② 补PO当前请求变量绑定与真实draft_id/空表/整表证据，以及GR日期/多行数量/独立保存与持久审批 ③ 收紧GR能力闸、固定生产者与统一锁，实查网站投递/ACK ④ 满足运行边界后完成目标机导入/语法验收，再用新审批订单拿PO+GRN号。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重测已通过的 F6/Qty V4/Bridge v3.2/第一张 GRN；不新增 Mock 阶段；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）；重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- **对外简报**：统一入口消息接线和入货子流程已合成完整候选并通过离线复测；采购单实际录入、入货日期和保存仍待接通，尚未真机运行或生成新单。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main：Auto PO 审计 + 两条成功记录 + 统一架构 + 下一步）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建：循环骨架 + 参数化录入 + Save + SQL 核对，含批准边界/避坑/下一步）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md（第一张 GRN GN26007060 已交付）、stage30-pad-auto-wiring.md（Run URL 方案，PREMIUM_AUTO 预留）
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- (空)
