# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 20:37 UTC（本会话：PO-000058 走通 entry+readback 拿 IRS 单号 PO26000814；readback 修复 body7 验证成功；新卡点=Supabase token 401 杀 mapping_ack；缺口1 修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：⚠️ PAD Main 目前是 **Stopped**（为粘 GRN fix5 停下，未重跑）；先把 Main 重新 Run，再继续粘 fix5。worker 单实例在跑（pid 17548，loop 锁已验证）。
- **当前焦点**：PO 线已通（PO-000061→PO26000815 已入库+网站已 ACK，receipt 3b37730f）；双实例隐患已修并在真机验证（第二个 --loop 被 WORKER_LOCKED 拒绝，pid=17548 持锁）；GRN_COMMIT 加固版 fix5 已生成（204 动作，sha c0a23a8c，文件已在 Outbox\grn_commit_fix5.txt）但**尚未粘进 V3**：Designer 里动作列表点不动（option/listbox click 全 False、Ctrl+A 无法聚焦），卡在粘贴环节。
- **下一步**：①重跑 Main 让 worker 能投递 ②解决 Designer 动作列表聚焦（可试：先点窗口内非列表处→Tab 轮转、或用 dz.py 的 click_list + ctrl+a 组合、或 PAD 关闭重开 Designer）后粘 grn_commit_fix5 并 Ctrl+S、确认 204 ③用户到网站对 PO-000061 做「收货/收货放行」产生 GR 任务，dispatcher 每分钟投 GR_Queue\Pending，worker 跑 GRN 段 ④观察 GRN entry/commit。
- [待核实] fix5 只加固了 GRN commit 的 PO 号读回（双击+WAIT 2+空白重试一次），未真机验证；GRN 段其它卡点未知。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start（现由 loop 锁兜底，但仍只用一个入口）；勿直接改表代替 RPC。
- **对外简报**：新单已真进系统并被网站确认；自动程序双开隐患已修好并当场验证；现在卡在界面操作上——设计器的动作列表点不进去，没法把 GR 的补丁粘上去，正在换法子。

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

- [机器铁证] PO-000060 未入库：SQL post_readback_po(PO-000060,4000/N06,1) row_count=0,document_found=false；PAD result-7f34580e….json(UTF-16)=commit_failclosed/save_invoked:false/reason:REFERENCE_READBACK_MISMATCH_NO_SAVE；worker ledger seq3513 needs_review/save_ambiguous；worker_ctl status running=false。
- [机器铁证] fix2→fix3 仅多 2 行（{F4}+WAIT，位于 THEN 保存成功分支内），门禁段与 fix2 字节相同；IRS 当前 MDI 草稿：txtReference=PO-000060, txtCode=4000/N06, 行 1040010000097 qty1 price9.8, Date=27/Nov/2026。
- [机器铁证] fix4 已落盘 V3 PO_COMMIT：本地 scratch/v3_po_commit_fix4.txt sha256 e9338e83…（9763B），Outbox 同名文件 sha 一致，bridge CLIP_SET 记录 sha 一致；粘贴后状态栏 178 Actions，Ctrl+S 保存（Stop 后切页确认 178），Main 已重跑 Running。改动=Reference/Supplier 读回各改为双击+WAIT 2+CtrlA/C，失配再试一次；F4 关单段未动。
- [机器铁证] PO-000060 push_intent 仍 state=delivered（tj_preview.tj_po_push_intents id 6956e7d5），但 worker ledger seq3513 已 terminal needs_review → 重投会被 duplicate_skipped。
- [机器铁证] PO-000061 已入库：SQL post_readback_po(PO-000061,4000/A04,1) row_count=1 doc=PO26000815（item 1010001000006 qty1 price13.8）；tj_po_headers.irs_po_no=PO26000815；tj_gr_po_mappings 有行（verified_at 2026-11-29T21:21:15Z）；tj_po_ack_receipts receipt 3b37730f state=accepted actor=20c19705（ACK worker）。
- [机器铁证] 双实例事故：ledger seq3517 po_entered / 3518 save_attempted / 3519 needs_review save_intent_interrupted(ledger_status=save_attempted)；halt 文件 reason=save_intent_interrupted。根因=手动 worker_ctl start 与 watchdog 2 分钟定时 restart 同时拉起两个 --loop 实例，轮锁只按轮持有 → 互相当成「崩溃恢复」。
- [机器铁证] 单实例修复已部署：worker.mjs 加 --loop 进程级 worker.loop.lock（O_EXCL + PID 存活判定，退出释放）；部署版 sha256 026802fb…（15909B，备份 worker.mjs.bak-20261129T212337），manifest.json 同步；本地等价代码测过 stale 接管/占用拒绝/退出释放。
- [机器铁证] 单实例锁真机验证：直接起第二个 node worker.mjs --loop → stderr {"ok":false,"error":"WORKER_LOCKED: ... pid=17548 持有 ...worker.loop.lock"}，exit_code=1；worker_ctl status running=true pids=[17548]；worker.loop.lock 内容 {"pid":17548,...}。
- [机器铁证] halt 已清（save_intent_interrupted 版 unhalt 脚本，归档到 Outbox\halt-archive-*）；GRN fix5 文件已落 Outbox\grn_commit_fix5.txt sha c0a23a8c（204 动作，结构平衡），未粘 V3。
- [待核实] Designer 动作列表当前点不动（option/listbox click 全 False、ctrl+a 不产生 Selected actions），Main 已停；fix5 粘贴被卡在此处。
- [PROGRESS] 技能库已按本会话更新：reliable-task-worker 加 #29 常驻进程级单实例锁/#30 start=pid 非存活证据+halt 清理通道/#31 终态但已入账用系统 RPC 补收尾（各 RPC 角色不同）；pad-designer-body-repaste 加 body 必须无 BOM；windows-tunnel-bridge 加「改行为优先选不被 SHA 钉死的层」。
- (空)
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:e3c0ad51842ecc883143 -->
## CLI 自动交接状态

- 时间：2026-11-29T20:37:08+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e3c0ad51842ecc883143.json`
- 原会话：`20261129_195516_b8aae4`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
