# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 20:37 UTC（本会话：PO-000058 走通 entry+readback 拿 IRS 单号 PO26000814；readback 修复 body7 验证成功；新卡点=Supabase token 401 杀 mapping_ack；缺口1 修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：PO-000060 commit 根因已定位到门禁 Reference 读回（REFERENCE_READBACK_MISMATCH_NO_SAVE，F8 未按），F4 关单无关可保留；等用户批准做一次 commit 重试复现以验证 selector 漂移假设。
- **当前焦点**：PO-000060 测试单 commit 失败已查清：PAD result（po\processed\result-7f34580e….json）= commit_failclosed / save_invoked=false / reason=REFERENCE_READBACK_MISMATCH_NO_SAVE；SQL post_readback_po(PO-000060,4000/N06) row_count=0 → 未入库；IRS 屏上仍是未保存草稿（txtReference=PO-000060、Account=4000/N06、1 行 1040010000097 数量1 价9.8）。fix2→fix3 diff 仅 2 行（F4+WAIT，在保存成功后 THEN 分支内），门禁段字节相同。
- **下一步**：①（需用户批准）只重试一次 po_commit 复现——单据未保存、单次保存无重复风险，通过即属预期入库 ②若再报同一 reason，改门禁 Reference/供应商读取方式（appmask 位置序号 Edit …ad1 8 随控件数量漂移；改用稳定定位或读前先 Esc/聚焦）③PO 段稳定后转 GR。
- [待核实] 失败机制初判：appmask 位置序号命中的输入框随窗口控件数量漂移（或点击未落焦），Ctrl+A/C 取到空/旧剪贴板 → Reference 读回不匹配；PO-000058 19:36 commit_submitted 说明同一 selector 曾经可用，属状态相关而非代码改动。
- **已排除/勿重试**：勿重跑 PO-000058 entry（已入库 PO26000814）；勿重跑建单脚本；勿碰 V2 Designer；勿把软件模拟 Alt+F4 当修复；F4=IRS 退出关单（保留，本次未执行过）。
- **对外简报**：查清了——上一张单根本没有保存（系统里查不到），所以没有重复入账风险；失败卡在「保存前先核对单号」，不是新加的关单步骤，单据还开在屏幕上等你决定下一步。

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
- [待核实] 门禁 selector 漂移假设未证实：需一次 commit 重试复现（待用户批准）。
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
