# 任务交接单：Stage30 — 统一 Dispatcher/Main（Auto PO + Auto GRN 一次 Run）

## 接续锚点
新会话先读下面最新停机切面。统一 Main 离线构建已完成并主脑验收（run_all.sh 60/60 + npm test 411/411 全绿、字节级可复现）：GR 已从 G_InputXlsx 改为 payload.scope.lines 直接绑定、PO 分支已 CALL STAGE30_PO_ENTRY、合并 ControlRepository 16 GR+8 PO 控件字节级核对。下一步是真机 PAD 导入（用户手动）+ PS 5.1 + 真机证据（PO draft_id/空表/整表、GR 收货日期/多行 Qty）+ PO/GR 独立 Save。下一张 GRN 如实标 MANUAL_ASSISTED，不冒充全自动。Auto PO primary 仍为 TJ_STAGE26_AUTOPO_DEV，不从零录入，不重取源码。绝不重做 PO26000778/PO26000785/GN26007060。

## 停机接续切面（最高优先，覆盖下方较旧进度）
### 2026-11-25 00:55 UTC GRN entry 段重写完成（覆盖上方 11:35 切面）
- **接续锚点**：saveEntry 失败根因已定位并修复——GRN_ENTRY entry 段缺「展开 PO Information 面板」步骤 + 多处陈旧 selector。正确带明细流程已实测：点 View PO(cbViewPO) 展开「PO Information」面板 → 面板内 F6 选 PO（键入 PO26000795 → Down+Return 接受）→ 点 >>(sbAddAll) 带入 gridcInvoiceDTL 网格。4 控件已捕获：Button 'View PO' 2（cbViewPO）、Edit 'WindowsForms10.EDIT.app.0.21093c0_r8_ad1' 15（txtPO）、Edit '... 14'（txtInvoiceNo）、Pane 'WindowsForms10.EDIT...'（deInvoiceDate）。entry 段 body 已本地重写（scratch/STAGE30_GRN_ENTRY.body.txt 34824B）。下一步第一步 = 先 Save flow 持久化 3 新元素 → 重粘 body → 清草稿 → worker_ctl restart 重跑 task 7f141006。
- **关键坑（新）**：① F6+OK 不会把 PO 明细带入收货网格，必须「点 View PO 展开面板 → F6 选 PO → 点 >> 带入」；② cbViewPO 是 DevExpress CheckButton，agent-desktop 语义 click 无效、必须物理指针点击，PAD 的 UIAutomation.Click 是否有效待重跑验证；③ F6 列表行是 readonly，选行用键盘 Down+Return，不点单元格；④ gridcInvoiceDTL 对 UIA 只暴露 6 列（No/Item No./Description/Qty/UOM/Price，Qty 在 UOM 前），无 PO 列；⑤ gridcPO 与 gridcInvoiceDTL 都有 Data Panel，判行靠 find --name + path 区分不靠 snapshot；⑥ 供应商 4000/A25 含斜杠，sendkeys 打不出，用 F11 列表选；⑦ IRS POS 夜间因「Transfer IRS Pos Data To SQL Account」迁库作业会登出，需重登 BOTP/BOTP。
- **待重跑验证（风险点）**：cbViewPO 的 PAD UIAutomation.Click 是否有效、网格列序正则（Qty/UOM 顺序）、gridcInvoiceDTL vs gridcPO 的 Data Panel 混淆、日期 Tab 导航是否到 deInvoiceDate。

