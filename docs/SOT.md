# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 15:04（本会话：副本组装推进到 5 子流程——删光旧动作+粘三动作体+补建 Add_Item/UOM+声明输入参数；剩 6 错误）

## 1 当前焦点与下一步
- **接续锚点**：worker 就绪（桥 v3.5 worker_ctl 通道 + Stage30 v5 部署启动 pid 13176 + 自启 TJ-Worker-Autostart，专用 executor tj-worker@tj-preview.internal）。但用户已点 STAGE30_UNIFIED_IMPORT_V2 的 Run 后，heartbeat 仍是 11-22 旧值未刷新——Main 循环（STAGE30_MAIN.body.txt：LOOP 1..1e9 调 helper prepare，helper prepare 会写 heartbeat）没真正跑起来。下一步 = 诊断 Main Run 为何没刷新心跳（用户在 Console 还是 Designer 点的、Run 报什么错），再打通真实任务闭环。
- **当前焦点**：业务闭环卡在「Main 循环没刷新 heartbeat」——用户点了 Run 但心跳未变，需先查清 Run 在哪点/为何没进循环，再谈真实任务。
- **下一步**：① 诊断 Main Run：确认用户在 Console 还是 Designer 点的 Run + 读 Run 报错（Designer w-3149970 是焦点、Console 停在 Get started 页）② 让 Main 循环真正跑起来（heartbeat 刷新为证）③ 真实任务闭环：派单程序放开 mock_only=false + 网站放行真实收货单 → worker claim → PAD 录入 → Save → SQL readback → Website ACK。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）。
- **对外简报**：worker 已装好、跑起来、开机自启了。但员工点了一次 Run 后心跳没刷新，说明 PAD 主流程还没真正跑起来，正在查是点错地方还是流程报错。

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

- [待核实] 点 Run 后 heartbeat 未刷新，推断 Main 未真正执行 helper prepare，待查 Run 位置与报错定真因。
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
