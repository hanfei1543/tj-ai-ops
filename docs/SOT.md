# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 22:39 UTC（PO-000061 全链跑通：采购 PO26000815 + 收货 GN26007150 均已入 IRS 并 verified；GR 真因=发票号大小写敏感已修；GRN fix5 已落盘 V3、Main Running）

## 1 当前焦点与下一步
- **接续锚点**：fix2 已上机——`scratch/v3_grn_entry_fix2.txt`（sha a55043c4）已用 pad_paste_v3.py 重贴进 V3 的 STAGE30_GRN_ENTRY 并 Ctrl+S 保存，Designer 状态栏 593 Actions 与预期一致（只验了动作数，**未运行**）。下一步＝把 bcad14db 重新入队 + PAD Main Run，跑一次真机验证选 PO 是否成功（失败会 fail-closed，不会写出脏单）。
- **当前焦点**：真机验证＋fix2 上机已完成，**还没跑过**。PAD Main 仍 Stop、worker 空转、IRS 无遗留表单，bcad14db 仍是 claimed/attempt2、无 IRS 收货单。根因结论：空表单无 PO Information 面板（须先物理点 View PO）、F6 弹窗要 2-3s 加载、PAD 只等 1 秒就过滤导致网格空、OK 返回空，且代码无条件置 G_F6Verified=True 掩盖真因。
- **下一步**：①把 bcad14db 重新入队（task→ready、outbox→pending、清 claimed、GR_Queue 文件回 Pending；协议以 worker-core 为准，别手改状态机）②PAD Main Run（V3 实例）③跑通则确认 IRS 收货单号＋网站回填；仍 fail-closed 就看 reason 继续改 ④之后请用户新开一张单验证整链。
- [待核实] 发票号大小写修好后，下一次 GR 是否还会出现别的 evidence 比对差异（如 DO/日期格式）未验证。
- [待核实] GRN 两次失败根因＝F6 后 PO#/明细仍空，IRS 无收货单（SQL 回查 0 行）。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。
- **对外简报**：这张单的采购和收货今天都真进了 IRS 并核对上（采购单 PO26000815、收货单 GN26007150）。中间程序把「发票大小写不同」当成不一致挡住了，已经修好并补记，以后同一张单不会再被卡。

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