### 2026-11-24 11:35 UTC 架构全貌已核实 + 四阻塞定案 + 桥 v3.4 就绪（覆盖上方 05:57 切面）
- **接续锚点**：2 Global-args 已消除（错误 6→4，仅 GRN_ENTRY 剩 4 控件缺失）。第一动作 = 抓 2 控件（Qty row 0 + Editing control，需人工真鼠标，用户已选方案 1 手动拾取）。此后四阻塞按序：① 开闸（改 G_PBusinessGate 由真实审批+校验驱动）② 补 PO Save（Main 的 po_commit 分支现在 fail-closed）③ 补 GRN Save（F8/Yes）④ 部署 IPC helper。
- **架构真相（已核实，勿重调研）**：VPS 侧 PO worker（scripts/windows/gr-worker/po-worker-core.mjs + po-pad-adapter.mjs）**已经完整实现了审批+校验链**——push_intent 投递预检(delivered+精确 xlsx_sha256)、IRS 预存在零行核对(readBackPo)、录入草稿逐行 reconcile、Save Intent 落账本、commit 回执校验、SQL post_readback_po 逐行多重集核对、Website ACK(tj_po_ack_ingest)。授权门 TJ_PO_ALLOW_REAL 必须字面 'true'。PAD 流程只是「录入+保存执行器」，被 worker 经 IPC 驱动：Main 循环调 helper tj-ipc-run.ps1 prepare -Channel po/gr，po_enter→CALL STAGE30_PO_ENTRY、po_commit→(现在 fail-closed)、gr saveEntry→CALL STAGE30_GRN_ENTRY、gr commitSave→(现在 fail-closed)。
- **四阻塞定案**：① 开闸：PO_ENTRY 第2行 `SET G_PBusinessGate TO 'CLOSED'` 硬编码；第100行 `<>OPEN` 提前退、第107行 `=OPEN` 才进录入。正确修法=**动态复合闸门（用户 2026-11-24 明确，不得仅凭单布尔放行）**：flow 独立验证 ①任务身份(schema/action/request_id/po_id/supplier/xlsx_sha256/session_dir 齐全) ②来源哈希(xlsx_sha256 64hex 且一致) ③worker 盖进 request_json 的复合授权证据(push_intent_verified + irs_preexistence_zero + 授权时间戳 + sha 一致，非单布尔) ④IRS 当前内容(worker 发任务前 readBackPo 零行) ⑤Save Intent(保存前落 durable intent 才单次提交)；全过才 OPEN。② PO Save：Main 第20-22行 po_commit 分支只写 commit_failclosed，需实现「CALL 一个 PO commit 子流程做单次 Save」；PO_ENTRY 目前结果 save_invoked:false 只到 DRAFT_ENTERED_EVIDENCE_INCOMPLETE。③ GRN Save：Main 第59-61行 gr commitSave 同样 fail-closed；GRN_ENTRY 目前只到 UNSAVED_CAPTURED（result.json SAVE_ALLOWED=False/APPROVAL_PROOF=False/APPROVAL_BOUNDARY=NOT_CONNECTED），需接 F8→Confirm Yes 单次 Save（机制见 references/irs-pos-grn-entry.md）+deInvoiceDate 坐标点击。④ helper：GR_Queue\IPC 只有 heartbeat.json/req/resp，**无 _tj_ipc\helper**（helper 未部署）；桥 read/list 白名单其实够（GR_Queue 目录级前缀已覆盖，子代理的"not allowed"是 bash 转义误报）。helper 契约：prepare 返回 {status, token, session, request_id, action, request_json(JSON.stringify(req))}；PO 通道 reqDir=po-req/resp=po-resp/heartbeat=po-heartbeat.json，GR 通道 reqDir=req/resp=resp/heartbeat=heartbeat.json；decide() 已定义 po_enter→PO_ENTER_DRAFT_READY、po_commit→PO_COMMIT_SUBMITTED_UNVERIFIED 的严格回执校验。
- **已完成增量**：桥 v3.4 本地改好（WRITE_ALLOW 加 `C:\Users\Administrator\Desktop\operation\GR_Queue\IPC\_tj_ipc`，node --check 通过，sha256 b7da64166e01acd442da2c44cbb1f6cae2891b0f0d8763d807156b0b6f121904）待部署。helper 两文件本地在 private/stage30/session-prep/unified-build/stage31-po-gr-ipc/artifacts/ipc/{tj-ipc-run.ps1(1132B),tj-ipc-helper.mjs(29734B)}；run.ps1 固定 Root=GR_Queue\IPC、Helper=_tj_ipc\helper\tj-ipc-helper.mjs、Node=C:\Program Files\nodejs\node.exe。
- **边界**：未 Run 未 Save；irsPOS 遗留未保存草稿 PO26000787（未 Save、SQL 已确认无 GRN）；原件未碰；不据离线绿灯开业务门。用户 2026-11-24 全权授权真机 Run+Save 拿 GRN 单号。

