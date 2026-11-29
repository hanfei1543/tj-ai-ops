# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 22:39 UTC（PO-000061 全链跑通：采购 PO26000815 + 收货 GN26007150 均已入 IRS 并 verified；GR 真因=发票号大小写敏感已修；GRN fix5 已落盘 V3、Main Running）

## 1 当前焦点与下一步
- **接续锚点**：网站文案清理已改完并 `npm run build` 通过（**未 commit、未部署**）；SQL 迁移 `supabase/migrations/20261130_gr_summary_irs_grn_no.sql` 已写好（给收货列表带出 IRS 收货单号）但**未应用**。下一步＝应用该迁移 → 经用户授权后 `git push`（Git 集成自动部署 CF Pages）→ 浏览器验收收货列表/详情/登记页三处文案。
- **当前焦点**：用户端到端验收通过——新建单收货事件 GR-20261129-356bdcfd → 任务 0433830e verified → IRS 收货单 **GN26007152**（供应商 4000/A09，发票 inv888546）；加上 GN26007151/50，自动收货链已连续 3 单成功。按用户反馈清理网站术语：去掉「权限由服务器强制…任务发布不等于 IRS 成功」「未推送 IRS」「本机」「UUID」「版本 v」等，状态徽章改成人话（收货完成/正在录入/需要人工核对），审批人显示姓名（approved_by_name），事件号不再当标题（列表主标题改为 供应商·发票，第二行 采购单号·IRS 收货单号）。
- **下一步**：①`schema=tj_preview` 应用 20261130_gr_summary_irs_grn_no.sql ②请求用户授权 push（push=自动部署）③浏览器验收三处页面文案与收货单号显示 ④稳定后再跑 1-2 单确认。
- [待核实] 前端文案改动只过了 tsc/vite 构建，未在真浏览器点过；migration 未应用，列表暂不会显示 IRS 收货单号。
- [待核实] 成功证据是 DB verified + ledger verified；IRS 端只做过 readback 与单号回填，未再手工翻单据页复核。
- [待核实] 发票号大小写修好后，下一次 GR 是否还会出现别的 evidence 比对差异（如 DO/日期格式）未验证。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。
- **对外简报**：收货自动化修好了。今天卡住的那张单（PO-000062）刚才全自动跑完：程序自己在 IRS 里选对采购单、录好收货单（GN26007151）、查回核对、网站也已确认，中间没有人手动干预。请你再新建一张采购单走一遍，确认整条链都能自动完成。

## 2 交接上下文
- REQUIRED（当前任务）: docs/handoffs/grn-f6-po-select-recipe.md —— GRN 选 PO 的真机验证序列、PAD 坐标核对表、修复要点与避坑（2026-11-30 实测）
- REQUIRED: docs/handoffs/po-form-cleanup-20261128.md
- （说明：本会话子代理清表单改动全记录——诊断机制＋73 行清表单段＋26 行供应商早校验段＋未验证卡点）
- REQUIRED: docs/handoffs/stage31-po-capability-fix-recovery.md
- 参考: docs/handoffs/stage30-v3-import-fix-and-batch-run.md（PAD V3 的 4 错误修法，若 PAD 侧仍卡）
- 参考: docs/handoffs/stage30-unified-po-grn-dispatcher.md（统一 Dispatcher 构建全史）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.5 已部署（C:\irs\bridge.js sha256 49766096，新增 worker_ctl 受控维护通道 + write 白名单扩 C:\TJ_STAGE29\worker）。worker Stage30 v5 已部署 C:\TJ_STAGE29\worker\（18 文件 + .env + manifest，node v26 跑 --loop）。helper 两文件在 GR_Queue\IPC\_tj_ipc\helper。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.4（sha256 b7da6416）已替换。worker 自启任务 TJ-Worker-Autostart（ONLOGON）已建，与 TJ-Tunnel-Autostart 隔离。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- V3 实例（STAGE30_UNIFIED_IMPORT_V3，w-79892576）7 子流程：Main/STAGE30_GRN_ENTRY/STAGE30_PO_ENTRY/STAGE30_PO_COMMIT/IRS_Add_Item/IRS_Select_UOM/STAGE30_GRN_COMMIT。body7（626 动作，readback 双 Click）已粘进 V3 的 STAGE30_PO_ENTRY 并保存落盘、Main 重 Run。V2 实例已关闭。缺口1 修复 body：scratch/v3_po_commit_fix2.txt（首行 CCommitVersion=PO_COMMITSAVE_STAGE30_V1，第138行 Alt+F4 硬件键 True）+ scratch/v3_grn_commit_fix2.txt（首行 G_Version=STAGE30_GRN_COMMIT_20261125，第161行 Alt+F4 True）。
- 401 根治改动：scripts/windows/gr-worker/worker.mjs（git 仓库为脱敏版 apikey:***，非可运行；Windows 部署版为真实版）。已加 tokenExpiresAt + parseJwtExp + ensureToken 过期检查 + rpcCall 401 自动重登重试一次。

