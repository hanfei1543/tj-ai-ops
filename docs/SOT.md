# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 15:04（本会话：副本组装推进到 5 子流程——删光旧动作+粘三动作体+补建 Add_Item/UOM+声明输入参数；剩 6 错误）

## 1 当前焦点与下一步
- **接续锚点**：真实出队锁已全放开（DB：tj_gr_tasks 的 mock_only check 放开+ tj_gr_task_payload 改 false + tj_gr_receipt_release 改 false；代码：gr-dispatch-core mode 推导真相源 payload.task.mock_only + 派单 SQL 去掉 mock_only=true + 网站 assertTaskIdentity 放开，测试 420/420，commit c243fe1）。建测试单进行中：网站 PO-000030（po_header_id=e80deee0-e1fd-4f0c-8b82-a431f2b71b7d、po_line_id=2a9cea98-232a-4408-9062-31d5c1d7c48c）+ 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80、receipt_line_id=8c681781-b69b-4a62-89c1-d8730a80ba12，status=draft）已建；IRS 测试 PO 子代理 deleg_15373b78 因 DeepSeek 余额耗尽失败（HTTP 402），但已推进到：关草稿（F4 不保存）→ Vendor→Purchase Order 点开→IRS 停在空白新 PO 表单（未填供应商/货品、未 Save、无 PO 号）。下一步 = 续建 IRS 测试 PO（空白表单填 4000/A25 + 货品 1050006000757 Qty10 Price16.40 + Save 拿 PO 号）→ mapping_set → submit → approve → release → 派单 → 端到端拿 GRN 号。
- **当前焦点**：跑真实第一张 GRN 测试单（用户授权自建、不介意 IRS 留测试记录、只要 GRN 号）：执行端就绪 + 真实锁放开 + 网站 PO/收货单草稿已建，等 IRS 测试 PO 号回来做映射+审批+放行。
- **下一步**：① 收 IRS 测试 PO 号（子代理 deleg_15373b78）→ mapping_set{po_header_id, irs_po_no, evidence} ② receipt_submit{id,revision} → receipt_approve → receipt_release（用 tohgl@tj-preview.internal 账号，密码见项目记忆 preview-site-login.md）③ 派单 node scripts/tj-gr-dispatch.mjs --once（投真实单到 GR_Queue\Pending）④ worker claim → PAD 录入 Save（闸门 OPEN，需 IRS 有测试 PO）→ readback → 拿 GRN 号。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）；**点 Run 前必须先切到 Main tab——选中子流程 tab 点 Run 只跑该子流程，不跑 Main 循环（心跳不刷新、无报错、stderr 不生成，易误判 flow 没跑）**；**不碰业务单 PO26000787（未保存收货草稿，已关不保存）/PO15000367（历史单）——测试单全部自建**；agent-desktop click 直接用 snapshot ref 会 AMBIGUOUS_TARGET，必须先 find --exact 拿唯一 ref 再 click。
- **对外简报**：执行端全打通、真实锁也放开了。正在建一张测试收货单跑真实第一张 GRN，网站 PO 和收货单草稿已建好，等 IRS 里建好测试采购单后就能审批放行、跑出 GRN 单号。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main；本轮 2026-11-24 停机切面已更新）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.5 已部署（C:\irs\bridge.js sha256 49766096，新增 worker_ctl 受控维护通道 + write 白名单扩 C:\TJ_STAGE29\worker）。worker Stage30 v5 已部署 C:\TJ_STAGE29\worker\（18 文件 + .env + manifest，node v26 跑 --loop）。helper 两文件在 GR_Queue\IPC\_tj_ipc\helper。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.4（sha256 b7da6416）已替换。worker 自启任务 TJ-Worker-Autostart（ONLOGON）已建，与 TJ-Tunnel-Autostart 隔离。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970），5 子流程已建已保存；旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- [PROGRESS] 真实出队锁已全放开：DB 三层（tj_gr_tasks mock_only check 放开+task_payload 改 false+receipt_release 改 false）+ 代码三层（dispatcher mode 推导 payload.task.mock_only + 派单 SQL + 网站 assert），测试 420/420。建测试单进行中：网站 PO-000030 + 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80）已建，IRS 测试 PO 子代理 deleg_15373b78 因 DeepSeek 余额耗尽失败（HTTP 402），停在 IRS 空白新 PO 表单。测试数据：供应商 4000/A25，货品 1050006000757（5861AC CZ CYLINRICAL LOCK）Qty10 Price16.40，invoice TEST-INV-001。不碰业务单 PO26000787/PO15000367。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:301df64840b3d1fd3afa -->
## CLI 自动交接状态

- 时间：2026-11-24T15:04:17+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/301df64840b3d1fd3afa.json`
- 原会话：`20261124_140201_d1470c`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