### 2026-11-24 05:57 UTC 副本组装到 5 子流程（覆盖上方 23:45 切面的「下一步」）
- **接续锚点**：副本 `STAGE30_UNIFIED_IMPORT_V2` 已 5 子流程并保存（Main 83 + GRN_ENTRY 435 + PO_ENTRY 450 + IRS_Add_Item 8 + IRS_Select_UOM 7），输入参数 TargetItemCode/TargetUOM 已声明。剩 6 错误（2 Global-args + 4 控件缺失）。第一动作 = 改文本消除 2 Global-args：IRS_Add_Item 内 `TargetItemCode`→`G_PLineItemText`、IRS_Select_UOM 内 `TargetUOM`→`G_PLineUomText`，PO_ENTRY 334/343 CALL 去参数 → 重粘两子流程 + 改 PO 两处 CALL。
- **已完成（真机实测）**：① 删光副本（Main 8 动作 + 58 旧子流程，22 控件保留）② 粘三动作体（Main 83 + GRN_ENTRY 435 + PO_ENTRY 450）③ 补建 IRS_Add_Item(8)/IRS_Select_UOM(7) 子流程（粘 NATIVE 动作体，剥 FUNCTION 包裹）④ 声明输入参数 TargetItemCode/TargetUOM（入口：Variables 面板 Add variable(+)→Input→New input variable，Variable name 与 External name 两处都填，External name 不自动同步）。
- **剩余 6 错误**：① 2 条 Global-args（PO_ENTRY 334/343 带参 CALL，子流程 scope=Global 不支持 input/output 参数）② 4 条控件缺失（Data Item 'Qty row 0' ×2 + Edit 'Editing control' ×2，GRN_ENTRY 386/388/390/392）。
- **关键机制/避坑（新）**：① 新建子流程 Scope 默认 Global（非 Local），Global 子流程不支持输入/输出参数 → 带参 CALL 报错；② 改 scope 入口 = 子流程 tab 右键→Edit→Edit subflow 对话框 Scope combobox，但该 combobox UIA 标 offscreen 且不在 Tab 顺序，桥 click/set-value/type/focus+Tab 全被拒（死路）；③ 输入参数声明入口见上。
- **消除 2 Global-args 备选**：改动作体文本用全局变量（IRS_Add_Item/IRS_Select_UOM 内直接读 G_PLineItemText/G_PLineUomText，CALL 去参数，不依赖 scope），或用户在 Windows 手动打开 Edit subflow 把 Scope 选 Local（一次鼠标点击）。
- **边界**：未 Run 未业务 Save；用户 2026-11-24 全权授权真机 Run+Save 拿 GRN 单号。原件未改。不据离线绿灯开业务门。

### 2026-11-23 23:45 UTC 真机复制继承路线打通（覆盖上方 15:57 切面的「下一步」）
- **接续锚点**：副本 `STAGE30_UNIFIED_IMPORT_V2` 已建成（Console 对 TJ_PO_GRN_INTEGRATION_TEST Create a copy，继承 22 控件），库内搜索框逐条精确验证 24 目标控件 22 命中（各 2 matches）+ 2 缺失（`Data Item 'Qty row 0'` + `Edit 'Editing control'`，0 matches），与离线预期一致。下一步第一动作 = 在副本 Designer 删光 Main 8 动作 + 59 旧子流程 → clip_set 粘三动作体 → 验证 22 控件解析只剩 2 错误。
- **已完成（真机实测）**：① 复制继承路线打通——Create a copy 会连控件一起复制；② 副本 22/24 控件精确命中已坐实（库内搜索框逐条搜精确名，非滚动枚举猜）；③ 三个剥包裹动作体已在 Outbox（MAIN 6994B / GRN 27086B sha256 2decb747 / PO 27857B sha256 b04bfa94）。
- **关键机制/避坑（新）**：① Create a copy 前必须关闭原件 Designer——原件编辑中会锁定，右键菜单 Edit/Rename/Delete/Create a copy 全 disabled（仅 Run 可用），关原件时无保存提示、内容未改；② 原件 TJ_PO_GRN_INTEGRATION_TEST 是 59 子流程 + Main 8 个 Run subflow 动作的大杂烩测试 flow，副本控件库很大（Button 'Purchase Order' 1~24、Edit 'PO26000778' 1~9、PO-TEST-999999/PO-000005 历史残留），删动作/子流程前先明确删哪些；③ 库内搜索框计数 N 比树实际条目多 1，但 0/非0 判定一致（0 = 缺失），用搜索框逐条搜精确名是验证控件继承的正确方法。
- **剩余全为删粘+抓控件+真机 Run**：副本 Main 8 动作 + 59 旧子流程未删；三个动作体未粘；`Qty row 0` / `Editing control` 两控件未抓（需开 IRS 窗口，有误触 Save/Yes 风险）；PO/GR 独立 Save、PO grid/GR 日期/多行 Qty selector、Worker 队列联调、真实端到端（自建 PO→GRN 拿新 GRN 单号）均未做。
- **边界**：未 Run 未 Save，原件未改，旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。不据离线绿灯开业务门，下一张 GRN 如实标 MANUAL_ASSISTED。

