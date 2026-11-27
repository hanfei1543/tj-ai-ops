# 任务交接单：Stage30 — V3 导入后修复 + 连续批量验收（Auto PO + Auto GR 一条龙收口）

## 接续锚点（新会话第一动作，读这一行就能开工）
**执行端取证（2026-11-27）**：业务 Windows 的 IRS/PAD 交互会话、只读桥及 Worker v9 已实核，Worker 清单通过 18/18；未证实有现成通道可把部署任务移交给独立授权接收方。桌面 BAT/PAD Run 是日常启动入口，不是部署机制。`~/.hermes/cache/scratch/stage31-entry-audit/` 只采信原始只读证据；不采用其“现在点 V3 Run”或“改 caps／清历史任务”建议。

- V3 候选：`/home/hermes/worktrees/TJ-AI-Ops-v3-grn-wire/scratch/v3-grn-wire/`。独立复跑 `run_all.sh` 通过 helper 13 项和 adapter 7 项，`out/predeploy.json` 明确阻断：收货确认 Yes 未解析；真机明细回读和复位未证。不能把静态通过当成可运行版本。
- 同库/历史对账：`~/.hermes/cache/scratch/stage31-irs-recon/evidence.jsonl`。`iReliance` SQL 回查确认 PO26000795 已全收，GRN 为 GN26007122、剩余 0；GN26007074 是另一张历史 PO。当前 IRS 活动会话的数据库绑定仍未取证。上述单不得重投；Worker 不需要因只读核查而重启。

**店方验收决策（2026-11-27，覆盖此前“需独立测试账套”的假设）**：只用现有 IRS 正式账套进行受控 TEST 单据验收，不另建库或 VM；店方接受实际库存变化。先由执行器只读核实 IRS 当前窗口、队列及 SQL 回查是否同指 `iReliance`，优先用 PO26000795、GN26007074 和已有审批任务交叉核验。历史号码仅作证据，不预设彼此关联，不重建、不重投，不直接修改 SQL 业务数据，不擅自切库。

**当前执行边界**：本会话只做只读核对、离线实现与验证，不生产部署、恢复 worker 或触发真实保存。既有只读证据在 `~/.hermes/cache/scratch/stage30-irs-isolation/`：回查指向生产库，窗口本身不显示库名。接线验收要求：SQL pre_save → 持久 Save Intent → 单次 F8／确认后单次 Yes → SQL 独立核对 → Website ACK；结果不明停，不重试。最终员工备份后手点一次 PAD Run，无 Premium，不依赖 Hermes 才能处理日常单据。

- V3 来源重建确认 GR Main 的提交分支仍是占位，GR 录入未产出完整草稿证据。单行回执在已读回的部署 helper 上通过离线验证；补丁未导入，不能据此启动 V3 过账。
- 超时防迟到执行的代码与测试在 `/home/hermes/worktrees/TJ-AI-Ops-gr-timeout`（未提交、未合并）。审计补丁及故障注入测试在 `~/.hermes/cache/scratch/stage30-gr-timeout/`，V3 单行候选及部署版本契约测试在 `~/.hermes/cache/scratch/stage30-deploy-precheck/`。缓存不是长期归档；部署前重新验证版本与证据。未部署、未产生新 GRN。

**2026-11-27 更新（优先于下方原计划）**：第 1、2 步已真机保存并关窗重开，PO_COMMIT 147、PO_ENTRY 464、设计器 0 错误。下一动作比对 V3 实际 Main／GRN_ENTRY／GRN_COMMIT 与已有原生归档，补齐获准单张的入口、回执与收货保存，不要仅开 caps 后运行。

- 第 3 步只读取证：旧任务 `7f141006-3f1b-4238-bfdf-fa779562cb7a` 已入账为 `GN26007113`、剩余 0；4 个副本只在不会被自动扫描的 NeedsReview/Done，权威账本已终态。未移动、未重投、未改 caps。开这两个 GR caps 只改心跳展示，不会接通业务，不作为上线步骤。既有通道不支持移动历史副本；若仍要求物理隔离，不能绕过白名单。
- 离线候选已见固定 CLOSED、GR 录入缺草稿证据、GR 保存分支为占位；这些不能代替 V3 实际落盘版本的核验。PO 保存后的打印预览及每单起始页复位仍未测试。尚未用 V3 运行或产生新 GRN。
- V3 保存重开证据：`~/.hermes/cache/scratch/stage30-v3-stage2.jsonl`；旧任务与 helper 读回证据：`~/.hermes/cache/scratch/stage30-step3-evidence/`。这些是本地短期缓存，不入 Git。

