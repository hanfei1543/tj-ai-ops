# 任务交接单：Stage30 — 统一 Dispatcher/Main（Auto PO + Auto GRN 一次 Run）

## 接续锚点
新会话第一动作：读 SOT `## 1` + 本交接单，然后继续补 PO 侧 Save 路径。**Auto PO 现状已实测（2026-11-23）：primary = TJ_STAGE26_AUTOPO_DEV，录入 368 动作非从零；PO 侧 SQL readback 已打通（bridge post_readback_po 部署 + 验证 PO-000011→PO26000778）；pad-adapter 已加 readBackPo（测试通过）。剩：worker-core 加 PO 任务类型 + PAD 合成统一 flow（导入需用户）+ 端到端验收。** 绝不重做历史成功记录（PO26000778/PO26000785/GN26007060）。

## 目标（用户 2026-11-22 明确，统一架构）
员工每天 IRS Backup 完成 → 打开 PAD Console → 点一次统一 Main 的 Run → 自动依次处理 PO Queue + GRN Queue → IRS 单次受控 Save → SQL 独立核验 → Website ACK → 输出成功/异常报告。**不是只做 GRN，也不是开两个独立 PAD Runner**——一个统一 Dispatcher/Main，复用现有 Auto PO 与 Auto GRN 业务模块。

## 重要历史真相（勿重蹈「以为 Auto PO 没做过」的覆辙）
- **Auto PO 之前已经开发过**，不是从零。附件 `flow auto po.txt`（357KB，PAD 原生导出）在 IRS 机 `C:\Users\Administrator\Downloads\flow auto po.txt`；本地副本 `/home/hermes/.hermes/cache/scratch/tj-auto-po/flow_auto_po.txt`。
- **两条 Auto PO 成功记录（都不重做）**：
  - PO-000011 → IRS PO26000778（人工监督 Save + 核对，历史文档 IRS_POS_SOT_v1.0_DRAFT 记录）
  - PO-000028 → IRS PO26000785（人工监督 Save + Website ACK，Downloads 有 PO000028_PRE/POST_SAVE 截图）
- **Auto GRN 成功记录（不重做）**：PO26000784 → GRN GN26007060（录入 PAD flow + Save/F8/Yes/日期此前是人工经 bridge 补做，非 PAD 自动）。
- 两条都要保留，但不能把「人工监督成功」冒充「完整自动化 PASS」。

## Auto PO 源码审计结论（2026-11-22，基于附件 + 历史文档）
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

## 关键文件位置
- 附件源码：IRS 机 `C:\Users\Administrator\Downloads\flow auto po.txt`（357KB）+ 本地 `/home/hermes/.hermes/cache/scratch/tj-auto-po/flow_auto_po.txt`
- Auto PO 历史交接文档（已拉本地 `/home/hermes/.hermes/cache/scratch/tj-auto-po/`）：`IRS_POS_AUTOMATION_SOT.md`、`IRS_POS_AUTOMATION_SOT_v0.2.md`、`IRS_POS_SOT_v1.0_DRAFT_2026-11-12_MULTI_PO_GR_HANDOFF.md`、`IRS_MultiPO_PAD_Handoff_V3_READONLY.ps1`、`IRS_POS_Project_Sources_Update_v1.0_2026-11-12.md`
- Downloads 还有 `PAD_STAGE20C_PO878329_TWO_LINES_UNSAVED_V2_COMPLETE_WITH_REPOSITORY.txt`（626KB，另一份 PO flow）等历史产物。

## 批准边界 / 授权
- 全权授权（用户 2026-11-22）：需要真实订单可自建（进 PO/GRN），当真实处理直接跑，最终要 PO Number 和 GRN 单号，不反复做测试订单。保留底线：绝不重收 GN26007060/PO26000784、绝不重做 PO-000011(→PO26000778)/PO-000028(→PO26000785)、防重复、SQL 核对。
- 统一 Main 时 PO、GRN 保持各自录入/保存/回查逻辑，**不能把 GRN 的 F8/Yes/日期操作直接套用到 PO**，也不能把 PO 的 Save 套到 GRN。
- 保存结果不明一律 NEEDS_REVIEW，禁止盲目重试；只有保存后逐行 SQL 核验通过才 ACK。
- 真实生产 Save 仅针对新的合法已审批任务，不以 synthetic QA 或历史单据测试。

