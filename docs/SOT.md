# TJ-AI-Ops 状态面板

> 最后归档: 2026-12-02 11:58 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：worker BOTP 检测——读账户手段失败需换（主窗标题=公司名，不含账户）；桥已恢复（9000 通）。
- **当前焦点**：worker claim 前 BOTP 账户检测代码已实现未部署（worker-core requireBotpAccount + pad.isBotpLoggedIn + bridge-v3.12 irs_user，gr-worker 测试 59 全绿）；但读账户手段实测失败——IRS 主窗标题=「THIONG JOO HARDWARE & MACHINERY S/B」（公司名，非 frmMain，不含账户）。
- **下一步**：① 换读 IRS 当前登录账户手段（候选：Log Off 确认框 Ctrl+O 触发读、状态栏字段、SQL 用户表；标题栏已排除）② start.bat 自启动+隐藏（用户 12-03 要求，未做）③ PO-000064/065 收货卡因=po_push pending（采购单未推 IRS）→ 推 IRS 录单→回填映射→放行→worker 跑 ④（排队）payroll：Ainul 迟到口径 + Sep2026.xls。
- [待核实] IRS 当前登录账户的可靠读取手段；PO-000064/065 为何 po_push 停在 pending（2026-12-03T04:44 建，未 dispatched）。
- **已排除/勿重试**：勿用主窗口标题栏判账户（实测=公司名 THIONG JOO，不含 BOTP）；勿重跑 PO-000061（已入库 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在）；勿重投 PO-000060；勿手动 start worker 后 watchdog 也 start；勿把 needs_review 任务当失败重投（先查 IRS 真实单据）；勿删生产 env `VITE_SUPABASE_SCHEMA=tj_preview`；勿把 tj_preview 当可清空临时库；勿碰 V2 Designer；勿把 VITE_SUPABASE_ANON_KEY 改回 legacy eyJ 密钥。
- **对外简报**：worker 已补「只认 BOTP 才跑」检查（代码测试全绿），但发现 IRS 窗口标题是公司名、读不到账户，要换个读法；桥已恢复。另外 PO-000064/065 收货卡在采购单还没推到 IRS。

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
- [PROGRESS] worker BOTP 账户检测已实现未部署：worker-core claim 前加 requireBotpAccount（默认 true）+ isBotpLoggedIn 检测（非 BOTP→waiting_account 不 claim），pad-adapter 加 isBotpLoggedIn（经 bridge irs_user 读主窗标题），bridge-v3.12.js 加 irs_user 命令（PowerShell Get-Process MainWindowTitle），worker.mjs/config.example.env 加 TJ_GR_REQUIRE_BOTP_ACCOUNT。gr-worker 测试 59 全绿（新增 4 条检测测试）；npm test 435 pass/6 fail（6 fail 皆预先存在：worker-entry 脱敏 apikey:*** + gr-ui 文案）。
- [PROGRESS] 读账户手段实测失败：bridge list-windows 读到 IRS 主窗（w-16911140, irsPOS.exe）标题=「THIONG JOO HARDWARE & MACHINERY S/B」（公司名），不含账户/BOTP；irs-pos-ui.md 记的「TitleBar: frmMain」实为 automation_id。故「读标题栏判含 BOTP」不成立，isBotpLoggedIn 会恒 false→worker 永不 claim（fail-closed）。须换手段。
- [PROGRESS] 桥已恢复：用户双击 C:\irs\start.bat 后 9000 端口通，bridge version 返回 agent-desktop 1.2.0 windows。start.bat 前台 ssh 隧道留 cmd 黑窗（w-5048734）。
- [PROGRESS] PO-000064/065 收货卡因定位：收货事件 GR-20261203-d0edf1e7（4000/S12 盛顺兴）waiting_mapping；outbox 显示 PO-000064(7869bc03)/065(722f6f87) 的 po_push 状态=pending（2026-12-03T04:44:30 建，未 dispatched），po_mappings 无此两单。即采购单还没推到 IRS 录单→无 IRS 单号→映射缺失→收货无法放行跑 worker。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:5686556cd1cefadeb42e -->
## CLI 自动交接状态

- 时间：2026-11-30T08:18:20+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5686556cd1cefadeb42e.json`
- 原会话：`20261130_070236_aa9361`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
