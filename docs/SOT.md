# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 21:58 UTC（PO-000061 全链跑通：采购 PO26000815 + 收货 GN26007150 均已入 IRS 并 verified；GR 真因=发票号大小写敏感已修；GRN fix5 已落盘 V3、Main Running）

## 1 当前焦点与下一步
- **接续锚点**：GR 自动放行已上线（用户批准方案 1：点「收货」后只要 IRS 单号映射已验证就自动 release，不再人工点「放行」）。下一步＝用户新建一张 PO → 点收货 → 观察 GRN 是否全自动跑通。
- **当前焦点**：PO+GR 双段已对 PO-000061 全链走通（采购 PO26000815、收货 GN26007150 均 verified）。自动放行实现：migration 20261130_gr_auto_release.sql——release 逻辑抽成 tj_gr_receipt_release_core(event,actor)，原 tj_gr_receipt_release 保留 approver 人工入口；新增 tj_gr_auto_release(event,reason) + 两个触发器（事件 status→approved 时、映射 verified_at 落库时），actor 取事件的 approved_by/submitted_by，异常一律吞掉不阻塞主流程并写 tj_gr_audit(auto_release)。已测：verified 事件调用返回 STATE verified 不重复放行；缺映射的 waiting_mapping 事件返回 MAPPING_MISSING 不建任务。
- **下一步**：①用户新开一张 PO（网站建单→推送）→ IRS 自动录采购单 ②用户在网站点「收货」→ 现在会自动放行并跑 GRN（不再点放行）③核对 GRN 单号 + 网站收货状态 ④通过后再连跑第二张验证连续性与幂等 ⑤留观察项：GRN entry 回执 reason=QTY_ROW0_TYPED_FROM_REQUEST_AFTER_NOT_RECONCILED…（非阻塞）。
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
