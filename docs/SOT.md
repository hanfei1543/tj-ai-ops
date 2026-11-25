# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 22:13（本会话：GRN_ENTRY 修复粘贴 572 动作 0 错误 + 桥 v3.7 部署 + halt 已清 + 切 Main 待点 Run）

## 1 当前焦点与下一步
- **接续锚点**：真实出队锁已全放开（DB：tj_gr_tasks 的 mock_only check 放开+ tj_gr_task_payload 改 false + tj_gr_receipt_release 改 false；代码：gr-dispatch-core mode 推导真相源 payload.task.mock_only + 派单 SQL 去掉 mock_only=true + 网站 assertTaskIdentity 放开，测试 420/420，commit c243fe1）。建测试单进行中：网站 PO-000030（po_header_id=e80deee0-e1fd-4f0c-8b82-a431f2b71b7d、po_line_id=2a9cea98-232a-4408-9062-31d5c1d7c48c）+ 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80、receipt_line_id=8c681781-b69b-4a62-89c1-d8730a80ba12，status=draft）已建；IRS 测试 PO 已建成 PO26000795（子代理 deleg_8a64daf7，供应商 4000/A25 + 货品 1050006000757 Qty10 单价16.40，Save 后按单号重载回读核对）。网站侧 mapping_set(irs_po_no=PO26000795)→receipt_submit→approve→release 全过；真实任务 7f141006-3f1b-4238-bfdf-fa779562cb7a（mock_only=false）已派单到 GR_Queue\Pending、worker 已 claim（attempt=1）。新阻塞已定位：不是「saveEntry 未激活」——helper 心跳的 dispatcher_prep_only=true/save_entry=false 是静态标志（helper 恒写，非真闸门）；真闸门是动态复合闸门且实测已过（pad_status.txt：GATE=OPEN、GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK）。worker 草稿失败真因 = GRN_ENTRY 子流程缺「Goods Receive 导航 + F6 打开」（PO_ENTRY 有 Vendor→Purchase Order 导航，GRN_ENTRY 没有），IRS 当时停在 PO26000795（非收货界面）→ F6_VENDOR_PO_MISMATCH；另缺 deInvoiceDate 日期填写。下一步 = 给 GRN_ENTRY 补导航+F6+日期 → 生成 FUNCTION 包 → clip_set+粘贴到 GRN_ENTRY 子流程 tab → 解除 halt → worker_ctl restart 重跑 task 7f141006。
- **当前焦点**：跑真实第一张 GRN 测试单（IRS PO26000795）。saveEntry 失败根因已定位并修复：GRN_ENTRY entry 段缺「展开 PO Information 面板」步骤 + 多处陈旧 selector（PO 字段/Invoice No 用 WindowsForms10.EDIT 占位）。正确带明细流程已实测摸清（点 View PO 展开面板→F6 选 PO→点 >> 带入网格）。4 缺失控件已全部捕获（Button 'View PO' 2/cbViewPO、Edit 'WindowsForms10.EDIT.app.0.21093c0_r8_ad1' 15/txtPO、Edit '... 14'/txtInvoiceNo、Pane 'WindowsForms10.EDIT...'/deInvoiceDate），entry 段已本地重写（加展开面板 + 点 row→Down + 点 OK→Return + PO字段读回改 txtPO + Invoice No 改 txtInvoiceNo）。body 本地 scratch/STAGE30_GRN_ENTRY.body.txt 34824B。3 新元素仅在 Designer 内存（flow 未 Save）。worker 停机（halt 已清未重启）、Main 循环仍在跑（心跳刷新）。
- [待核实] GRN saveEntry 卡 PO_FIELD_MISMATCH（陈旧 selector）→ 已摸清正确流程 + 4 控件捕获 + entry 段重写完成。待重粘重跑验证：cbViewPO 的 PAD UIAutomation.Click 是否有效、网格列序（Qty/UOM 顺序）、gridcInvoiceDTL vs gridcPO 的 Data Panel 混淆、日期 Tab 导航是否到 deInvoiceDate——均待重跑实测。
- **下一步**：① Save flow 持久化 3 新元素 ② 重粘 body 到 STAGE30_GRN_ENTRY ③ 清空测试草稿（关 GRN 不保存）④ worker_ctl restart 重跑 task 7f141006 ⑤ saveEntry→commitSave(F8/Yes) 单次 Save ⑥ SQL post_readback 拿 GRN 号 ⑦ Website ACK。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）；**点 Run 前必须先切到 Main tab——选中子流程 tab 点 Run 只跑该子流程，不跑 Main 循环（心跳不刷新、无报错、stderr 不生成，易误判 flow 没跑）**；**不碰业务单 PO26000787（未保存收货草稿，已关不保存）/PO15000367（历史单）——测试单全部自建**；agent-desktop click 直接用 snapshot ref 会 AMBIGUOUS_TARGET，必须先 find --exact 拿唯一 ref 再 click。
- **对外简报**：收货自动化的正确操作流程已摸清，4 个缺失控件已捕获，录入段代码已改好；就差把新控件存盘、重粘代码、重跑一次，电脑自动录入+保存就能出 GRN 单号。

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

- [PROGRESS] 档三：摸清正确带明细流程（点 View PO 展开 PO Information 面板→F6 选 PO→>> 带入网格）+ 4 控件捕获（Button 'View PO' 2/cbViewPO、Edit 'WindowsForms10.EDIT... 15'/txtPO、Edit '... 14'/txtInvoiceNo、Pane 'WindowsForms10.EDIT...'/deInvoiceDate）+ GRN_ENTRY entry 段本地重写完成（body scratch/STAGE30_GRN_ENTRY.body.txt 34824B）。待重粘+重跑。 <!-- work-event:focus -->
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:f36d7c4531acf0d79cfa -->
## CLI 自动交接状态

- 时间：2026-11-24T22:13:30+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/f36d7c4531acf0d79cfa.json`
- 原会话：`20261124_171914_aa9bf6`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
