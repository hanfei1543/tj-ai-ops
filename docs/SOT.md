# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 06:09（本会话：副本组装推进到 5 子流程——删光旧动作+粘三动作体+补建 Add_Item/UOM+声明输入参数；剩 6 错误）

## 1 当前焦点与下一步
- **接续锚点**：副本 `STAGE30_UNIFIED_IMPORT_V2` 已 5 子流程（Main 83 + GRN_ENTRY 435 + PO_ENTRY 450 + IRS_Add_Item 8 + IRS_Select_UOM 7），输入参数 TargetItemCode/TargetUOM 已声明并保存，剩 6 错误（2 Global-args + 4 控件缺失）。第一动作 = 改文本消除 2 Global-args：IRS_Add_Item 内 `TargetItemCode`→`G_PLineItemText`、IRS_Select_UOM 内 `TargetUOM`→`G_PLineUomText`，PO_ENTRY 334/343 的 CALL 去参数（`CALL IRS_Add_Item` / `CALL IRS_Select_UOM`）→ 重粘两子流程 + 改 PO 两处 CALL。
- **当前焦点**：统一 Main 已完整粘进副本（5 子流程全建好并保存），卡在「子流程 scope=Global 不支持输入参数」+「Qty row 0 / Editing control 两控件未抓」。
- **下一步**：① 改文本全局变量消除 2 Global-args（或手动把 Scope 改 Local）② 拾取器抓 Qty row 0 + Editing control 凑满 24 控件 ③ 0 错误 → CLOSED 门验证三函数+JSON+result.json ④ 抓 PO grid/GR 日期/多行 Qty 缺失 selector + 补独立 Save ⑤ 真机批量 Run 自建 PO→GRN 拿真实 GRN 单号（用户 2026-11-24 全权授权：可直接 Save，最终要 GRN 单号）。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS。
- **对外简报**：统一入库的五个子流程已全部装进副本并保存，只剩两个小卡点——子流程参数设置和两个控件没抓，解决后就能真机跑出自建 GRN 单号。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main；本轮 2026-11-24 停机切面已更新）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：bridge v3.3（C:\irs\bridge.js sha256 634b4a92，clip_set 白名单 Outbox）。SQL pre_save/post_readback/post_readback_po LIVE。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970），5 子流程已建已保存；旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- (空)