## 下一步（按序）
1. ~~验收 GRN 循环骨架~~ **已完成（部分验证，2026-11-22 23:22）**：TJ_STAGE30_MANUAL_MAIN 建成 30 动作（变量初始化 + Loop(1..1000000000) + 脚本A写心跳/列req/提取request_id+action + 分发 saveEntry/commitSave stub + 脚本B写resp/删req + Else idle计数 + 超时Exit loop + Wait 2）。收尾完成：commitSave stub 补上、G_IdleCount/G_MaxIdle 改 Number、清 3 处残留断点、Status: Saved + Errors 0。Run 验证：心跳每 2 秒 ISO 刷新 ✓、无 req 走 Else/idle 分支 ✓、循环能跑能 Stop ✓。**未验证：有 req→分发→写resp→删req 段**——bridge write 白名单缺 `GR_Queue\IPC\req`（只含 PO_Queue\Pending、GR_Queue\Pending、Downloads\TJ-Hermes-Exchange\Outbox），测试 req 写不进。待办：把 `IPC\req` 加入 bridge write 白名单重部署，或由真实 GR 生产端投递 req 后再验 resp/删除。脚本A 已插入 New-Item 创建 IPC 目录（否则 Set-Content 报错）。
2. ~~实测 Windows PAD 当前 Auto PO Flow/子流程清单~~ **已完成（2026-11-23）**：primary Auto-PO flow = **TJ_STAGE26_AUTOPO_DEV（34 子流程）**，非历史文档误记的 TJ_MULTI_PO_V5_IRS_TEST（V5 演进副本）。STAGE26 子流程 368 动作（NO SAVE 动态录入，护栏齐全）。selector 全集已收集（STAGE26 4 控件 + Stage20C 15 控件 + 旧 flow_auto_po 的 Save/Yes 3/Close 2）。详见 scratch/tj-auto-po/auto_po_current_state_report.md。
3. ~~复用 Auto PO 成功逻辑，补 PO 侧 Save 路径~~ **部分完成（2026-11-23）**：SQL readback 已打通——post-save-readback-po.ps1 + bridge post_readback_po 白名单 + 部署 + 验证（sql post_readback_po PO-000011 4000/C17 → 回查 PO26000778）。commitSave 动作体+selector 素材已备。**剩**：① pad-adapter 加 readBackPo（走 post_readback_po 查 POH_DocNo）② worker-core 加 PO 任务类型 ③ PAD 合成统一 flow（导入需用户手动）。
4. 完成 GRN 统一 Main：F6、PO 匹配、>>、Invoice、Qty V4、日期、Grid 核对、Save、SQL readback。
5. 建共享 Queue 批量入口（统一 Dispatcher/Main）：一次 Run 依次处理 PO + GRN，GRN 必须确认来源 PO 已存在且真正收货审批。
6. 固定 Worker 与 PAD 请求/响应 + 结果持久化，正常运行不依赖 AI 手动点击。
7. 保留 PAD_TRIGGER_MODE=MANUAL|PREMIUM_AUTO，先完成免费 MANUAL。

## 阻塞与避坑（已踩，勿重蹈）
- 见 docs/handoffs/stage30-manual-main-build.md 的「阻塞与避坑」整节（IRS 文本框三路死路、剪贴板注入死路、deInvoiceDate 只能坐标+物理键、重跑 flow 变 4 行等）。
- 连续单页面复位（待核实）：每张单处理前须确保 IRS 在对应起始界面（PO→Vendor/Purchase Order，GRN→Goods Receive）；具体复位逻辑按最新 flow 实测确认，不写死单一固定页。
- IRS POS 登录 ID=BOTP/PASSWORD=BOTP，见项目记忆 irs-environment.md（不入 Git）。
- 大文件/大 JSON 经桥读必须 curl -o 落文件再 python 读（terminal >50KB 截断）。
