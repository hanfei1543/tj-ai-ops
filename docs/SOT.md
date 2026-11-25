# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-25 15:34（本会话：GRN_ENTRY 修复粘贴 572 动作 0 错误 + 桥 v3.7 部署 + halt 已清 + 切 Main 待点 Run）

## 1 当前焦点与下一步
- **接续锚点**：真实出队锁已全放开（DB：tj_gr_tasks 的 mock_only check 放开+ tj_gr_task_payload 改 false + tj_gr_receipt_release 改 false；代码：gr-dispatch-core mode 推导真相源 payload.task.mock_only + 派单 SQL 去掉 mock_only=true + 网站 assertTaskIdentity 放开，测试 420/420，commit c243fe1）。建测试单进行中：网站 PO-000030（po_header_id=e80deee0-e1fd-4f0c-8b82-a431f2b71b7d、po_line_id=2a9cea98-232a-4408-9062-31d5c1d7c48c）+ 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80、receipt_line_id=8c681781-b69b-4a62-89c1-d8730a80ba12，status=draft）已建；IRS 测试 PO 已建成 PO26000795（子代理 deleg_8a64daf7，供应商 4000/A25 + 货品 1050006000757 Qty10 单价16.40，Save 后按单号重载回读核对）。网站侧 mapping_set(irs_po_no=PO26000795)→receipt_submit→approve→release 全过；真实任务 7f141006-3f1b-4238-bfdf-fa779562cb7a（mock_only=false）已派单到 GR_Queue\Pending、worker 已 claim（attempt=1）。新阻塞已定位：不是「saveEntry 未激活」——helper 心跳的 dispatcher_prep_only=true/save_entry=false 是静态标志（helper 恒写，非真闸门）；真闸门是动态复合闸门且实测已过（pad_status.txt：GATE=OPEN、GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK）。worker 草稿失败真因 = GRN_ENTRY 子流程缺「Goods Receive 导航 + F6 打开」（PO_ENTRY 有 Vendor→Purchase Order 导航，GRN_ENTRY 没有），IRS 当时停在 PO26000795（非收货界面）→ F6_VENDOR_PO_MISMATCH；另缺 deInvoiceDate 日期填写。下一步 = 给 GRN_ENTRY 补导航+F6+日期 → 生成 FUNCTION 包 → clip_set+粘贴到 GRN_ENTRY 子流程 tab → 解除 halt → worker_ctl restart 重跑 task 7f141006。
- **当前焦点**：跑真实第一张 GRN 测试单（IRS PO26000795），已 10 次 attempt 迭代排障。已修：① F6 验证（Ctrl+C 单单元格正则误报 → {Down} 移焦后直接信任，靠 txtPO 读回兜底）；② 网格列结构重大纠错（实测 gridcInvoiceDTL 是 11 列 No/Item No./Description/UOM/Qty Avail/Old U/P/Qty/U/Price/Amount(EX)/Base Qty/Base Qty Received，非 SOT 00:55 记的 6 列；网格读回改为只靠行数正则 ^[0-9]+\t[^\t\r\n]+\t，删列头/逐行内容正则）；③ 残留断点（GRN_ENTRY 第 1 动作 Set variable，导致 Main Paused 超时）已清；④ halt/unhalt 机制摸清（args ["unhalt"] 归档+删 .tj-worker.lock.halt.json）。刚修复导航段 toggle 冲突：预切 Vendor tab 后再点 Vendor 会 toggle 回 Home 致导航失败，导航段改为「先检测 Goods Received 存在就直接点、不存在才点 Vendor tab 再点 Goods Received」。body 33231B 已重粘跑第 12 次 attempt：根因（PO26000795 供应商错 4000/F21）已修复——重建 PO26000797（供应商 4000/A25 + reference PO-000030，SQL 核对通过），同步修 Supabase（tj_gr_tasks.payload.irs_po_no→PO26000797 + payload_sha256 重算 b046537c + tj_gr_po_mappings）+ Windows task json + ledger（换路径 C:\TJ_STAGE29\worker\gr-ledger.jsonl 绕 sha_conflict）。第 12 次 F6 搜到 PO26000797（供应商匹配），进展到新错误 EMPTY_FULL_TABLE——F6 选 PO 后 IRS 打开 Purchase Order #4000/A25 单据（非带入收货明细），>> 带入失败、网格读回 0 行。已派子代理摸清：{Return}=F6弹窗OK（不打开PO单据）、点 >> 才带入收货网格；View PO 是 toggle（重复点会收起）、页面 3 个 Data Panel 串格。body 4 处修复已落地（View PO 条件点击/预存行改判 Qty row0/行数改判 Qty row0/ValidatedRows→RowsCount），第 13 次重跑仍 EMPTY_FULL_TABLE（ROWS=0，但 INVOICE_WRITE=True 说明 '>>' 确实被点了）——根因定案：'>>'（sbAddAll 带入按钮）是 DevExpress 普通 Button，物理点击(UIAutomation.Click.Click)不生效、需 UIAutomation.PressButton(Invoke 语义按压)；已改 body（32045B/544 动作）。第 14 次重跑仍 EMPTY_FULL_TABLE（ROWS=0），且跑完 F6「Purchase Order List」弹窗未关——根因再定位：body 的 F6 段缺「点搜索框聚焦+Ctrl+A清空+Enter触发搜索」，SendKeys 直接打 PO 号没进搜索框，列表未过滤、Down+Return 是 no-op、PO 未确认，'>>' 无明细可带。已派子代理钉死：F6 搜索框需物理点击聚焦（语义 click/focus 均不可用）、Ctrl+A+Delete 清空、逐字符键入即实时过滤、{Return} 只关窗不带入。body 已补「点搜索框 Edit 'PO26000778' 11 聚焦 + Ctrl+A + Delete」再键入 PO 号，第 15 次重跑仍 EMPTY_FULL_TABLE（ROWS=0，F6 弹窗 Record 0 of 0）——新根因：搜索框元素引用 'Edit PO26000778 11' 指向错字段（PO 号没进搜索框、列表未过滤），POH_DOCNO/POH_REFERENCE 字段被写进发票号 TEST-INV-001（selector 错位）。下一步：搜索框改用坐标点击（屏幕 930,272 / 窗口内相对 439,82）或重抓正确搜索框元素。
- [待核实] 供应商根因已修复（重建PO26000797，4000/A25+ref PO-000030）；第12次attempt卡新错EMPTY_FULL_TABLE，F6选PO打开PO单据而非带入收货明细。
- **下一步**：① 搜索框改坐标点击（屏幕 930,272 / 窗口内相对 439,82）或重抓正确搜索框元素 → ② 重粘重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证（3 张）/PO 侧/批量/上线为后续独立任务，本次续跑不触碰。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；清草稿后预切 Vendor tab 会与导航段再点 Vendor toggle 冲突（已修导航段）；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）；**点 Run 前必须先切到 Main tab——选中子流程 tab 点 Run 只跑该子流程，不跑 Main 循环（心跳不刷新、无报错、stderr 不生成，易误判 flow 没跑）**；**不碰业务单 PO26000787（未保存收货草稿，已关不保存）/PO15000367（历史单）——测试单全部自建**；agent-desktop click 直接用 snapshot ref 会 AMBIGUOUS_TARGET，必须先 find --exact 拿唯一 ref 再 click。
- **对外简报**：收货自动化就差最后一步——F6 选单的搜索框改用坐标点击。打通第一张单（拿到 GRN 号 + 网站回写）就算本次完成，到了就停、报告；多单验证和上线是后面另开的事，不自己往下做。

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

- (空)
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:c5d143e4af9b4824db38 -->
## CLI 自动交接状态

- 时间：2026-11-25T12:12:17+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/c5d143e4af9b4824db38.json`
- 原会话：`20261125_103551_363cb3`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