### 原导入切面（历史）
V3 flow（STAGE30_UNIFIED_IMPORT_V3）已导入 PAD 并保存（draft），4 个 GLOBAL 函数全落地 + 控件解析 24/24。当前唯一硬阻塞 = PO_COMMIT 用了 `UIAutomation.PressButton`，真机 PAD 没有这个动作 → PO 保存支路按现文本不可执行。**第一动作 = 修 PO_COMMIT 131/135 的保存动作（换成 GR 已验证的 press f8 → 点 Yes），重粘 PO_COMMIT 子流程到 V3。**

## 目标及完成标准
打通「网站推 PO → 本机 Run .bat → 自动 PO → 自动 Good Received」一条龙，且**必须连续批量**：多个 PO 一起推过来要依次连续过账，不是只跑一张。最终验收 = 一次推 3 张 PO，依次自动 PO→GRN 全过账，拿到 3 个 GRN 号，不重不漏（SQL 逐行核对）。

## 当前事实与证据
以下为导入当时的基线；后续变化见顶部更新。
- V3 flow 已建（复制 STAGE30_UNIFIED_IMPORT_V2 继承控件库，V2 未改动、仍在跑 Main）。4 函数：Main 104 动作 / STAGE30_GRN_ENTRY 435 / STAGE30_PO_ENTRY 464 / STAGE30_PO_COMMIT 147；共 6 子流程。保存为 draft 已落盘（重新打开复核过）。
- 控件解析 24/24 全命中（含历史缺的 Data Item 'Qty row 0' 与 Edit 'Editing control'，现都在）。
- worker 已最新部署：manifest v9，po-worker-core/worker/worker-core/pad-adapter/po-pad-adapter 五文件 sha256 与本地仓库一致。worker .env 已 TJ_PO_ALLOW_REAL=true、TJ_PO_PAD_CONNECTED=true、TJ_PO_QUEUE_DIR=...\PO_Worker_Queue（均无需再动）。
- V2 的 Main 循环在跑（心跳 20s 刷新，req/po-req 全空，空转）。V3 从未 Run，业务门 CLOSED。
- 本地离线 candidate 最新：private/stage30/session-prep/unified-build/stage31-po-gr-ipc/artifacts/native/STAGE30_UNIFIED_IMPORT_CANDIDATE.txt（1047574B，已推到目标机 Outbox）。

## 已定结论与理由
以下保留原定四处修法；后续变化见顶部更新。
1. 【硬阻塞·PO_COMMIT】131/135 行 `UIAutomation.PressButton Button: appmask[...]['Button 'Save''] Simulate: False` 和 `...['Button 'Yes' 3']`。真机 PAD 无 PressButton 动作。修法 = 换成 GR 已验证的保存方式：press f8（物理键）→ Confirm「Save Purchase Order ?」点 Yes 一次。PO 保存入口 = F8（Quick Access 软盘图标）。参考真机已有的 STAGE30_GRN_COMMIT 子流程（189 动作，F8/Yes 已实现）里的保存动作写法。改完重粘 PO_COMMIT 子流程到 V3（粘纯动作体，见下方避坑）。
2. 【PO_ENTRY】337/346 行 `CALL IRS_Add_Item/IRS_Select_UOM 带参数` → Global 子流程不支持 input/output 参数。修法（历史已定）：CALL 去参数，让 IRS_Add_Item / IRS_Select_UOM 内直接读全局变量 G_PLineItemText / G_PLineUomText。
3. 【连续·PO】PO_COMMIT 末尾 `IF CCommitCloseAllowed = True THEN ...CloseWindow...` 里 CCommitCloseAllowed 初始 False、全程无人设 True → Save 后弹的打印预览窗口不关。修法 = Save 成功后设 CCommitCloseAllowed=True（关打印预览窗口）+ 确保下一张从 Vendor/Purchase Order 起始页开始。
4. 【连续·通用】每张单处理前复位到正确起始页：PO→Vendor tab / Purchase Order；GR→Goods Receive 窗口。不能假设上一张留下的页面状态（PO Save 后主表单清空为新单）。这条 irs-environment.md 标「待核实」，需真机定死。

