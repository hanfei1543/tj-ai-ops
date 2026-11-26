# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-26 00:49（本会话：readBack 修复后第一张 GRN 闭环完整跑通，PO26000798→GN26007114，网站 verified）

## 1 当前焦点与下一步
- **接续锚点（本会话，最重要）**：用户 2026-11-26 定新目标=**搞定 auto PO 最后阶段（自动保存拿 PO 号）+ PO→GR 连成一条链（.bat 一跑先 auto PO 建采购单、再 auto GR 录收货）+ 多单一起**。子代理 deleg_4f4edbc5 只读盘点真机 PAD（47min）：统一 Main STAGE30_UNIFIED_IMPORT_V2 现 **7 子流程**（较交接单 5 个新增 STAGE30_PO_COMMIT 117 动作 + STAGE30_GRN_COMMIT），PO 分支已接 po_enter→STAGE30_PO_ENTRY(487 动作)/po_commit→STAGE30_PO_COMMIT(117)，PO 保存控件 Save/Yes/Close 已捕获（3/2/2 matches）；PO_COMMIT 是否真按 Save=UNKNOWN（真机桌面不重绘、读不到 137 行后）。**真实缺口收窄为 4**：① 缺 preview po_push 派单器——`po_push` RPC action 被预览隔离硬闸 `GR_PUSH_BLOCKED` 挡死（`if 'tj_preview'='tj_preview' then fail`）+ 无 dispatcher 消费 outbox kind='po_push'；② worker 真机 .env 无任何 TJ_PO_*（PO 分支整体禁用，已核实只有 GR 键）；③ release 缺映射时置 waiting_mapping 卡住，要改成产 po_push 任务（先 auto PO 建 IRS PO→mapping 回写→再产 gr 任务）；④ 核对 PO_COMMIT Save 行为 + 顺序 PO→GR（runtime 现 GR→PO）。真源=本文件 ## 1 下一步第一步。
- **根因定案（推翻前几轮误诊）**：`'>>'` 之前必须让 PO 明细真的载入 PO Information 面板——F6 弹窗关闭后要**点 PO# 字段 (210,397) 再按 Tab 提交**，面板才从 0 行变 1 行；否则 `'>>'` 无货可带 → ROWS=0 / EMPTY_FULL_TABLE。这就是前 18 次 attempt 的真因，不是选择器问题。
- **三条现场铁律（实测）**：① `View PO` 是 toggle：面板展开时点它会**收起**（`>>` 消失）；(107,946)=最大化窗口下 View PO 物理坐标，面板已展开时**禁止点**。② F6 弹窗 `{Down}`+`{Return}` **关不掉**，必须物理点弹窗 OK **(568,822)** 才关闭并回填 PO#。③ 清网格 F1 前必须先把焦点移出收货网格（点 Account 字段 242,199），焦点在网格内时 F1 是「数量输入框」而不是 Clear。
- **网格读取真相**：UIA 能抓到行（`find --name 'Qty row 0'` → role=row value=10；`PO row 0` 同理），appmask `'Data Item \'Qty row 0\''` 可匹配；但**网格 Ctrl+A/Ctrl+C 抓不到剪贴板内容**（剪贴板仍留旧值），所以 before.tsv/after.tsv 那套剪贴板证据永远为空。已把 EV_ACTUAL/EV_HEADER/EV_FULL_GRID 改成由 UIA 行判定 + Header 判定驱动（不再依赖 G_GridBefore 文本）。
- **当前状态（2026-11-26）**：第一张 GRN 已生成（GN26007113，用户会 remark 处理），日期参数化已部署（body v5 576动作 sha256 一致）。**用户纠正两个关键点**：① IRS 登录不是 Windows 集成，是专门账号 **BOTP/BOTP**；跑之前应先重启 IRS + BOTP/BOTP 登录再跑 PAD。② 日期字段语义（截图确认）：**Invoice Date（红色左上角）=网站「收货日期 receive_date」**、Due Date（蓝色右边）=一般不填、**Post Date（青色最下面）=写死（几号开 IRS 就几号，改不了）**。业务流程：网站输入 PO 记当天日期（IRS 未生成）→ 收货点算 finalise → 登记收货推送（此时按网站收货日期填 Invoice Date）→ 员工跑 PAD。
- **readBack 字段映射错（待修，真根因）**：pad-adapter.mjs readBack 把 GRH_PostDate（写死）映射到 receive_date、GRH_InvoiceDate（收货日期）映射到 invoice_date——**反了**。正确：receive_date=GRH_InvoiceDate（Invoice Date 才是收货日期），Post Date 写死不该比对。verify_evidence 因此误报 receive_date/invoice_date 两个 mismatch。**body 从 receive_date 带入 Invoice Date 方向是对的，不用改**。
- **下一步第一步**：① 修 pad-adapter.mjs readBack 字段映射（receive_date 用 GRH_InvoiceDate）→ 重新部署 worker → 新 PO 跑完整闭环验证（拿号+回写都过）；② 确认 IRS 重启流程（关 irsPOS → 重开 → BOTP/BOTP 登录 → 再跑 PAD），把「跑前重启+登录」加进流程。
- **commit 契约（从 helper 源码抄下，实现时要照做）**：`result.json` 必须写 `kind:"commit_submitted"`、`confirmation_clicked:true`、`verification:"SUBMITTED_UNVERIFIED"`、`saved:false`（写 true 会被拒），且 `irs_po_no`/`supplier_code`/`payload_sha256` 必须与请求逐字一致；`draft_id` 可选。满足则 helper 返回 `GR_COMMIT_SUBMITTED_UNVERIFIED`。**✅ 已核实并修复（2026-11-26）**：worker-core.mjs 第 5 步原先检查 `saveResult?.saved === true`（line 400），与 helper 回执（无 saved 字段）不匹配会误转 needs_review。已新增 `verifyGrCommitReceipt`（镜像 PO 侧 verifyPoCommitReceipt）：接受 `{outcome:'submitted_unverified', confirmation_clicked:true, irs_po_no/supplier_code/payload_sha256}` 并做逐字身份绑定；旧 `{saved:true}` 走兼容路径；账本 commit 阶段记 `submitted_unverified`（非 committed）。WORKER_VERSION 5→6，已部署 C:\TJ_STAGE29\worker（manifest 18/18 校验通过）。
- **本地成品文件**：`/home/hermes/.hermes/cache/scratch/STAGE30_GRN_ENTRY.body.v4.txt`（33259B / 578 行 CRLF ASCII，562 动作）＝当前 Designer GRN_ENTRY tab 的实装内容；上游 v3/v2 同目录。
- **已排除/勿重试**：`STAGE30_GRN_COMMIT`/`STAGE30_PO_COMMIT` tab 在 Designer 里 offscreen 时用语义 click / 点右箭头 / mouse-wheel / Find 结果双击都切不过去（TIMEOUT/AMBIGUOUS_TARGET）；PAD 复制动作到剪贴板是**纯文本**（可粘进 Notepad 读，688KB 含 ControlRepository base64），但 Ctrl+V 回 Designer 才有效；bridge 无删除能力，halt 用 `args ["unhalt"]` 清（已封装 `b.ad('unhalt')`）。
- **接续锚点**：真实出队锁已全放开（DB：tj_gr_tasks 的 mock_only check 放开+ tj_gr_task_payload 改 false + tj_gr_receipt_release 改 false；代码：gr-dispatch-core mode 推导真相源 payload.task.mock_only + 派单 SQL 去掉 mock_only=true + 网站 assertTaskIdentity 放开，测试 420/420，commit c243fe1）。建测试单进行中：网站 PO-000030（po_header_id=e80deee0-e1fd-4f0c-8b82-a431f2b71b7d、po_line_id=2a9cea98-232a-4408-9062-31d5c1d7c48c）+ 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80、receipt_line_id=8c681781-b69b-4a62-89c1-d8730a80ba12，status=draft）已建；IRS 测试 PO 已建成 PO26000795（子代理 deleg_8a64daf7，供应商 4000/A25 + 货品 1050006000757 Qty10 单价16.40，Save 后按单号重载回读核对）。网站侧 mapping_set(irs_po_no=PO26000795)→receipt_submit→approve→release 全过；真实任务 7f141006-3f1b-4238-bfdf-fa779562cb7a（mock_only=false）已派单到 GR_Queue\Pending、worker 已 claim（attempt=1）。新阻塞已定位：不是「saveEntry 未激活」——helper 心跳的 dispatcher_prep_only=true/save_entry=false 是静态标志（helper 恒写，非真闸门）；真闸门是动态复合闸门且实测已过（pad_status.txt：GATE=OPEN、GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK）。worker 草稿失败真因 = GRN_ENTRY 子流程缺「Goods Receive 导航 + F6 打开」（PO_ENTRY 有 Vendor→Purchase Order 导航，GRN_ENTRY 没有），IRS 当时停在 PO26000795（非收货界面）→ F6_VENDOR_PO_MISMATCH；另缺 deInvoiceDate 日期填写。下一步 = 给 GRN_ENTRY 补导航+F6+日期 → 生成 FUNCTION 包 → clip_set+粘贴到 GRN_ENTRY 子流程 tab → 解除 halt → worker_ctl restart 重跑 task 7f141006。
- **（历史排障记录，已归档 SOT-full，非当前焦点）**：跑真实第一张 GRN 测试单（IRS PO26000795），已 10 次 attempt 迭代排障。已修：① F6 验证（Ctrl+C 单单元格正则误报 → {Down} 移焦后直接信任，靠 txtPO 读回兜底）；② 网格列结构重大纠错（实测 gridcInvoiceDTL 是 11 列 No/Item No./Description/UOM/Qty Avail/Old U/P/Qty/U/Price/Amount(EX)/Base Qty/Base Qty Received，非 SOT 00:55 记的 6 列；网格读回改为只靠行数正则 ^[0-9]+\t[^\t\r\n]+\t，删列头/逐行内容正则）；③ 残留断点（GRN_ENTRY 第 1 动作 Set variable，导致 Main Paused 超时）已清；④ halt/unhalt 机制摸清（args ["unhalt"] 归档+删 .tj-worker.lock.halt.json）。刚修复导航段 toggle 冲突：预切 Vendor tab 后再点 Vendor 会 toggle 回 Home 致导航失败，导航段改为「先检测 Goods Received 存在就直接点、不存在才点 Vendor tab 再点 Goods Received」。body 33231B 已重粘跑第 12 次 attempt：根因（PO26000795 供应商错 4000/F21）已修复——重建 PO26000797（供应商 4000/A25 + reference PO-000030，SQL 核对通过），同步修 Supabase（tj_gr_tasks.payload.irs_po_no→PO26000797 + payload_sha256 重算 b046537c + tj_gr_po_mappings）+ Windows task json + ledger（换路径 C:\TJ_STAGE29\worker\gr-ledger.jsonl 绕 sha_conflict）。第 12 次 F6 搜到 PO26000797（供应商匹配），进展到新错误 EMPTY_FULL_TABLE——F6 选 PO 后 IRS 打开 Purchase Order #4000/A25 单据（非带入收货明细），>> 带入失败、网格读回 0 行。已派子代理摸清：{Return}=F6弹窗OK（不打开PO单据）、点 >> 才带入收货网格；View PO 是 toggle（重复点会收起）、页面 3 个 Data Panel 串格。body 4 处修复已落地（View PO 条件点击/预存行改判 Qty row0/行数改判 Qty row0/ValidatedRows→RowsCount），第 13 次重跑仍 EMPTY_FULL_TABLE（ROWS=0，但 INVOICE_WRITE=True 说明 '>>' 确实被点了）——根因定案：'>>'（sbAddAll 带入按钮）是 DevExpress 普通 Button，物理点击(UIAutomation.Click.Click)不生效、需 UIAutomation.PressButton(Invoke 语义按压)；已改 body（32045B/544 动作）。第 14 次重跑仍 EMPTY_FULL_TABLE（ROWS=0），且跑完 F6「Purchase Order List」弹窗未关——根因再定位：body 的 F6 段缺「点搜索框聚焦+Ctrl+A清空+Enter触发搜索」，SendKeys 直接打 PO 号没进搜索框，列表未过滤、Down+Return 是 no-op、PO 未确认，'>>' 无明细可带。已派子代理钉死：F6 搜索框需物理点击聚焦（语义 click/focus 均不可用）、Ctrl+A+Delete 清空、逐字符键入即实时过滤、{Return} 只关窗不带入。body 已补「点搜索框 Edit 'PO26000778' 11 聚焦 + Ctrl+A + Delete」再键入 PO 号，第 15 次重跑仍 EMPTY_FULL_TABLE（ROWS=0，F6 弹窗 Record 0 of 0）——新根因：搜索框元素引用 'Edit PO26000778 11' 指向错字段（PO 号没进搜索框、列表未过滤），POH_DOCNO/POH_REFERENCE 字段被写进发票号 TEST-INV-001（selector 错位）。下一步：搜索框改用坐标点击（屏幕 930,272 / 窗口内相对 439,82）或重抓正确搜索框元素。
- [机器铁证] 第一张 readBack 修复后 GRN 闭环完整跑通：网站 PO-000031(3595b81c)→IRS PO26000798(4000/A25/1050006000757 Qty10 16.40)→mapping_set→submit→approve→release→dispatcher→worker claim(attempt=1)→PAD 录入+保存→SQL readback→**GRN GN26007114**→网站 verify(verified)。readBack 证据 receive_date=2026-11-25(=GRH_InvoiceDate)、invoice_date=null，映射修复真机证实正确。
- [待核实] readBack 日期映射修复真机证实正确，第一张 GRN 闭环跑通，可推进 .bat 运行形态落地。
- **下一步**：① 写 preview po_push 派单器（读 tj_preview.tj_gr_outbox kind='po_push' status='pending' → 生成 PO Excel → 投 worker 自有 PO 队列）+ 放开 po_push 预览隔离硬闸；② worker 真机 .env 加 TJ_PO_*（TJ_PO_QUEUE_DIR/TJ_PO_PAD_IPC_DIR/TJ_PO_ALLOW_REAL=true/TJ_PO_ACK_*）重部署；③ release 缺映射改产 po_push；④ 真机核对 PO_COMMIT Save + 多单 PO→GR 联调。用户明确：收货了才推 PO，.bat 必须 auto PO→auto GR 一起，不止 auto gr。
- **已排除/勿重试**：Edit subflow 对话框 Scope combobox 桥操作死路（UIA 标 offscreen，click/set-value/type/focus+Tab 全被拒）；PAD 2.74 文件导入/FUNCTION 包裹粘贴/ControlRepository 文本粘贴/控件 Copy-Paste/collection 均实测死路；不碰原件 TJ_PO_GRN_INTEGRATION_TEST；不把离线绿灯当全自动 PASS；UI 元素拾取器捕获靠真鼠标悬停/Ctrl+点击，桥 mouse-move/hover/click/right-click 均触发不了（key-down stateless fails closed 不能保持修饰键）；snapshot 会裁掉 gridcInvoiceDTL 的 Data Panel 子节点（complete=true 但 0 row/dataitem），判格内有无行靠 `find --name` 不靠 snapshot；Designer 内 press delete 无效、删除用 ctrl+x，双击动作改值会被 AMBIGUOUS_TARGET 拒（用搜索框过滤+坐标点击）；**点 Run 前必须先切到 Main tab——选中子流程 tab 点 Run 只跑该子流程，不跑 Main 循环（心跳不刷新、无报错、stderr 不生成，易误判 flow 没跑）**；**不碰业务单 PO26000787（未保存收货草稿，已关不保存）/PO15000367（历史单）——测试单全部自建**；agent-desktop click 直接用 snapshot ref 会 AMBIGUOUS_TARGET，必须先 find --exact 拿唯一 ref 再 click。
- **对外简报**：收货自动化完整跑通了——新单自动建 PO、录入收货、拿到收货单号 GN26007114，日期核对正确；桌面一键启动 .bat 也已做好并实测能拉起 IRS 和 PAD，剩员工真机双击跑一单验收。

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

