# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 18:23（本会话：离线结构 60/60 + 真机只读侦察完成；用户授权真实受控 TEST GRN Save 拿新单号）

## 1 当前焦点与下一步
- **接续锚点**：关键突破——`TJ_PO_GRN_INTEGRATION_TEST` 含 22/24 控件（8 PO 全齐 + 14 GR，缺 2 个 GR），PAD「Create a copy」会连控件一起复制；下一步=复制它→删其动作→粘已上机的剥包裹动作体→22 控件解析，剩 2 控件（Data Item 'Qty row 0'+Edit 'Editing control'）用拾取器抓（名字无数字后缀，可逐字匹配）。
- **当前焦点**：动作体已剥 FUNCTION 包裹并上机 Outbox（MAIN 83 行 6994B / GRN 449 行 27086B sha256 2decb747 / PO 458 行 27857B sha256 b04bfa94，与离线 artifact 一致）。桥 v3.3 已部署（clip_set 可用+记日志 sha256/bytes/time）。PAD 2.74 实测三堵死：文件导入无、FUNCTION 包裹粘贴静默丢、控件粘贴+Copy/Paste+collection(云门控 NonReachableEnvironment) 全不可用。现有 STAGE30_UNIFIED_IMPORT（动作已粘但 0 控件 49 错误）作废待重做。
- **下一步**：① 复制 TJ_PO_GRN_INTEGRATION_TEST→新 flow 继承 22 控件；② 删其动作、粘 Main + 新建 GRN/PO 子流程粘动作体；③ 拾取器抓缺的 2 控件（Qty row 0 / Editing control）；④ 24 控件齐→0 错误→CLOSED 门跑验证三函数+JSON 读取+result.json；⑤ 抓 PO grid/GR 日期/多行 Qty 缺失 selector + 补独立 Save + 批量 Run。
- **已排除/勿重试**：PAD 2.74 文件导入/拖放/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection(离线云门控) 均实测死路；不碰现有 flow/irsPOS；不重开 launch/clipboard-*；不重复收 PO26000776/绝不 Save GN26007060；不把离线测试当全自动 PASS。
- **对外简报**：自动入口的动作体已就绪，找到含 22/24 控件的旧流程可复制继承，只差抓 2 个控件就能跑起来验证。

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