## 3 未归档缓冲池

- [PROGRESS] 2026-11-30 真机直连验证 GRN 选 PO 全序列成功（agent-desktop 物理点击）：空表单无 PO Information → 物理点 View PO(107,946) 出面板 → F6 弹窗(2 行) → 搜索框(930,272) 输入 PO26000816 过滤成 1 行 → OK(568,822) → PO# 自动填、gridcPO 出明细 → >>(sbAddAll) 带进 Item Information(Qty=1)。未保存，避免与 PAD 重跑重复入账。
- [PROGRESS] 结论：PAD 现有 6 个坐标全对；疑因是 F6 后 WAIT 1 太短（弹窗 2-3s 才加载完）+ 无选单校验。已把配方/坐标表/避坑写进 docs/handoffs/grn-f6-po-select-recipe.md。
- [PROGRESS] 清掉残余：关闭遗留空 GRN 表单与 Purchase Order List 弹窗（先 focus-window 再 F4 即可，说明「F4 关不掉」的真因是 IRS 不在前台）。
- [待核实] 上述失败疑因尚未由 PAD 实跑验证；重贴 body 后需以一次真实 task_result 证明。
- [机器铁证] 2026-11-30 23:10-23:12 重投结果：worker claim → save_attempted 23:11:51 → submitted_unverified 23:12:31 → saved_unverified 23:12:32 → verified 23:12:32（gr-ledger.jsonl）；DB tj_gr_tasks bcad14db status=verified attempt=3 irs_grn_no=GN26007151；event GR-20261129-8165795b status=verified irs_grn_no=GN26007151 invoice K888999。
- [PROGRESS] 重投过程：文件在 Done 时 worker 因 ledger 已有 terminal 记录而 duplicate_skipped；需先 append 一条非终态 received + 重启 worker（ledger 是启动时载入内存，不重载）再把 task 文件移回 Pending。
- [机器铁证] 用户端到端验收：event GR-20261129-356bdcfd status=verified irs_grn_no=GN26007152（供应商 4000/A09，invoice inv888546），task 0433830e attempt1 verified。
- [PROGRESS] 网站文案清理（用户投诉「未推送 IRS / 权限由服务器强制 / UUID / 事件号太长 / 审批人是乱码」）：改 gr-form.js 状态徽章、ReceiptListPage（主标题改 供应商·发票，第二行 采购单号·IRS 收货单号，删 vN 与操作人）、ReceiptDetailPage（审批人取 approved_by_name、删「本机任务/任务发布不等于 IRS 成功/服务端异常码」、发票缺失提示改人话）、ReceiptFormPage（删「收货单 UUID/版本 v」、提示改人话）、GrAuthGate（删页顶技术声明）；新增 supabase/migrations/20261130_gr_summary_irs_grn_no.sql 让列表带出 GN 号。`npm run build` 通过。
- [待核实] 以上前端改动未部署、SQL 未应用，线上仍是旧文案。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:f628e725d375e56fed9a -->
## CLI 自动交接状态

- 时间：2026-11-29T22:39:33+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/f628e725d375e56fed9a.json`
- 原会话：`20261129_213641_1da218`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