### 2026-11-23 15:57 UTC 统一 Main 离线完成（主脑验收，覆盖上方 09:20 切面的待办）
- **接续锚点**：统一 Main 离线构建已完成并主脑验收——run_all.sh 60/60 全绿 + 字节级可复现、npm test 411/411 全绿。下一步是真机 PAD 导入 STAGE30_UNIFIED_IMPORT_CANDIDATE.txt（用户手动）+ PS 5.1 + 真机证据，再后才可开门。下一张 GRN 如实标 MANUAL_ASSISTED。
- **已完成（主脑实跑验证）**：① GR 录入已从 G_InputXlsx 工作簿改为 payload.scope.lines 直接绑定（grep 0 处 Excel/G_InputXlsx，唯一行源、逐行校验）；② PO 分支已 CALL STAGE30_PO_ENTRY（三函数：Main + STAGE30_GRN_ENTRY + STAGE30_PO_ENTRY，3 处 FUNCTION ... GLOBAL）；③ 合并 ControlRepository 16 GR + 8 PO 控件字节级核对（appmask 47 引用全解析，导入包 STAGE30_UNIFIED_IMPORT_CANDIDATE.txt 996010 字节）；④ worker/adapter 侧 po-worker-core/po-pad-adapter/pad-adapter.readBackPo 已齐，SQL post_readback_po 通道已部署。以上均只离线，状态 CANDIDATE_NOT_IMPORT_VERIFIED、业务门全 CLOSED。
- **剩余全为真机/边界**：PAD 导入与 PS 5.1 未验；PO draft_id/空表/整表回查、GR 收货日期/多行 Qty 未产真实证据；PO/GR 独立 Save（SQL pre_save→durable intent→单次 Save→SQL readback→ACK）未接；helper+shell 未部署到 IPC\_tj_ipc\helper\。
- **边界**：不据离线绿灯开业务门、不冒充全自动；下一张 GRN 如实 MANUAL_ASSISTED。历史三单（PO26000778/PO26000785/GN26007060）不重做。

### 2026-11-23 09:20 UTC 接线增量（优先于下方旧切面）
- **接续锚点**：直接读唯一包REPORT及grn/build_grn_entry.py，先消除G_InputXlsx为空导致INPUT_FEED_MISSING的实际缺口：GR当前payload.scope.lines直接绑定，保持默认关闭并验证同一Main消费路径；再补PO实际草稿/整表证据。不再重做已验收消息接线/合包，不重取原源码，历史三单不动。
- **已验证（仅离线）**：唯一 helper 仍在 `private/stage30/session-prep/unified-build/stage31-po-gr-ipc/artifacts/ipc/`。`artifacts/native/STAGE31_UNIFIED_MAIN_NATIVE_CANDIDATE.txt` 已由真实 JSON 动作生成，PO+GR 同一 Main 走 prepare→JSON 字段→独占 session/result→complete；Main 真实调用固定 `tj-ipc-run.ps1`，无内联镜像协议。helper 补 BOM 解码。
- **主脑验收补丁**：分离 `status` 与 `receipt_status`；空 complete/ERROR/ALREADY_RESPONDED 留本 session 审计，不造业务回执，随后 `EXIT LOOP` 停共享桌面整轮，不继续 GR/下一轮。状态和动作精确 `=` 比较。主脑实跑 `bash run_all.sh`：清单前后核验、生成漂移检查和测试均成功；日志 `/home/hermes/.hermes/cache/scratch/tj-stage30-native-parent-accepted.log`。测试执行同一 JS 和生成文本，但 PS 为语义替身，不是 PS5.1/PAD 真机证明。
- **GRN 修复已离线验收，并已合入下述Main**：`private/stage30/grn-current-binding/` 保留真实 Data Panel TSV；父脑原先复现请求qty=5被工作簿999/-1替换仍尝试输入，现已修为UI前完整 scope.lines 绑定、数量有效性/唯一行核验，Qty取请求。加货前真实 Data Panel 读空表，已有行/不可读/缺面板零 `>>`。父脑实跑 `bash run_all.sh` 成功，日志 `tj-stage30-grn-parent-fixed.log`；JSON数组/真实空表形态仍未真机验证。非空approved_by不是持久审批证明，G_ApprovalProof恒False，GR接受仍恒false。
- **Main消费路径已离线合入**：唯一helper PREPARED输出 `request_json`（已验证claim原文），Main单键绑定并拼helper UUID session目录→实际CALL STAGE30_GRN_ENTRY→子流程唯一result写手→同session complete。父脑实跑run_all通过，日志tj-stage30-integrated-parent-tests.log。CLOSED无需Excel且零UI；Main明确feed为空，OPEN则INPUT_FEED_MISSING，不猜历史工作簿；这仍是关闭状态的接线不是业务闭环。
- **完整导入候选包已离线验收（2026-11-23 09:45 UTC）**：唯一包内 `artifacts/native/STAGE30_UNIFIED_IMPORT_CANDIDATE.txt` 已包含原始marker/repo suffix（原字节不重编码截图），所有appmask引用覆盖，完整包剥repo后为同一Main/CALL实际消费文本。父脑实跑 `bash run_all.sh` 成功，日志 `tj-stage30-import-parent-tests.log`；摘要/字节数/覆盖明细以 `artifacts/native/import-package.build.json` 和MANIFEST机器记录为准。状态严格为FORMAT_CANDIDATE_NOT_IMPORT_VERIFIED，PAD实际导入/PS5.1仍未验证。旧STAGE31...txt是动作体，不单独作为完整导入文件交付。
- **下个实际缺口**：PO分支当前仍只写关闭回执，未CALL参数化录入候选、未产真实draft/fullgrid；GR Main明确G_InputXlsx为空，开门会INPUT_FEED_MISSING，不能说只剩导入。优先当前JSON scope直接喂料或实现独占feed，再补持久审批、日期/多行Qty及独立保存；不再扩建消息骨架/重扫旧功能。目标机导入验证须保持非业务关闭，不能据离线测试启用生产。
- **边界**：所有业务仍关闭；未部署 helper/薄壳、未导入/运行 PAD、未启动 Worker/服务、未投递真实队列、未 Save/SQL/ACK/新订单，无 commit/push。PO 实际草稿证据、GRN 日期/独立保存、GR adapter 能力闸及生产投递链仍未完成。

