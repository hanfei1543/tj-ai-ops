# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-25 01:22（本会话：GRN_ENTRY 修复粘贴 572 动作 0 错误 + 桥 v3.7 部署 + halt 已清 + 切 Main 待点 Run）

## 1 当前焦点与下一步
- **接续锚点**：真实出队锁已全放开（DB：tj_gr_tasks 的 mock_only check 放开+ tj_gr_task_payload 改 false + tj_gr_receipt_release 改 false；代码：gr-dispatch-core mode 推导真相源 payload.task.mock_only + 派单 SQL 去掉 mock_only=true + 网站 assertTaskIdentity 放开，测试 420/420，commit c243fe1）。建测试单进行中：网站 PO-000030（po_header_id=e80deee0-e1fd-4f0c-8b82-a431f2b71b7d、po_line_id=2a9cea98-232a-4408-9062-31d5c1d7c48c）+ 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80、receipt_line_id=8c681781-b69b-4a62-89c1-d8730a80ba12，status=draft）已建；IRS 测试 PO 已建成 PO26000795（子代理 deleg_8a64daf7，供应商 4000/A25 + 货品 1050006000757 Qty10 单价16.40，Save 后按单号重载回读核对）。网站侧 mapping_set(irs_po_no=PO26000795)→receipt_submit→approve→release 全过；真实任务 7f141006-3f1b-4238-bfdf-fa779562cb7a（mock_only=false）已派单到 GR_Queue\Pending、worker 已 claim（attempt=1）。新阻塞已定位：不是「saveEntry 未激活」——helper 心跳的 dispatcher_prep_only=true/save_entry=false 是静态标志（helper 恒写，非真闸门）；真闸门是动态复合闸门且实测已过（pad_status.txt：GATE=OPEN、GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK）。worker 草稿失败真因 = GRN_ENTRY 子流程缺「Goods Receive 导航 + F6 打开」（PO_ENTRY 有 Vendor→Purchase Order 导航，GRN_ENTRY 没有），IRS 当时停在 PO26000795（非收货界面）→ F6_VENDOR_PO_MISMATCH；另缺 deInvoiceDate 日期填写。下一步 = 给 GRN_ENTRY 补导航+F6+日期 → 生成 FUNCTION 包 → clip_set+粘贴到 GRN_ENTRY 子流程 tab → 解除 halt → worker_ctl restart 重跑 task 7f141006。
- **当前焦点**：跑真实第一张 GRN 测试单（IRS PO26000795），已 10 次 attempt 迭代排障。已修：① F6 验证（Ctrl+C 单单元格正则误报 → {Down} 移焦后直接信任，靠 txtPO 读回兜底）；② 网格列结构重大纠错（实测 gridcInvoiceDTL 是 11 列 No/Item No./Description/UOM/Qty Avail/Old U/P/Qty/U/Price/Amount(EX)/Base Qty/Base Qty Received，非 SOT 00:55 记的 6 列；网格读回改为只靠行数正则 ^[0-9]+\t[^\t\r\n]+\t，删列头/逐行内容正则）；③ 残留断点（GRN_ENTRY 第 1 动作 Set variable，导致 Main Paused 超时）已清；④ halt/unhalt 机制摸清（args ["unhalt"] 归档+删 .tj-worker.lock.halt.json）。刚修复导航段 toggle 冲突：预切 Vendor tab 后再点 Vendor 会 toggle 回 Home 致导航失败，导航段改为「先检测 Goods Received 存在就直接点、不存在才点 Vendor tab 再点 Goods Received」。body 本地 scratch/STAGE30_GRN_ENTRY.body.txt 33231B，尚未重粘重跑。
- [待核实] GRN saveEntry 卡 PO_FIELD_MISMATCH（陈旧 selector）→ 已摸清正确流程 + 4 控件捕获 + entry 段重写完成。待重粘重跑验证：cbViewPO 的 PAD UIAutomation.Click 是否有效、网格列序（Qty/UOM 顺序）、gridcInvoiceDTL vs gridcPO 的 Data Panel 混淆、日期 Tab 导航是否到 deInvoiceDate——均待重跑实测。
- **下一步**：① 重粘 body（33231B，导航段修复版）到 STAGE30_GRN_ENTRY → ② Save flow → ③ 清 IRS 遗留窗口 + 切 Vendor tab → ④ 重启 Main 循环 → ⑤ unhalt + worker_ctl restart 重跑 task 7f141006 → ⑥ saveEntry→commitSave(F8/Yes) 单次 Save → ⑦ SQL post_readback 拿 GRN 号 → ⑧ Website ACK。**关键坑**：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环（曾漏一次致 waiting_pad 超时）；清草稿后预切 Vendor tab 会与导航段再点 Vendor 发生 toggle 冲突（已修导航段，改为先检测 Goods Received 存在就直接点）；子代理模型 deepseek-flash 曾 402 余额耗尽（用户已充值）。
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