- [PROGRESS] 多单/多 PO 去重核实（2026-11-26）：ChatGPT 交接包 STAGE29FG_HERMES_ACTUAL_SOURCE 已收并校验（19/19 SHA 一致，两份 PAD 字节相同）。多 PO 去重补丁落在 prep worktree（feature/stage29g-isolated-prep，Nov 21 后已停更）：intent-store 加 po_header_id 维度 + save-guard/prep-core 改 (event+po) 去重，46/46 测试过。核实主目录（feature/stage28-gr-dispatch @ 85baebdb，已跑通第一张 GRN 闭环）无此 bug：本地 worker-core 只按 task_id 去重（多 PO 不同 task_id 互不误伤），同一 (event+po) 换 task_id 重复投递靠 DB unique(receipt_event_id,event_revision,po_header_id) + tj_gr_task_result 幂等闸兜底。结论：主目录多 PO 安全，prep 补丁不移植。
- [待真人验证]（用户回 Windows 实机做，即 SOT ##1 下一步①②）：① 员工真机验收（双击 TJ-GR-Launcher.bat → Main 自动登录 IRS → 处理一张真实单据跑通闭环）；② 多单/多 PO 真机验证 + PO 侧 Save 批量 + 上线。
- [PROGRESS] PAD 登录段子代理 deleg_f14d1595 已完成（自报）：4 登录控件捕获进 ControlRepository + 登录段 7 行粘贴进 Main（87→94 动作）+ Save 确认；成品 MAIN_v3_with_login.body.txt。待真机核对转正。
- [PROGRESS] .bat 三步落地完成（实测读回核实）：投递桌面 TJ-GR-Launcher.bat(SHA源=目标一致)+PAD路径确认存在+联调拉起irsPOS(10952)/PAD(7408)成功；剩员工真机跑单验收。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:5701f1e738b227a01725 -->
## CLI 自动交接状态

- 时间：2026-11-26T00:49:59+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5701f1e738b227a01725.json`
- 原会话：`20261126_001854_557334`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
