# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 14:02（本会话：副本组装推进到 5 子流程——删光旧动作+粘三动作体+补建 Add_Item/UOM+声明输入参数；剩 6 错误）

## 1 当前焦点与下一步
- **接续锚点**：桥 v3.4 已部署（C:\irs\bridge.js sha256 b7da6416…）+ helper 两文件已写 GR_Queue\IPC\_tj_ipc\helper（run.ps1 1132B / helper.mjs 38979B，读回 sha 一致）。真机 Run 触发链路已核实：worker（node worker.mjs）在目标机跑，任务来源=GR 走 Supabase tj_preview.tj_gr_tasks（RPC claim）+ PO 走推送器写 PO_Queue\Pending 的 XLSX；PAD 只是执行器被 worker 经 IPC 驱动。网站最新版=预览分支 feature/stage28-employee-auth（https://491aaf2e.tj-ai-ops.pages.dev，有登录+合并PO+统一收货，登录凭据见项目记忆 preview-site-login.md），生产 main 仍旧版无登录。下一步 = 先确认目标机 worker 状态（node worker.mjs 是否在跑 + .env 授权开关就绪），再真机 Run 自建 PO→GRN 拿 GRN 单号。
- **当前焦点**：真机 Run 前的最后确认——worker 是否已在目标机跑、任务从哪投递、网站推 vs worker 投递的分工；然后 PAD Run 自建 PO→GRN 拿 GRN 单号。
- **下一步**：① 确认目标机 worker 状态（node worker.mjs 是否在跑、.env 是否配好 TJ_PO_ALLOW_REAL/TJ_GR_EXECUTOR 等）② 真机 Run 自建 PO→GRN 拿真实 GRN 单号（sql post_readback 核对）③ 结果回写网站显示（收货单列表/详情页已建，缺回写接线）。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）。
- **对外简报**：桥和助手程序都部署好了（桥升级到 v3.4，两个助手文件已写到目标机并核对一致）。下一步就是真机跑第一张自建收货单，拿 GRN 单号。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main；本轮 2026-11-24 停机切面已更新）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.4 已部署（C:\irs\bridge.js sha256 b7da6416…，WRITE 白名单加 GR_Queue\IPC\_tj_ipc）；helper 两文件已写 GR_Queue\IPC\_tj_ipc\helper（tj-ipc-run.ps1 / tj-ipc-helper.mjs）。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.3（sha256 634b4a92）已替换。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970），5 子流程已建已保存；旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- [待核实] 桥v3.4+helper已部署、预览网站登录凭据与真机Run触发链路均已核实（worker在目标机跑，Run前先确认其状态）
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:083e5bd3b9a2214dfefc -->
## CLI 自动交接状态

- 时间：2026-11-24T14:02:01+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/083e5bd3b9a2214dfefc.json`
- 原会话：`20261124_130735_76fec4`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
