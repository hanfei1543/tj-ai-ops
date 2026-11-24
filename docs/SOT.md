# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-24 17:19（本会话：副本组装推进到 5 子流程——删光旧动作+粘三动作体+补建 Add_Item/UOM+声明输入参数；剩 6 错误）

## 1 当前焦点与下一步
- **接续锚点**：真实出队锁已全放开（DB：tj_gr_tasks 的 mock_only check 放开+ tj_gr_task_payload 改 false + tj_gr_receipt_release 改 false；代码：gr-dispatch-core mode 推导真相源 payload.task.mock_only + 派单 SQL 去掉 mock_only=true + 网站 assertTaskIdentity 放开，测试 420/420，commit c243fe1）。建测试单进行中：网站 PO-000030（po_header_id=e80deee0-e1fd-4f0c-8b82-a431f2b71b7d、po_line_id=2a9cea98-232a-4408-9062-31d5c1d7c48c）+ 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80、receipt_line_id=8c681781-b69b-4a62-89c1-d8730a80ba12，status=draft）已建；IRS 测试 PO 已建成 PO26000795（子代理 deleg_8a64daf7，供应商 4000/A25 + 货品 1050006000757 Qty10 单价16.40，Save 后按单号重载回读核对）。网站侧 mapping_set(irs_po_no=PO26000795)→receipt_submit→approve→release 全过；真实任务 7f141006-3f1b-4238-bfdf-fa779562cb7a（mock_only=false）已派单到 GR_Queue\Pending、worker 已 claim（attempt=1）。新阻塞已定位：不是「saveEntry 未激活」——helper 心跳的 dispatcher_prep_only=true/save_entry=false 是静态标志（helper 恒写，非真闸门）；真闸门是动态复合闸门且实测已过（pad_status.txt：GATE=OPEN、GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK）。worker 草稿失败真因 = GRN_ENTRY 子流程缺「Goods Receive 导航 + F6 打开」（PO_ENTRY 有 Vendor→Purchase Order 导航，GRN_ENTRY 没有），IRS 当时停在 PO26000795（非收货界面）→ F6_VENDOR_PO_MISMATCH；另缺 deInvoiceDate 日期填写。下一步 = 给 GRN_ENTRY 补导航+F6+日期 → 生成 FUNCTION 包 → clip_set+粘贴到 GRN_ENTRY 子流程 tab → 解除 halt → worker_ctl restart 重跑 task 7f141006。
- **当前焦点**：跑真实第一张 GRN 测试单（用户授权自建、只要 GRN 号）：IRS PO26000795 已建 + 网站 release + 派单 + worker claim 已通；真因已定位=GRN_ENTRY 缺 Goods Receive 导航+F6 打开。body 已修复（补导航+Account供应商+F6键盘直输+deInvoiceDate分段日期+网格UOM/Qty顺序修正）并粘贴进副本 STAGE30_UNIFIED_IMPORT_V2 的 GRN_ENTRY（572动作）；剩 4 个「UI element wasn't found」控件错误——Button 'Goods Received' 缺捕获（×2，已 grep 完整 ControlRepository.txt 确认库内只有 Window 'Goods Received Note #4000/C17'、无 Button 'Goods Received'，正由子代理 deleg_3c6260ec 克隆库内 Button 'Purchase Order' 改选择器补）+ Data Item 'POH_DOCNO row 0' 2 7 已回退 2 6（×2，源体已改回+Outbox+clip_set sha256 9e4b80f6，待重粘贴）。appmask 末尾数字实例后缀是 ControlRepository 元素 Name 的一部分，改后缀即断引用。
- **下一步**：① 给 GRN_ENTRY 补 Goods Receive 导航（selector 已到手：Vendor tab → Goods Received 按钮 → Account 输入框 automation_id=18810846，父容器 txtCode 出现2次须先限定 frmGoodsReceive；F6 是键盘快捷键非按钮，press f6 直接弹 frmSearch「Purchase Order List」，本版本无 sbPOList；搜索框 txtSearch automation_id=10685848，6 列 POH_DOCNO/POH_UPDDATE/POH_ACCTCODE/VEN_COMPANY/POH_REFEREN…）+ deInvoiceDate 日期填写（坐标点击+物理数字键）② 导入 PAD（替换副本 STAGE30_UNIFIED_IMPORT_V2 的 GRN_ENTRY）③ 核实 task 7f141006 仍 claimed、SQL 无新增 GRN → 解除 .tj-worker.lock.halt.json（正式机制）→ worker_ctl restart 重跑 claim→saveEntry→commitSave(F8/Yes)→SQL readback 拿 GRN 号 ④ 同查 PO_ENTRY/PO_COMMIT 是否有同一缺口（PO_ENTRY 已有 Vendor→Purchase Order 导航，补 PO commit 单次 Save）。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）；**点 Run 前必须先切到 Main tab——选中子流程 tab 点 Run 只跑该子流程，不跑 Main 循环（心跳不刷新、无报错、stderr 不生成，易误判 flow 没跑）**；**不碰业务单 PO26000787（未保存收货草稿，已关不保存）/PO15000367（历史单）——测试单全部自建**；agent-desktop click 直接用 snapshot ref 会 AMBIGUOUS_TARGET，必须先 find --exact 拿唯一 ref 再 click。
- **对外简报**：第一张真实测试收货单已跑到最后一步：IRS 采购单 PO26000795 建好、网站审批放行、任务已派给电脑去领。卡在 PAD 里的收货录入动作还没接好（save_entry 没开），电脑安全停机了。下一步接上 PAD 收货录入/保存、解除停机标记、重启 worker 就能跑出 GRN 单号。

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

- [待核实] Goods Receive 导航 selector 已到手：F6 是键盘快捷键非按钮，据此补 GRN_ENTRY 导航块。
- [PROGRESS] GRN_ENTRY body 已修复并粘贴进副本（572动作）：补 Vendor→Goods Received 导航+Account供应商(%G_BSupplier%+Tab)+F6键盘直输PO号+deInvoiceDate分段日期(23/11/2026)+网格表头/行校验 UOM 在 Qty 前。剩 4 控件错误：Button 'Goods Received' 缺捕获(×2，克隆 Button 'Purchase Order' 改 Name/Id 修复中) + Data Item 'POH_DOCNO row 0' 2 7→已回 2 6(×2，重粘贴即修)。桥 v3.6(unhalt 归档+删 halt) 已写好待部署。SQL pre_save：PO26000795 干净、历史 GRN 0 行、duplicate_risk=false。
- [PROGRESS] 2 7 已回退 2 6（源体改回+Outbox+clip_set sha256 9e4b80f6）；grep 完整 ControlRepository.txt 确认无 Button 'Goods Received'（只有 Window 'Goods Received Note #4000/C17'）；桥 v3.6 已写 C:\TJ_STAGE29\worker\bridge-v3.6.js（node --check 过，deploy-bridge.ps1 SHA 匹配，未部署）。子代理 deleg_3c6260ec 派去重粘贴+克隆补 Goods Received 元素。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:18e9b7215dc793d671ff -->
## CLI 自动交接状态

- 时间：2026-11-24T17:19:14+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/18e9b7215dc793d671ff.json`
- 原会话：`20261124_155058_115d0f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
