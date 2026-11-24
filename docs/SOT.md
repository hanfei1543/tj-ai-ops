# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 06:09（本会话：副本组装推进到 5 子流程——删光旧动作+粘三动作体+补建 Add_Item/UOM+声明输入参数；剩 6 错误）

## 1 当前焦点与下一步
- **接续锚点**：真机重粘已完成——副本 STAGE30_UNIFIED_IMPORT_V2 现有 7 子流程（Main 87 + STAGE30_PO_ENTRY 487 + STAGE30_GRN_ENTRY 528 + STAGE30_PO_COMMIT 117 + STAGE30_GRN_COMMIT 94 + IRS_Add_Item + IRS_Select_UOM），43 全局变量已自动建好，错误仍 4 条=仅 STAGE30_GRN_ENTRY 469-475 的 `Data Item 'Qty row 0'`×2 + `Edit 'Editing control'`×2 控件缺失。第一动作 = 用户真鼠标抓这 2 控件（deleg_4ab2d1f9 正在摆 Goods Receive + 开拾取器；抓完 0 错误）→ 部署桥 v3.4/helper → 真机 Run 自建 PO→GRN 拿 GRN 单号。
- **当前焦点**：上机阶段收尾——抓 2 控件（用户手动，拾取器准备中）+ 部署桥 v3.4/helper + 真机 Run。
- **下一步**：① 抓 Qty row 0 + Editing control（用户真鼠标悬停+点击，拾取器摆好后通知，约 1 分钟）② 部署桥 v3.4（用户复制 Outbox\bridge-v3.4.js 到 C:\TJ_STAGE29 → `args deploy`，读回 sha256 b7da6416…）+ 写 helper tj-ipc-run.ps1/tj-ipc-helper.mjs 到 GR_Queue\IPC\_tj_ipc\helper ③ 0 错误 → 真机 Run 自建 PO→GRN 拿真实 GRN 单号（sql post_readback 核对）④ 结果回写网站显示（收货单列表/详情页已建，缺回写接线）。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）。
- **对外简报**：流程代码和保存逻辑已全部改好并粘进 PAD（7 个子流程，错误只剩 2 个控件缺失），这一步需要你手动点两下鼠标抓控件；之后部署桥和助手、真机跑出第一张自建 GRN 单。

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

- [PROGRESS] 2026-11-24 子代理 deleg_a2ca4545 完成真机重粘：Main 87/PO_ENTRY 487/GRN_ENTRY 528 动作重粘 + 新建 STAGE30_PO_COMMIT(117)/STAGE30_GRN_COMMIT(94) + 43 变量自动建好，错误仍 4 条（仅 Qty row 0×2+Editing control×2 控件缺失，留给手动抓）。顺修 GRN_COMMIT 的 UIAutomation.PressButton 双段写法并重传 Outbox。已派 deleg_4ab2d1f9 准备抓控件（摆 Goods Receive+开拾取器）。
