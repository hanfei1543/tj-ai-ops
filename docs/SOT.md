# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 20:37 UTC（本会话：PO-000058 走通 entry+readback 拿 IRS 单号 PO26000814；readback 修复 body7 验证成功；新卡点=Supabase token 401 杀 mapping_ack；缺口1 修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：fix4 已粘进 PO_COMMIT 并保存落盘（178 动作，sha256 e9338e83），Main 已重跑；下一步需要一张**新测试单**（PO-000060 账本已终态 needs_review，重投会被 duplicate_skipped 跳过）。
- **当前焦点**：commit 门禁读取已加固：Reference/Supplier 读回改为「双击同元素 + WAIT 2 + Ctrl+A/C + WAIT 1 读剪贴板」，失配再试一次（REFERENCE/SUPPLIER_READBACK_EXACT_ON_RETRY），对齐 entry 流程已验证的双击模式；F4 关单保留不动。PO-000060 核实未入库（SQL row_count=0）、无重复风险；PAD result 明确 reason=REFERENCE_READBACK_MISMATCH_NO_SAVE、save_invoked=false。
- **下一步**：①用户新设一张测试 PO（或授权我经网站 API 建单）丢 Pending ②跑通 entry→commit(新门禁)→F4 关单→读回→mapping/ACK ③PO 段稳定后转 GR。
- [待核实] 失败机制初判：commit 门禁单次点击无等待，点击未落焦导致 Ctrl+A/C 取到空/旧剪贴板 → Reference 读回不匹配；entry 用双击+WAIT 3 从未失败，故按该模式加固（未在真机复现验证）。
- **已排除/勿重试**：勿重投 PO-000060（worker ledger seq3513 已 terminal，会 duplicate_skipped）；勿重跑 PO-000058 entry（已入库 PO26000814）；勿碰 V2 Designer；F4=IRS 退出关单（保留）。
- **对外简报**：保存前核对单号那一步已经改稳（多点一次、多等两秒、不对再试一次），界面刷新结果已存好、自动流程也重新跑起来了；上一张单确认没存进系统，接下来需要你再设一张测试单跑一遍。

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
- [待核实] 门禁加固是否解决 REFERENCE_READBACK_MISMATCH 未在真机验证：需新测试单跑一遍。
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
