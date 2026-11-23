# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 08:43（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：读 docs/handoffs/stage30-unified-po-grn-dispatcher.md 的「停机接续切面」；直接把已取回的 STAGE30_JSON_BINDING_NATIVE.txt 原生语法接到 stage31-po-gr-ipc 的唯一真实 helper，补生成可导入且默认关闭的 Main。不要再派语法侦察、重取子流程或新造镜像实现。绝不重做 PO26000778/PO26000785/GN26007060。
- **当前焦点**：PO Worker 与提交待核验语义已接线，主脑全量离线回归通过；现有 PO 子流程、统一 Main、GRN 整表回读源和真实 JSON 原生语法均已取回。双通道唯一文件 helper 主脑离线回归通过，但最新 PAD 产物仍不可导入规格、未合入 JSON/GRN、业务恒关闭；绝非一次 Run 完成。只新建非业务 JSON 语法准备 flow，未运行任何 flow、Worker、真实任务或新订单。
- **下一步**：① 用真实 JSON 动作接唯一 helper（prepare/complete），不要复用被拒 V2 共享 current.json/enter回执 ② 接 PO 实际草稿与 draft_id、真实空表/整表证据，并参数化 GRN 源及独立保存；不能非空 attestation 解锁 ③ 收紧 GR adapter 能力闸并补实际同一消费路径验收；固定队列生产者、统一锁路径及网站投递/ACK 实际部署状态 ④ 满足运行边界后才导入/启用并执行新的合法已审批订单，最终拿 PO+GRN 号。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重测已通过的 F6/Qty V4/Bridge v3.2/第一张 GRN；不新增 Mock 阶段；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）；重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- **对外简报**：采购单处理代码和防重复保护已通过离线测试，现有桌面流程与所缺语法都已取回；正在接成统一入口，尚未运行新订单，不能交员工直接使用。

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