### 上次停机切面（保留历史，已变项以上方增量为准）
- **接续锚点**：把 `STAGE30_JSON_BINDING_NATIVE.txt` 的真实动作接入最新单一部署 helper，生成真正可导入的默认关闭 Main，再补 PO/GRN 实际业务接线。当前不是“只剩点导入”，更不是已全自动。
- **已验证的仓库代码**：PO 独立编排/XLSX reader/ACK/严格账本/预检/整轮锁/跨轮次持久暂停已接 worker.mjs；生产入口强制统一绝对锁路径。新增提交回执 `{outcome:'submitted_unverified',confirmation_clicked:true,po_id,supplier_code,xlsx_sha256,draft_id}` 严格绑定当前条目与非空当前 draft_id，只记待核验，SQL 逐行核对才 ACK；重启不重放 Save。旧 `{saved:false,confirm_clicked:true}` 不提升。主脑最近全量测试输出在 `tj-po-worker-final-parent-tests.log`（不把测试通过当真实业务执行）。
- **最新 helper（下一步用这一份）**：`/home/hermes/.hermes/cache/scratch/tj-stage30-unified-build/stage31-po-gr-ipc/`，唯一部署代码 `artifacts/ipc/tj-ipc-helper.mjs` + 固定薄壳 `tj-ipc-run.ps1`；双通道 po-req/po-resp 与 req/resp，独占 session、原子 claim、expires、fsync attempted、固定请求回执、write-once。主脑实际跑 `bash run_all.sh` 通过；执行的是同一将部署 JS，不是镜像。PS 5.1 与 Windows 实际行为未验；所有业务能力 false，GR 永远 fail-closed。
- **最新 PAD 产物仍不可导入**：该目录 `artifacts/STAGE31_PO_GR_DISPATCHER_PREP.txt` 只是两动作规格；JSON 未合、GRN 未合、PO 实际证据未接。目录名 stage31 是执行器产物名，不代表项目已越过 Stage30。上层旧 `STAGE30_UNIFIED_MAIN_V2_CANDIDATE.txt` 已被主脑拒绝：共享 current.json 串位风险、把 PREPARED 状态当 enter 提交、enter/commit 错用同型回执、仅 PO 非统一；不得部署。
- **真实 JSON 原生语法已到手**：`/home/hermes/.hermes/cache/scratch/tj-stage30-json-native/STAGE30_JSON_BINDING_NATIVE.txt`，原文三动作：`SET JsonText ...` → `Variables.ConvertJsonToCustomObject Json: JsonText CustomObject=> JsonAsCustomObject` → `SET JsonA TO JsonAsCustomObject['a']`。目标机新建 `TJ_STAGE30_JSON_SYNTAX_PREP`，只含非业务动作，未 Run；ctrl+s 无报错不等于独立落盘验证，保存状态 UNKNOWN/UNVERIFIED。remote Outbox 同名 txt 已由执行器读回，主脑尚未二次查回这份。
- **真源码不再缺**：`private/stage30/source-native/`（gitignored，内嵌截图不得入 Git）已持久保存 IRS_Add_Item、IRS_Select_UOM、原统一 Main、`STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` 与 `STAGE29G_ENTRY_ACTION_BODY.txt`。前三项父脑重读远端比字节一致；GRN 是从现存 Outbox 原件重拉，不是新录入。GRN 有真实 Data Panel→Ctrl+A/C→TSV→逐行核对逻辑，勿再称没有整表路径；该 selector 是 GR 专用，不可直接套 PO。
- **PO 参数化候选**：`/home/hermes/.hermes/cache/scratch/tj-stage30-po-entry-adapt/`。初始化覆盖绑定、4000/C17 误拒已修；主脑发现 unittest.main 位于新增类之前，已移到底并实跑包含行为解释器的全部测试。该候选未导入，仍缺真实空表/整表/供应商名称证据与 draft_id，不能以 attestation 非空冒充机器证明；待与真实 JSON 绑定后再验收。修改测试入口后 MANIFEST 中该测试文件摘要过期，需程序重建，不能误判业务原件损坏。
- **历史错误须保留纠正**：UOM Display 在真实源码中 DISABLE，不是活跃阻塞；Add_Item 的 Yes 是加货确认，不是保存确认；SendTextAsHardwareKeys=False 不能写成硬件输入已证。空 UIA grid 本轮只说明该快照无行；旧 grn_snap_start.json 同 grid 曾有 Qty row0/1，不能断言机器无法读表。
- **范围与审批**：本轮未运行任何 PAD flow、未启动 Worker/常驻服务、未投递真实队列、未 Save/ACK/新建真实业务订单、未改桥/DB/UI/推送器；三张历史成功单未动。只新增源文件与非业务语法准备 flow。原业务全权授权仍受当前全局运行边界约束，不得凭离线绿灯启用生产。
- **剩余业务缺口**：PO 实际 draft/独立整表证据/保存确认上下文；GRN JSON 参数化、日期与独立保存分支；GR adapter isReady 目前只看旧心跳需能力闸；本地 runtime 仍 GR→PO 非依赖调度；worker 专有 PO 队列尚无生产者；public 投递意图/ACK/RLS 本轮未实查；单机锁不能代替跨主机服务端 claim。
- **归档副本入口**：`/home/hermes/projects/TJ-AI-Ops/private/stage30/session-prep/` 已按程序逐文件复制并核对摘要，`archive-receipt.json` 为机器清单，目录 Git 忽略。`json-native/` 是真实 JSON 语法；`unified-build/stage31-po-gr-ipc/` 是最新唯一 helper；`entry-adapt/` 是参数化候选；`po-save-prep/` 是保存候选；`original-po/` 是构建所需旧原件。内嵌截图/原件不得入 Git。缓存失效后用此副本，不重新取源。
- **下一步第一步**：从归档副本读真实 JSON txt 与最新 helper/PS/REPORT，接到同一个原生 Main，按实际消费者检验变量绑定与 enter 真 draft 回执；不要再写镜像、再做全量旧功能盘点、或把所有门关闭当完成。构建脚本的旧 scratch 绝对路径须先核对实际存在，再显式适配到归档源，不把字符串替换当迁移已完成。

