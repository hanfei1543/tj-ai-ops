# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-23 23:46（本会话：真机复制继承路线打通——副本 STAGE30_UNIFIED_IMPORT_V2 建成 + 22/24 控件精确验证；未删动作未粘动作体）

## 1 当前焦点与下一步
- **接续锚点**：副本 `STAGE30_UNIFIED_IMPORT_V2` 已建成（Console Create a copy 继承 22 控件，库内搜索精确验证 22/24 命中，缺 `Data Item 'Qty row 0'` + `Edit 'Editing control'`）。新会话第一动作 = 在副本 Designer 删光 Main 8 动作 + 59 旧子流程 → clip_set 粘三个动作体 → 验证 22 控件解析只剩 2 错误。
- **当前焦点**：真机 PAD 复制继承路线打通（Create a copy 会连控件一起复制，原件 22/24 控件原样继承到副本，精确名逐条搜 22 命中 2 缺失与离线预期一致）。
- **下一步**：① 删光副本 Main 8 动作 + 59 旧子流程；② clip_set 设 `STAGE30_MAIN.body.txt` 粘 Main（83 动作）+ 新建 `STAGE30_GRN_ENTRY`/`STAGE30_PO_ENTRY` 子流程粘 GRN/PO body（449/458 动作）；③ 验证 22 控件解析只剩 2 错误；④ 拾取器抓 `Qty row 0` + `Editing control` 凑满 24；⑤ 0 错误 → CLOSED 门验证三函数+JSON+result.json；⑥ 抓 PO grid/GR 日期/多行 Qty 缺失 selector + 补独立 Save + 批量 Run。
- **已排除/勿重试**：PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection(云门控 NonReachableEnvironment) 均实测死路；Create a copy 前须先关原件 Designer（否则 Edit/Rename/Delete/Create a copy 全 disabled，仅 Run 可用）；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不 Run 不 Save；不把离线绿灯当全自动 PASS。
- **对外简报**：统一 Main 的控件继承这条路走通了——已复制出一份含 22 个控件的副本，只差删掉旧动作、粘上新动作体，再抓 2 个控件就能跑验证。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main：Auto PO 审计 + 两条成功记录 + 统一架构 + 下一步；本轮 23:45 停机切面已更新）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md（第一张 GRN GN26007060 已交付）、stage30-pad-auto-wiring.md（Run URL 方案，PREMIUM_AUTO 预留）
- 部署记录：bridge v3.3 已部署（C:\irs\bridge.js sha256 634b4a92，clip_set 白名单 Outbox + 日志 sha256/bytes；clip-from-file.ps1 sha256 f0717a96）。SQL pre_save/post_readback/post_readback_po 通道 LIVE。deploy-bridge.ps1 在位 hash 67a14b18。
- 动作体（已上机 Outbox，剥 FUNCTION 包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B sha256 2decb747 / STAGE30_PO_ENTRY.body.txt 27857B sha256 b04bfa94。
- 副本：STAGE30_UNIFIED_IMPORT_V2（Console 可见，Designer 窗口 w-3149970），继承原件 22 控件；旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- (空)
