# TJ-AI-Ops 状态面板

> 最后归档: 2026-12-03 06:43 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：清测试收货单只做到「备份已落盘、删除未执行」——备份 /home/hermes/.hermes/cache/scratch/tj-receipts-backup-2026-12-03.json（19 条，含 lines/sources/tasks/outbox）；下一步按 irs_grn_no is null 事务试跑 delete（级联 lines/line_sources/tasks/callbacks，outbox 需单独清），确认计数后再提交；PO 侧测试单未议（删 tj_po_headers 是 restrict，要先清 mappings/push_intents/line_sources）。
- **当前焦点**：066 真实合并单全链已收尾 GREEN：IRS PO26000821（3 行 420.60，Reference PO-000066）+ GRN GN26007207（3 行 200/1/1，发票 IV-26008193）均 SQL 回读确认唯一；网站 GR-20261203-d0edf1e7 = verified、irs_grn_no 已写入、任务 verified（走 save_attempted→saved→verified 三步回调，verify_evidence 预检 ok=true）。重复收货单 inv102233/inv009978 已 cancelled。worker 已重启（pid 8032）。超时改动只在 worktree，未部署。
- **下一步**：① 清 19 张测试收货单（试跑→执行→回读）② 修 PAD GRN 选单（PO_FIELD_MISMATCH 真因与修法见 handoffs/grn-f6-po-select-recipe.md 第三节，坐标 View PO 改 211,946）③ 超时改动部署到 Windows（必须以在位版 worker.mjs 为底打补丁；仓库版含字面 *** 占位、node --check 不通过）④ 网页文案「已冻结·不可推送」待改（需部署授权）⑤（排队）payroll。
- [机器铁证] 12-03 09:38 mapping_set PO26000821→10:32 task verified；SQL post_readback distinct_doc_nos=["GN26007207"]、row_count=3；主仓 scripts/windows/gr-worker/worker.mjs node --check FAIL（L132/133 字面 ***），worktree fix/pad-request-timeout-by-lines 的 e4f65f7 修复后 OK；npm run test 在 worktree 482/478 pass/4 fail（基线 472/464/8）。
- [待核实] PO 录单超时按行数（base 180s+每行 90s、封顶 30min，commit c120db5）未经真机验证；GR req 新增 expires_at 字段 PAD 侧是否严格白名单未验；多行 GRN 逐行改数量仍无真机证据（066 全收、人工录）。
- **已排除/勿重试**：登录框账号/密码框 set-value/type 无效，须物理点击+ctrl+a+逐字 press；勿单独重录 064/065；勿用标题栏/UIA 读账户；部署 worker.mjs 必须以在位版为底打补丁；worker .env 已是 sb_publishable；派单器 crontab 已恢复；勿重跑 PO-000061；勿重投 PO-000060；勿删 VITE_SUPABASE_SCHEMA=tj_preview；勿清空 tj_preview；勿碰 V2 Designer。
- **对外简报**：那张三单合并的采购单今天已经全部做完——IRS 里采购单和收货单各一张，数量金额都核对过，网站上也显示完成了。收货单那一步是我人工在 IRS 代做的，机器人自己做会卡在选单那步，这个毛病下一步修。录入时间太短的问题已经改好代码，还没装到店里电脑。网站上那 19 张测试单已备份好，等我清。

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
- [PROGRESS] 12-03 066 全链收尾：IRS PO26000821 人工 F8 保存（PAD 超时 174s 判 needs_review 但 PAD 其实成功，差 58s）→ mapping_set 登记 → 自动出 1 个 3 行 GR 任务 → 子代理人工做出 GRN GN26007207 → 三步回调收尾 verified。[机器铁证]
- [PROGRESS] 12-03 派子代理两件：① IRS 人工 GRN（deleg_56fe0136 task-0，报告含坐标/输入通道踩坑）② 超时按行数改造（task-1，worktree TJ-wt-timeout，commit e4f65f7+c120db5，未部署）。[机器铁证]
- [MEM-CANDIDATE] 仓库版 worker.mjs 第 132/133 行是字面 *** 占位 → 整文件 node --check 不通过，这是「必须以在位版为底打补丁」铁律的机械解释；4 个历史失败测试（--help/--once/桌面锁/常驻）就是被它拖累。
- [MEM-CANDIDATE] agent-desktop 对 IRS 的输入通道：type --ref/set-value 报 AMBIGUOUS_TARGET（DevExpress 一框两同名子节点），可行解 find --native-id 取唯一 ref + type --headed；日期框不能连敲 03122026（会变 31/Dec/2026），要分两段 Tab 提交；桥不允许 clipboard-set；press 无 '-' 键名；同名按钮（两个 Close）语义 click 必报 AMBIGUOUS，关窗改 press escape --window-id。
- [PROGRESS] IRS 看护自动重开+登录 BOTP+全屏真机通过 [待核实]
- [PROGRESS] 合并单只录一张：DB 迁移+064/065 superseded+冻结守卫放行回写+派单器改造，已上线 preview [待核实]
- [MEM-CANDIDATE] 冻结合并单 header 会挡 po_ack 回写（整行 guard），改 guard 白名单 IRS 回写字段
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:26a092e1f8b355a969fc -->
## CLI 自动交接状态

- 时间：2026-12-03T06:43:04+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/26a092e1f8b355a969fc.json`
- 原会话：`20261203_055626_7416f2`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