## 本轮本地推进（优先于下方历史步骤）
- PO 实际投递是 XLSX，不是 GR receipt_event task；无 PO 服务端 claim RPC，未发明。真实 ACK 契约位于 Stage25 分支，本轮仅按源码实现客户端，未实时核实 public 是否已部署。
- `po-worker-core` 与统一 runtime 已接进 `worker.mjs`；PO 队列配置与真实授权均默认关闭。SQL 回查不再用期望输入补缺行/引用，回执要求完整身份，保存前核对本单投递 SHA 和 IRS 预存在；严格 PO 账本与整轮锁已实现。
- 主脑复跑全套测试通过；跨轮次/重启持久暂停（`.halt.json`）独立审查已返回，其指出的处理器外泄异常绕过已补测试修复。生产入口强制显式统一绝对锁路径，暂停/撞锁时常驻进程失败退出；均属离线验证，不视为生产验收。
- PAD 候选在 `/home/hermes/.hermes/cache/scratch/tj-stage30-pad-prep/`，仅 PREPARED_NOT_IMPORTED/NOT_RUN。静态通过不证明 PAD 语法执行或保存成功；非空 intent 字段也不证明持久授权。
- STAGE26 主体仍有人工确认与剪贴板令牌；CALL 子流程原生体现已从目标机取回，副本在 gitignored `private/stage30/source-native/`。新源证实 UOM Display 已 DISABLE，不能再当作活跃弹窗。参数化初版主脑发现初始化覆盖与供应商格式错误，已退修，未导入。PO 保存候选只报告 confirm_clicked，`saved` 恒 false，与 Worker 成功路径未对齐；不能伪造 saved=true。
- 现有 PO 推送器投 PAD 自管 Pending，Worker 要独占队列；生产者未适配，不能指向同一 Pending 抢文件。PAD 未实现 `po_enter/po_commit/po_ipc_expiry`，因此保持不就绪。
- 更详细的验收证据、剩余限制与接续入口见 `stage30-po-worker-local-validation.md`。本轮不触碰生产、历史成功单、真实队列、凭据；没有 commit/push/部署。

