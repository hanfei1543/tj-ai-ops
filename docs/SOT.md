# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 21:58 UTC（PO-000061 全链跑通：采购 PO26000815 + 收货 GN26007150 均已入 IRS 并 verified；GR 真因=发票号大小写敏感已修；GRN fix5 已落盘 V3、Main Running）

## 1 当前焦点与下一步
- **接续锚点**：GR 自动放行已生效并跑过一次全链（PO-000061）；但 PO-000062 的 GRN 录入卡在「F6 选 PO」——两次尝试都 PO_FIELD_MISMATCH、IRS 未生成任何收货单（SQL 回查 0 行）。下一步＝改 GRN_ENTRY 的 F6 选单段（加"选单成功"校验，失败明确 fail-closed），再重跑该任务。
- **当前焦点**：PO-000062 采购段已自动跑通（IRS PO26000816，供应商 4000/A03，明细 1010001000002 qty1 19.76），网站映射+ACK 已完成（receipt 98b4a974 accepted）。发现并修复第二类隐患：看门狗只看心跳，会在 worker 保存跨分钟任务时把进程重启（PO-000062 被判 save_intent_interrupted 的真因）；已部署 watchdog v2（读 worker.loop.lock 的 pid，进程活着绝不重启）。GR 任务 bcad14db 两次 entry 都 fail-closed(PO_FIELD_MISMATCH)：截图+手动验证显示 F6 没有打开选单、PO# 字段始终为空，而流程把那段写死为"点了就当成功"，所以继续往下走才失败。
- **下一步**：①GRN_ENTRY 的 F6 段改成"点 PO# → F6 → 等 → 校验选单/PO# 已填，不成就 fail-closed 带明确 reason"，并去掉靠盲坐标的 OK/选行 ②清理 IRS 里遗留的空 GRN 表单（F4 当前无效，需换关窗方式）③重跑 bcad14db（已重置 ready 的流程要再做一遍）④跑通后请用户新开一张单验证整链。
- [待核实] 发票号大小写修好后，下一次 GR 是否还会出现别的 evidence 比对差异（如 DO/日期格式）未验证。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。
- **对外简报**：这张单的采购和收货今天都真进了 IRS 并核对上（采购单 PO26000815、收货单 GN26007150）。中间程序把「发票大小写不同」当成不一致挡住了，已经修好并补记，以后同一张单不会再被卡。

## 2 交接上下文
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

- [待核实] GRN fix5 已落盘 V3（204 动作）并 Main 已 Run；GR 段尚未真机跑通。
- [机器铁证] PO-000061 收货已 verified：IRS GN26007150（SQL post_readback row_count=1 item 1010001000006 qty1 price13.8 GRH_Reference=T555684）；tj_gr_tasks 50088ae2 status=verified verified_at=2026-11-29T21:57:32Z；tj_gr_receipt_events GR-20261129-1926ccc1 status=verified irs_grn_no=GN26007150。
- [机器铁证] 真因修复：tj_gr_verify_evidence 发票号比较改大小写不敏感（migration 20261130_gr_verify_invoice_case_insensitive.sql 已应用到线上）；worker 原始 verified 证据（tj_gr_task_callbacks id=91）复跑 verify 由 ok:false(mismatch irs_invoice_no T555684 vs t555684)→ok:true。
- [PROGRESS] 任务收尾为人工修复：needs_review→saved_unverified（tj_gr_audit task_status_manual_repair 已记），再经 tj_gr_api task_result 以 executor 身份重放 verified（callback cb-verified-repair-50088ae2-20261130-v2）；脚本 scratch/gr_verify_repair.py，证据快照 scratch/gr_grn_evidence_50088ae2.json。
- [机器铁证] GR 自动放行已上线（用户批准）：migration 20261130_gr_auto_release.sql 已应用——core+人工入口+auto_release+两触发器；实测 verified 事件调用=STATE verified（不重复放行）、缺映射事件=MAPPING_MISSING（不建任务）。
- [机器铁证] 自动放行真机生效：PO-000062 映射 verified_at=22:16:16 → 事件 GR-20261129-8165795b 自动 released（同秒）+ 任务 bcad14db 建立 + outbox dispatched + worker 领取；无需人工点放行。
- [机器铁证] PO-000062 采购段自动跑通：IRS PO26000816（4000/A03，1010001000002 qty1 19.76，SQL post_readback_po row_count=1）；`tj_gr_po_mapping_ack` 映射 + `tj_po_ack_ingest` ACK accepted（receipt 98b4a974）；worker ledger seq3522-3525，其中 3525=needs_review save_intent_interrupted。
- [机器铁证] watchdog v1 误杀真因：watchdog.log 22:10:02「heartbeat stale 1059s, restarting worker」，正在保存 PO-000062 的进程被杀 → 账本停在 save_attempted。已部署 watchdog v2（C:\TJ_STAGE29\worker\watchdog-worker.ps1，2052B sha b3d266f1…）：先读 worker.loop.lock 的 pid，进程活着只记日志不重启，僵死>30 分钟才强杀；单次试跑确认不误杀（worker pid 未变）。
- [机器铁证] GRN_ENTRY PO 号读回加固已落盘 V3：双击点 Edit 15 + WAIT 2 + CtrlA/C + 失配再重试一次；593 动作（原 576），重开复核 593/Errors 0；本地 scratch/v3_grn_entry_fix1.txt sha b28e6ce0…、Outbox grn_entry_fix1.txt 同 sha。
- [机器铁证] 但 GR 仍两次 fail-closed(PO_FIELD_MISMATCH)：PAD result 5873799a（attempt1）与 be8da7cb（attempt2）均为 entry_failclosed，evidence actual/header/full_grid 全 false；截图为证：GRN 窗口有 PO26000816+供应商，但 PO Information 明细空、PO# 输入框空；手动 focus IRS 后按 F6 也不弹选单 → 流程把「点 Account(242,199)+F6+盲坐标 OK(568,822)/选行(210,397)」当成功、实际没选中。IRS SQL post_readback(GRN, PO26000816) row_count=0 → 全程没有生成收货单，无重复风险。
- [机器铁证] 任务 bcad14db 现为 claimed/attempt2，账本已补 received 记录、任务文件已回 GR_Queue\Pending；DB 曾按人工修复置 ready 并写 tj_gr_audit(task_status_manual_repair)；worker pid 18068 在跑但 PAD Main 已 Stop（22:47 手动 Stop 便于排查）。
- [待核实] IRS 里遗留一张空的 Goods Received Note #PO26000816 表单，F4/ESC（软件与 --force）均未关掉；下次开跑前需先清掉，或确认流程能在残留表单上正确选单。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:9fe7a1c35ed9dba52524 -->
## CLI 自动交接状态

- 时间：2026-11-29T21:36:41+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/9fe7a1c35ed9dba52524.json`
- 原会话：`20261129_203708_91cac8`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
