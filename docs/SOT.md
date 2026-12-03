# TJ-AI-Ops 状态面板

> 最后归档: 2026-12-03 05:56 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：等子代理交「合并单在 IRS 只录一张 PO+一张 GRN」改造方案（草案目录 cache/scratch/combined-plan/），审后实施。
- **当前焦点**：用户 12-03 定：合并单在 IRS 只做一张 PO、一张 GRN，不拆来源单。PO-000064/065 已录入失败（IRS 窗口被缩小找不到 Vendor→Purchase Order 按钮，ROWS_ENTERED=0、未保存，已最大化），停在 NeedsReview，不再单独重录；改为推 PO-000066。
- **下一步**：① 审方案→改 release/映射/GR 任务分组（Supabase）+ tj-po-dispatch 放行 combined + web 推送口径 → 部署 → 推 066 跑 PO+GRN ② 用户双击 IRS 机 C:\TJ_STAGE29\worker\INSTALL.bat（开机自启+隐藏+断线重连，文件已推）③ worker 部署 9ada0aa 重试许可（随合并单改造一起）④（排队）payroll。
- [待核实] 合并单改造方案未定稿；IRS 窗口被缩小原因不明（可能 12-03 用户远程操作时还原）。
- **已排除/勿重试**：勿单独重录 PO-000064/065（用户定合并单只录一张）；勿用主窗口标题栏/UIA 读账户；部署 worker.mjs 勿用仓库脱敏版；worker .env 已换 sb_publishable（勿回退 eyJ）；派单器 crontab 已恢复（每分钟+flock）；勿重跑 PO-000061；勿重投 PO-000060；勿把 needs_review 当失败重投；勿删生产 env VITE_SUPABASE_SCHEMA=tj_preview；勿清空 tj_preview；勿碰 V2 Designer。
- **对外简报**：机器人只认 BOTP 已上线；送单程序和机器人登录钥匙都修好了。店里定合并单在 IRS 只做一张，正在改程序，改好后推 066。IRS 电脑开机自动连线的文件已放好，等你双击安装一次。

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
- [PROGRESS] 12-03 派单器 crontab 恢复；worker .env 旧 eyJ→sb_publishable（manifest v15）；064/065 录入失败（IRS 窗口缩小），已最大化；重试许可 9ada0aa、隧道自启 8186e53 已 commit 未部署/待用户双击；用户定合并单 IRS 只录一张。
- [PROGRESS] 12-03 BOTP 账户门控改用状态栏字形匹配并部署 v14（bdc6112），GR+PO 双线门控；bridge-v3.12（标题法）未部署已撤。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:00a7677697b790cf6cd4 -->
## CLI 自动交接状态

- 时间：2026-12-03T05:56:26+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/00a7677697b790cf6cd4.json`
- 原会话：`20261203_044926_7d593c`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