## 目标及完成标准
员工每天 IRS Backup 完成 → 打开 PAD Console → 点一次统一 Main 的 Run → 自动依次处理 PO Queue + GRN Queue → IRS 单次受控 Save → SQL 独立核验 → Website ACK → 输出成功/异常报告。**不是只做 GRN，也不是开两个独立 PAD Runner**——一个统一 Dispatcher/Main，复用现有 Auto PO 与 Auto GRN 业务模块。

## 已定结论与理由
- **Auto PO 之前已经开发过**，不是从零。附件 `flow auto po.txt`（357KB，PAD 原生导出）在 IRS 机 `C:\Users\Administrator\Downloads\flow auto po.txt`；本地副本 `/home/hermes/.hermes/cache/scratch/tj-auto-po/flow_auto_po.txt`。
- **两条 Auto PO 成功记录（都不重做）**：
  - PO-000011 → IRS PO26000778（人工监督 Save + 核对，历史文档 IRS_POS_SOT_v1.0_DRAFT 记录）
  - PO-000028 → IRS PO26000785（人工监督 Save + Website ACK，Downloads 有 PO000028_PRE/POST_SAVE 截图）
- **Auto GRN 成功记录（不重做）**：PO26000784 → GRN GN26007060（录入 PAD flow + Save/F8/Yes/日期此前是人工经 bridge 补做，非 PAD 自动）。
- 两条都要保留，但不能把「人工监督成功」冒充「完整自动化 PASS」。

## 当前事实与证据
- **附件 Main 动作链**：扫 `PO_Queue\Pending` 的 *.xlsx → LOOP FOREACH → 跳过 Done/Failed/Processing 已存在文件（防重复）→ File.Move Pending→Processing → 读 Excel `PO_Lines` 工作表 → CALL 5 子流程 → Save → Yes → Close。
- **5 个子流程（附件只含 Main，子流程本体在 Windows PAD）**：
  - `IRS_Check_PO_Reference`（查 PO 引用）
  - `IRS_Open_PO`（Vendor tab → Purchase Order → 填供应商；参数 TargetSupplierCode/TargetPOID）
  - `IRS_Add_Item`（加货品 + 处理 Existing PO 的 Yes 弹窗；参数 TargetItemCode）
  - `IRS_Select_UOM`（选单位；参数 TargetUOM）
  - `IRS_Edit_Item`（填 Qty/Unit Price，Quantity 数字键盘路径；参数 TargetQty/TargetUnitPrice；单行历史实测通过）
- **附件里所有 IRS CALL + Save/Yes 都是 DISABLE**（导出时状态，不代表 Windows 今天）。
- **Windows 当前是 V5 演进版**（历史文档记录）：PAD 首页 Flow 有 `IRS_PO_Automation`（原始，不动）、`TJ_MULTI_PO_HANDOFF_READONLY_V4`、`TJ_MULTI_PO_V5_IRS_TEST`（28 个子流程，Main 只调 `TEST_MULTI_PO_PAD_4ROW_DRYRUN_V2A_READONLY_COMPLETE`）。成功动作路径 = `Click UI element → Tab item 'Vendor'` → `Button 'Purchase Order'`（不要回退到旧 IRS_Open_PO 的失败 Ribbon Selector）。
- **Auto PO 距「一次 Run 全自动保存 + ACK」缺**：自动 Save 前核对、durable Save Intent + 单次 Save、保存后 SQL readback（拿 PO Number）、Website ACK 回写、批量循环崩溃恢复。
- **待实测（下一步）**：Windows PAD 当前实际 Flow/子流程清单——哪些存在、哪些 DISABLE、哪些已实测。**不得用附件覆盖，不得凭历史文档猜**，以最新真实代码 + 实测为准。

## 按需读取
- 附件源码：IRS 机 `C:\Users\Administrator\Downloads\flow auto po.txt`（357KB）+ 本地 `/home/hermes/.hermes/cache/scratch/tj-auto-po/flow_auto_po.txt`
- Auto PO 历史交接文档（已拉本地 `/home/hermes/.hermes/cache/scratch/tj-auto-po/`）：`IRS_POS_AUTOMATION_SOT.md`、`IRS_POS_AUTOMATION_SOT_v0.2.md`、`IRS_POS_SOT_v1.0_DRAFT_2026-11-12_MULTI_PO_GR_HANDOFF.md`、`IRS_MultiPO_PAD_Handoff_V3_READONLY.ps1`、`IRS_POS_Project_Sources_Update_v1.0_2026-11-12.md`
- Downloads 还有 `PAD_STAGE20C_PO878329_TWO_LINES_UNSAVED_V2_COMPLETE_WITH_REPOSITORY.txt`（626KB，另一份 PO flow）等历史产物。

