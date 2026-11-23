# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22 23:26（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：复用 STAGE26 录入逻辑补 PO 侧 Save 路径。**第一动作 = 读 scratch/tj-auto-po/auto_po_current_state_report.md，然后合成「STAGE26 录入 + Save（Save/Yes 3/Close 2 selector 已收集）」完整 PO flow。绝不重做历史成功记录（PO26000778/PO26000785/GN26007060）。**
- **当前焦点**：PO 侧 SQL readback 已打通并验证——bridge 部署 post_readback_po 白名单（生产 SHA f4ee932d…），实测 sql post_readback_po PO-000011 → 回查 PO26000778（3 行明细）。commitSave 素材已备。剩：pad-adapter readBackPo 接线 + worker-core PO 类型 + PAD 合成统一 flow。
- **下一步**：① 补 PO 侧 Save 路径（Save 动作 + Save Intent + PO 侧 SQL readback 拿 PO Number + Website ACK）② 完成 GRN 统一 Main（saveEntry/commitSave 子流程；resp 分支验 req 需先加 IPC\req 白名单）③ 建统一 Dispatcher 一次 Run 依次处理 PO+GRN ④ 真实验收：自建订单直接跑，拿 PO Number + GRN 单号（用户全权授权）。
- **已排除/勿重试**：绝不对 GN26007060（PO26000784）再次 Save；不重测已通过的 F6/Qty V4/Bridge v3.2/第一张 GRN；不新增 Mock 阶段；agent-desktop type/set-value 往 IRS 文本框输入（三路死路，只有 deInvoiceDate 的 DateEdit 可坐标点击+物理数字键）；剪贴板注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）；重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- **对外简报**：第一张真实入库单做成了，单号 GN26007060，两行货、供应商、发票号、金额都核对无误，已写进生产账。现在开始把这条流程做成自动接线——以后收货不用 AI 每次手点，网站下单会自动跑机器人生成入库单。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md（统一 Dispatcher/Main：Auto PO 审计 + 两条成功记录 + 统一架构 + 下一步）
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

- [PROGRESS] Auto PO 现状实测完成（2026-11-23）：primary flow = TJ_STAGE26_AUTOPO_DEV（34 子流程，纠正历史文档误记的 V5_IRS_TEST）；STAGE26 子流程 368 动作 NO SAVE 动态录入护栏齐全；selector 全集收集（STAGE26 + Stage20C 15 控件 + 旧 flow_auto_po 的 Save/Yes 3/Close 2），Auto PO 录入逻辑非从零。详见 scratch/tj-auto-po/auto_po_current_state_report.md。
- [PROGRESS] PO Save 路径准备完成（2026-11-23）：post-save-readback-po.ps1 写好（SHA256=6a16cb5d…，按 POH_Reference 查 POH_DocNo 拿 PO Number）；commitSave 动作体+selector 素材（po_commit_save_material.md）；bridge 本地副本加 post_readback_po 白名单（node --check 通过）。两文件已 write 到 Outbox（bridge-postreadbackpo.js + post-save-readback-po.ps1，hash 一致）。待办：用户远程桌面复制 Outbox→C:\TJ_STAGE29 → args deploy → 验证 post_readback_po 通道。
- [机器铁证] bridge 部署 + post_readback_po 通道验证通过（2026-11-23）：生产 bridge.js SHA256=f4ee932d3628c1c80bc7d2a9773d3c47067eaf3ed9527e58d2df124303826b97（含 post_readback_po + validatePoRef）；实测 sql post_readback_po PO-000011 4000/C17 → 回查 POH_DocNo=PO26000778（供应商 4000/C17，3 行明细 1010001000002/1010001000004/1010002000006，Qty 各 1，Price 19.76/12.60/2.80）。PO readback 链路（按 Website PO ID 拿 IRS PO Number）已打通。