## 下一步
先核对并补齐实际运行接线，再进行第 4、5 步。以下保留原五步记录。
1. 修 PO_COMMIT PressButton → press f8 + 点 Yes（改离线 candidate 文本 → 重粘 PO_COMMIT 子流程到 V3 → 保存 → 重新复核落盘）。
2. 修 PO_ENTRY CALL 带参 → 全局变量 G_PLineItemText/G_PLineUomText。
3. 修 helper GR caps：把 GR_Queue\IPC\_tj_ipc\helper\tj-ipc-helper.mjs 的 `caps: { save_entry: false, commit_save: false }` 改 true，重新部署；**改前必须先清 GR_Queue 残留 task 7f141006**（在 NeedsReview/Done 里的旧单，防改 caps 后 worker 重 claim 重复 Save）。
4. 建 1 张测试 PO → 切 Main 到 V3（停 V2 Main、Run V3）→ 单张端到端真 Run：PO_ENTER 拿 draft → PO_COMMIT 单次 Save → SQL post_readback_po 回查 POH_DocNo → mapping 回写 → 转 GR → GRN_ENTRY → GRN_COMMIT(F8/Yes) → SQL post_readback 拿 GRN → Website ACK。
5. 连续验收：一次推 3 张 PO，验证依次连续过账拿 3 个 GRN，不重不漏。

## 阻塞与避坑
- 整包粘贴（4 个 FUNCTION 块 + ControlRepository 尾块）在 PAD 动作列表里静默失效，Ctrl+V 无反应 → **必须按子流程分段粘贴纯动作体**（剥掉 FUNCTION/END FUNCTION 外壳）。
- 子流程标签用下拉列表 UIA 无效（AMBIGUOUS_TARGET），改用「点 Subflows 按钮 → N×Down → Enter」打开。
- 动作列表里 delete 键无效，Ctrl+X（剪切）才生效。
- 1MB 级粘贴后 Designer 会 UIA 无响应数十秒，需等待，勿重复粘贴。
- V2 正在 Designer 跑 Main 循环时，Create a copy 会因 Currently editing 全灰 → 先点 Stop + 关 V2 Designer，操作完立即重开 V2 点 Run 恢复心跳（中断约 5 分钟，无在途任务丢失）。
- 大文件/大 JSON 经桥读必须 curl -o 落文件再 python 读（terminal stdout >50KB 截断、b64 损坏）。

## 工具与通道（VPS 侧操作 IRS 目标机）
- 桥 = http://127.0.0.1:9000（POST JSON，双层信封）。封装客户端 /home/hermes/projects/TJ-AI-Ops/scripts/tj-bridge-helper.py，调用时传所需子命令和参数。
- 子命令白名单：agent-desktop 只读/UI 操作、sql pre_save/post_readback/post_readback_po、worker_ctl（status/logs/verify/deploy/start/stop/restart）、clip_set（设剪贴板，上限 2MB）、read/list/write（各自白名单）。
- read/list 白名单含 C:\TJ_STAGE29、GR_Queue、PO_Queue、Downloads；PO_Worker_Queue 不在白名单（list 会被拒）。
- 派真机操作给 delegate_task 子代理（主脑不要自己直连逐步操作）；同一工作区一次一个 agent。

## 批准边界
- 可自建订单直接跑，最终要 GRN 号；不反复做测试订单 / NO SAVE 试跑。
- 底线：绝不重收 GN26007060（PO26000784）、绝不重做 PO-000011(→PO26000778)/PO-000028(→PO26000785)、防重复入账（保存结果不明先查真实单据不重复提交）、SQL 独立核对（保存后查回才称成功）。

## 现场铁律（IRS 真机操作）
- IRS 登录 = BOTP/BOTP，跑前重启 + 登录（登录必须 click btnOK，press return 无效）。
- PO Save = F8 → Confirm「Save Purchase Order ?」→ Yes；保存后弹打印预览窗口、主表单清空为新单。GR Save = F8 → Confirm「Save Goods Receive?」→ Yes。
- Invoice Date = receive_date（网站收货日期）、Due Date 不填、Post Date 写死。readback 核 GRH_PostDate 不能拿 UpdDate/InvoiceDate 当收货日期。
- 凭据不入 Git：irs-environment.md（BOTP 登录）、worker-credentials.md（executor 账号 + worker_ctl）、preview-site-login.md（预览网站登录）。都只存项目记忆库 /home/hermes/project-memory/TJ-AI-Ops/。

## 按需读取
- 上一交接单（统一 Dispatcher 构建全史）：docs/handoffs/stage30-unified-po-grn-dispatcher.md。
- IPC 协议：docs/handoffs/stage30-pad-ipc-protocol.md。
- 本交接单为当前唯一 REQUIRED 交接单，其余为参考。