## 批准边界
- 全权授权（用户 2026-11-22）：需要真实订单可自建（进 PO/GRN），当真实处理直接跑，最终要 PO Number 和 GRN 单号，不反复做测试订单。保留底线：绝不重收 GN26007060/PO26000784、绝不重做 PO-000011(→PO26000778)/PO-000028(→PO26000785)、防重复、SQL 核对。
- 统一 Main 时 PO、GRN 保持各自录入/保存/回查逻辑，**不能把 GRN 的 F8/Yes/日期操作直接套用到 PO**，也不能把 PO 的 Save 套到 GRN。
- 保存结果不明一律 NEEDS_REVIEW，禁止盲目重试；只有保存后逐行 SQL 核验通过才 ACK。
- 真实生产 Save 仅针对新的合法已审批任务，不以 synthetic QA 或历史单据测试。

## 下一步
1. ~~验收 GRN 循环骨架~~ **已完成（部分验证，2026-11-22 23:22）**：TJ_STAGE30_MANUAL_MAIN 建成 30 动作（变量初始化 + Loop(1..1000000000) + 脚本A写心跳/列req/提取request_id+action + 分发 saveEntry/commitSave stub + 脚本B写resp/删req + Else idle计数 + 超时Exit loop + Wait 2）。收尾完成：commitSave stub 补上、G_IdleCount/G_MaxIdle 改 Number、清 3 处残留断点、Status: Saved + Errors 0。Run 验证：心跳每 2 秒 ISO 刷新 ✓、无 req 走 Else/idle 分支 ✓、循环能跑能 Stop ✓。**未验证：有 req→分发→写resp→删req 段**——bridge write 白名单缺 `GR_Queue\IPC\req`（只含 PO_Queue\Pending、GR_Queue\Pending、Downloads\TJ-Hermes-Exchange\Outbox），测试 req 写不进。待办：把 `IPC\req` 加入 bridge write 白名单重部署，或由真实 GR 生产端投递 req 后再验 resp/删除。脚本A 已插入 New-Item 创建 IPC 目录（否则 Set-Content 报错）。
2. ~~实测 Windows PAD 当前 Auto PO Flow/子流程清单~~ **已完成（2026-11-23）**：primary Auto-PO flow = **TJ_STAGE26_AUTOPO_DEV（34 子流程）**，非历史文档误记的 TJ_MULTI_PO_V5_IRS_TEST（V5 演进副本）。STAGE26 子流程 368 动作（NO SAVE 动态录入，护栏齐全）。selector 全集已收集（STAGE26 4 控件 + Stage20C 15 控件 + 旧 flow_auto_po 的 Save/Yes 3/Close 2）。详见 scratch/tj-auto-po/auto_po_current_state_report.md。
3. ~~复用 Auto PO 成功逻辑，补 PO 侧 Save 路径~~ **部分完成（2026-11-23）**：SQL readback 已打通——post-save-readback-po.ps1 + bridge post_readback_po 白名单 + 部署 + 验证（sql post_readback_po PO-000011 4000/C17 → 回查 PO26000778）。commitSave 动作体+selector 素材已备。**剩**：① pad-adapter 加 readBackPo（走 post_readback_po 查 POH_DocNo）② worker-core 加 PO 任务类型 ③ PAD 合成统一 flow（导入需用户手动）。
4. 完成 GRN 统一 Main：F6、PO 匹配、>>、Invoice、Qty V4、日期、Grid 核对、Save、SQL readback。
5. 建共享 Queue 批量入口（统一 Dispatcher/Main）：一次 Run 依次处理 PO + GRN，GRN 必须确认来源 PO 已存在且真正收货审批。
6. 固定 Worker 与 PAD 请求/响应 + 结果持久化，正常运行不依赖 AI 手动点击。
7. 保留 PAD_TRIGGER_MODE=MANUAL|PREMIUM_AUTO，先完成免费 MANUAL。

## 阻塞与避坑
- 见 docs/handoffs/stage30-manual-main-build.md 的「阻塞与避坑」整节（IRS 文本框三路死路、剪贴板注入死路、deInvoiceDate 只能坐标+物理键、重跑 flow 变 4 行等）。
- 连续单页面复位（待核实）：每张单处理前须确保 IRS 在对应起始界面（PO→Vendor/Purchase Order，GRN→Goods Receive）；具体复位逻辑按最新 flow 实测确认，不写死单一固定页。
- IRS POS 凭据仅查项目私有记忆 irs-environment.md，不复制到交接或 Git。
- 大文件/大 JSON 经桥读必须 curl -o 落文件再 python 读（terminal >50KB 截断）。