- [PROGRESS] Save flow 持久化 3 新控件 + GRN_ENTRY body 重粘完成（579 动作/0 Errors/3 控件 2 matches/Status:Ready，子代理 deleg_72b38cf9，验收核对 verify_summary.json）。关键坑：ctrl+x 会把剪掉文本写回剪贴板覆盖 clip_set 的新 body，正确顺序=画布 ctrl+a→ctrl+x→再 clip_set→ctrl+v，判定粘对靠搜新 body 独有串（View PO' 2）。清草稿子代理 deleg_7c6a8406 进行中。
- [PROGRESS] 清草稿完成（F4 Exit 关 Goods Received Note #4000/A25 未保存、主界面干净）+ Main 循环启动（心跳 23:53→04:41 连续刷新）+ worker restart（pid 20008）。worker 又 draft_failed，但真因不是 gr_business_closed（误导映射）——PAD 侧 pad_status REASON=F6_VENDOR_PO_MISMATCH。定位根因：F6 列表 Ctrl+C（未 Ctrl+A 全选）复制单单元格 PO26000795（无 \t），正则 ^PO26000795\t...\t4000/A25\t 要求整行 TSV 匹配不到；证据=失败后现场过滤其实生效（列表 1 行 PO26000795 row 0 focused）。修复=body 去掉 F6 复制正则验证（{Down} 移焦后直接 SET G_F6Verified），靠后续 txtPO 字段读回(Ctrl+A+C)兜底；body 34832→34309B。重粘子代理 deleg_4cf388be 进行中。
- [PROGRESS] 第4次 draft_failed（05:10，REASON=PRE_DRAFT_READBACK_UNREADABLE）：F6 修复生效（过了 F6），卡在收货网格列头正则——body 3 处正则假设 UOM 在 Qty 前，实测 gridcInvoiceDTL 列序是 No/Item No./Description/Qty/UOM/Price（Qty 在 UOM 前，6 列无 PO 列）。修复=3 处正则改列序（Qty 在 UOM 前）+ 去行验证第7/8列 PO 号假设；unit_price='16.4'（注意非 16.40）。body 34309→34283B。重粘+清IRS 子代理 deleg_b8a1a431 进行中。unhalt 通道已确认可用（args [\"unhalt\"] 归档+删 .tj-worker.lock.halt.json）。
- [PROGRESS] 重大纠错：SOT 00:55 记的「网格 6 列 Qty 在 UOM 前」是错的——实测 gridcInvoiceDTL 真实列头是 11 列（No/Item No./Description/UOM/Qty Avail/Old U/P/Qty/U/Price/Amount(EX)/Base Qty/Base Qty Received，UOM 第4列、Qty 第7列、U/Price 第8列=16.40000、Old U/P 第6列=18.0）。之前列序修复方向错了。根修=网格读回只依赖行数正则 ^[0-9]+\t[^\t\r\n]+\t（行号+Item 开头，不依赖列结构），删掉列头正则+逐行 LOOP 验证。另：残留断点在 GRN_ENTRY 第 1 个动作（Set variable STAGE30_GRN_CURRENT_REQ），导致 Main 循环 Paused 超时（attempt5 PAD_IPC_TIMEOUT），已清。导航第一步 Vendor tab 点击不稳（attempt6 F6_VENDOR_PO_MISMATCH 实为导航失败），短期解法=重跑前预切 Vendor tab。body 34283→32693B。重粘+清IRS+切Vendor tab 子代理 deleg_98ff7e6e 进行中。
- [PROGRESS] attempt 7-10 迭代：attempt7 网格简化生效过预草稿但 PRE_DRAFT_READBACK（列头正则仍错）→ 重大纠错后网格读回只靠行数正则（attempt9 过预草稿卡 PO_FIELD_MISMATCH=F6 Return 没生效）→ 加 WAIT（键入4s/Down2s/Return2s）→ attempt10 又 F6_VENDOR_PO_MISMATCH。定位 attempt10 根因=导航段 toggle 冲突：清草稿预切 Vendor tab 后 GRN_ENTRY 再点 Vendor 会 toggle 回 Home（DevExpress tab 点击是 toggle），致导航失败。修复=导航段改为「先检测 Goods Received 存在就直接点、不存在才点 Vendor tab 再点 Goods Received」。body 32693→33231B，尚未重粘重跑。子代理模型 deepseek-flash 中途 402 余额耗尽（用户已充值）。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:adb2ec5e287e79b0fbfc -->
## CLI 自动交接状态

- 时间：2026-11-25T01:22:33+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/adb2ec5e287e79b0fbfc.json`
- 原会话：`20261124_221330_eeff32`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
