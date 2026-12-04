# TJ-AI-Ops 状态面板

> 最后归档: 2026-12-04 05:39 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：三件并行中——① 网站侧「白天累积、20:00 批量放行」已定方案但未实施：VPS crontab 两个每分钟派单器（tj-po-dispatch.mjs / tj-gr-dispatch.mjs --once）改为只在运行窗内跑，写法 `CRON_TZ=Asia/Kuala_Lumpur` + `* 20-23 * * *` 与 `* 0-2 * * *`（cron 是 Vixie 3.0pl1，支持 CRON_TZ；VPS 时区 UTC，马来=UTC+8）② 开场重置真机验收要等今晚 19:55 自动跑（白天不可验，见排除项）③ Gemini 英文术语裁定子代理在跑（deleg_0e966a09）。
- **当前焦点**：用户 12-03 定调新运行模式「白天网站累积、每晚 20:00–03:00 无人自动跑」，并要求网站加英文版（术语与 IRS 一致、通俗易懂）。worker 侧已实现窗口开场重置（19:55 直接关 IRS→重开→自动登录 BOTP→最大化→写 self-login 会话）+ 03:00 收尾关 IRS + keeper 恢复（截图识字已删），manifest v21/23 files、worker pid 13004、测试 529/523/6。网站侧批量放行与 i18n 实施尚未动工。
- **下一步**：① 改 VPS crontab 加运行窗（方案见接续锚点）② 今晚 19:55 后读 [irs-window-reset] 日志 + irs-session.json + list-windows 验收重置序列，注意残余风险「close-app --force 杀掉带未保存草稿的 IRS 后若弹恢复单据模态框→登录框不出现→login_failed 每 120s 重试」③ 审 Gemini 术语裁定（落盘 docs/reviews/i18n-terms-reply.md + scratch/tj-i18n/gemini_terms.json，149 键）→ 定稿术语表 → 派子代理按表翻 401 条 → 脚本校验术语一致性 + 我抽审 169 条关键词 → 实施 i18n（web/ 无任何现成 i18n 框架，全部中文硬编码在 JSX）④ 多行 GRN 逐行改数量仍无真机证据。
- [机器铁证] 12-03 09:38 mapping_set PO26000821→10:32 task verified；SQL post_readback distinct_doc_nos=["GN26007207"]、row_count=3；主仓 scripts/windows/gr-worker/worker.mjs node --check FAIL（L132/133 字面 ***），worktree fix/pad-request-timeout-by-lines 的 e4f65f7 修复后 OK；npm run test 在 worktree 482/478 pass/4 fail（基线 472/464/8）。
- [待核实] PO 录单超时按行数（base 180s+每行 90s、封顶 30min，commit c120db5）未经真机验证；GR req 新增 expires_at 字段 PAD 侧是否严格白名单未验；多行 GRN 逐行改数量仍无真机证据（066 全收、人工录）。
- [待核实] 清 19 张测试收货单仅备份完成，删除未执行，库内仍是 35 张。
- **已排除/勿重试**：登录框账号/密码框 set-value/type 无效，须物理点击+ctrl+a+逐字 press；勿单独重录 064/065；勿用标题栏/UIA 读账户；部署 worker.mjs 必须以在位版为底打补丁；worker .env 已是 sb_publishable；派单器 crontab 已恢复；勿重跑 PO-000061；勿重投 PO-000060；勿删 VITE_SUPABASE_SCHEMA=tj_preview；勿清空 tj_preview；勿碰 V2 Designer。
- **对外简报**：晚上自动跑那套已经装好（19:55 自己关掉 IRS 重开登录、凌晨 3 点收尾），今晚会第一次自己跑，我明早看日志验收。网站英文版正在问 Gemini 定词，回来我逐条审再换上去。还差一步：网站白天先攒单、晚上 8 点统一放行。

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
- (空)
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:8f0854814d1978b28693 -->
## CLI 自动交接状态

- 时间：2026-12-03T10:35:09+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8f0854814d1978b28693.json`
- 原会话：`20261203_084754_d65199`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
