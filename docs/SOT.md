# TJ-AI-Ops 状态面板

> 最后归档: 2026-12-04 05:42 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：网站中英双语已上线生产（main 3f2a525，CF 部署 27923638 success，线上入口包含 tj_lang/英文词库且仍内联 tj_preview）。下一步=今晚 19:55 后验收开场重置 + 20:00 MYT 派单器开跑；i18n 待用户/店员目视反馈。
- **当前焦点**：用户 12-03 定调「白天网站累积、每晚 20:00–03:00 无人自动跑」+ 网站加英文版。worker 侧开场重置/03:00 收尾已部署（manifest v21）；网站侧批量放行已通过 VPS crontab 运行窗实现（两条派单器只在 UTC 12–18 时＝马来 20:00–02:59 每分钟跑，备份 scratch/crontab.bak.20261204T0543）。i18n 待术语定稿后实施。
- **下一步**：① 今晚 19:55 后读 [irs-window-reset] 日志 + irs-session.json 验收重置序列，确认 12:00Z 起派单器日志恢复 ② 收集店员对英文界面反馈（未做真实账号登录后的浏览器验收）③ 工作分支 feature/stage28-gr-dispatch 不含 main 的 e60ba72/3f2a525，以后从工作分支推 main 前必须先合并 origin/main ④ 多行 GRN 逐行改数量仍无真机证据 ⑤ Hermes 换会话自动续设计待用户定。
- [机器铁证] 12-03 09:38 mapping_set PO26000821→10:32 task verified；SQL post_readback distinct_doc_nos=["GN26007207"]、row_count=3；主仓 scripts/windows/gr-worker/worker.mjs node --check FAIL（L132/133 字面 ***），worktree fix/pad-request-timeout-by-lines 的 e4f65f7 修复后 OK；npm run test 在 worktree 482/478 pass/4 fail（基线 472/464/8）。
- [待核实] PO 录单超时按行数（base 180s+每行 90s、封顶 30min，commit c120db5）未经真机验证；GR req 新增 expires_at 字段 PAD 侧是否严格白名单未验；多行 GRN 逐行改数量仍无真机证据（066 全收、人工录）。
- [待核实] 清 19 张测试收货单仅备份完成，删除未执行，库内仍是 35 张。
- [待核实] 派单器运行窗：本机 cron 3.0pl1 不认 CRON_TZ（man 5 crontab 原文），已改用 UTC 小时 12-18；20:00 MYT 是否准时开跑待今晚核对。
- **已排除/勿重试**：登录框账号/密码框 set-value/type 无效，须物理点击+ctrl+a+逐字 press；勿单独重录 064/065；勿用标题栏/UIA 读账户；部署 worker.mjs 必须以在位版为底打补丁；worker .env 已是 sb_publishable；派单器 crontab 勿写 CRON_TZ（本机 cron 不支持，会按 UTC 解读偏 8 小时）；勿重跑 PO-000061；勿重投 PO-000060；勿删 VITE_SUPABASE_SCHEMA=tj_preview；勿清空 tj_preview；勿碰 V2 Designer。
- **对外简报**：网站英文版已上线，右上角点 EN 切英文、点中文切回，默认还是中文。白天攒单、晚上 8 点放行也已生效。今晚第一次晚间自动跑，明早看结果。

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
- [PROGRESS] 2026-12-04 05:47Z 派单器 crontab 加运行窗（UTC 12-18），窗外 05:44/05:45 日志未增长；纠正原方案 CRON_TZ（本机 cron 不支持）。Gemini 术语回复已落盘 149 键，待审。
- [PROGRESS] 2026-12-04 06:10Z i18n：Gemini 149 词采纳136/改13 定稿；子代理翻余下252条，我抽审116条修4处；401条入 docs/i18n/en.json，校验6项PASS。[待核实] 店员实际可读性未经真人验证
- [PROGRESS] 2026-12-04 06:20Z 用户授权「装完直接上线不用预览」：在 worktree /home/hermes/worktrees/TJ-AI-Ops-i18n（分支 feature/i18n-en，基于 origin/main e60ba72）由子代理 deleg_3d2f1c4e 实装中英切换，默认中文；验收后 push main 触发 CF 部署。
- [PROGRESS] 2026-12-04 09:45Z [机器铁证] 3f2a525 推 main（e60ba72 快进），CF production 27923638 deploy success；测试前后 429/8 一致；Excel 导出 tjPoExcel.ts 未改。worktree /home/hermes/worktrees/TJ-AI-Ops-i18n 保留。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:1bf29f15557ab61ed375 -->
## CLI 自动交接状态

- 时间：2026-12-04T05:42:54+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/1bf29f15557ab61ed375.json`
- 原会话：`20261203_103509_57e75a`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
