# TJ-AI-Ops 状态面板

> 最后归档: 2026-12-03 10:38 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：PO-000067（真实单，4000/C05）卡在 waiting_account，真因=账号门控靠桥 screenshot，而 screenshot 对最大化 IRS 4 次 3 次 TIMEOUT、成功那次 24s > 检测超时 20s，fail-closed。已核实账号确实是 BOTP、字形匹配逻辑对真图返回 true。用户定调「不能靠截图，要离线跑」。待他在三个方案里拍板（查库=基本死路、worker 自管登录+Login 窗反证、事后回读 POH_User 硬校验）。
- **当前焦点**：用户 12-03 定焦只做 auto PO + auto GR（payroll、清库均降级）。本轮三件均 GREEN：① PAD STAGE30_GRN_ENTRY 第 353 行 View PO 坐标 107→211（真因：该点击在 ELSE 分支，历史单因 PO 面板已展开而跳过，坐标错一直被掩盖；066 走的是 IRS 看护自动重开后的全新表单才首次暴露）② worker 超时 base 180s+每行 90s/封顶 30min 已以在位版为底打补丁部署（manifest v18）③ worker 已恢复 running。
- **下一步**：① 等下一张真实进货单做全自动端到端验证（首单盯一次日志：GR 请求新增 expires_at 字段 PAD 侧是否接受、多行 GRN 逐行改数量无真机证据）② 网页「已冻结·不可推送」文案待改（需部署授权）③（降级待办）清 19 张测试收货单、NeedsReview 里 task-2633fa1a 残留副本、payroll。
- [机器铁证] 12-03 09:38 mapping_set PO26000821→10:32 task verified；SQL post_readback distinct_doc_nos=["GN26007207"]、row_count=3；主仓 scripts/windows/gr-worker/worker.mjs node --check FAIL（L132/133 字面 ***），worktree fix/pad-request-timeout-by-lines 的 e4f65f7 修复后 OK；npm run test 在 worktree 482/478 pass/4 fail（基线 472/464/8）。
- [待核实] PO 录单超时按行数（base 180s+每行 90s、封顶 30min，commit c120db5）未经真机验证；GR req 新增 expires_at 字段 PAD 侧是否严格白名单未验；多行 GRN 逐行改数量仍无真机证据（066 全收、人工录）。
- [待核实] 清 19 张测试收货单仅备份完成，删除未执行，库内仍是 35 张。
- **已排除/勿重试**：登录框账号/密码框 set-value/type 无效，须物理点击+ctrl+a+逐字 press；勿单独重录 064/065；勿用标题栏/UIA 读账户；部署 worker.mjs 必须以在位版为底打补丁；worker .env 已是 sb_publishable；派单器 crontab 已恢复；勿重跑 PO-000061；勿重投 PO-000060；勿删 VITE_SUPABASE_SCHEMA=tj_preview；勿清空 tj_preview；勿碰 V2 Designer。
- **对外简报**：机器人做收货单时选错采购单的毛病已修好并装进店里电脑；录入时间太短也改好装上了（3 行的单从 2 分钟放宽到 7.5 分钟）；机器人现在正常待命。接下来等下一张真实进货单，看它能不能从头到尾自己做完。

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
- [机器铁证] 12-03 账号门控诊断：isBotpLoggedInViaBridge 默认 timeoutMs=20000；实测 screenshot 对 w-15404944（1936x1056）4 次里 3 次 TIMEOUT、成功 1 次约 24s；对成功截图跑 hasBotpGlyph=true；vision 读状态栏 User=BOTP、Business Date=03/Dec/2026。UIA 路已实证关闭：snapshot 里 Status Bar 只有 button 'User'（value 空）+ 重名 statictext（get 报 AMBIGUOUS），find --text BOTP / --role textfield 均 0。
- [机器铁证] 12-03 查库路调研（子代理只读）：桥 sql 是纯白名单（3 个 ps1 + sha256 钉死 + SqlParameter + ApplicationIntent=ReadOnly），无任意 SQL 入口；iReliance 286 张表全清单无 Login/Session/ActiveUser 类表；身份只在保存时写入单据字段（POH_User 实测=BOTP）。唯一未排除：Users 表是否有 LastLogin 列（需新增只读 schema 白名单模式才能定案），且即便有也只是「最近登录过」启发式，不等于「此刻是谁」。
- [待核实] 备选方案改动面（子代理评估）：irs-keeper.mjs 写 logs/irs-session.json + worker.mjs 换 accountCheck + autologin=true，worker-core/po-worker-core 两处门控不用改；已知空洞=同进程内 Log Off 换人（pid 与 process_instance 都不变）。
- [机器铁证] 12-03 11:22-11:32 超时改造部署到店机：在位 pad-adapter/po-pad-adapter 与主仓基线 sha256 一致后整文件覆盖，worker.mjs 以在位版为底打 5 处补丁（每锚点 count=1，17314→17815B，请求头两行改前后一致）、manifest v17→v18/20→21 files、verify manifest_ok=true；.env 注掉 TJ_GR_PAD_REQUEST_TIMEOUT_MS。实测 1/3/10/18 行 = 270000/450000/1080000/1800000ms。
- [机器铁证] 12-03 11:29 unhalt（顶层 {args:[unhalt]}，worker_ctl 无此子命令）归档 halt-archive-2026-12-03T11-29-29-573Z.json（reason=draft_failed@09:47）；start pid 22752，+70s/+2.5min 仍 running:true、worker.err.log 0B、out.log 两条 [pad-timeout] 策略日志；gr-ledger 167→168 行仅增 claim_rejected(GR_STATE)，服务端 task 2633fa1a 仍 verified/updated_at 未变 = 零业务写入。Pending 残留文件由 worker 按设计路由到 NeedsReview。
- [待核实] View PO 坐标 107 的来源（疑早期非最大化窗口录制）及历史成功单确实走了「>> 已存在→跳过点击」分支，待下一张真实单或 PAD 诊断文件顺风车核对。
- [机器铁证] 12-03 11:18 PAD STAGE30_GRN_ENTRY 已粘 fix3 并落盘：剪切前 593→空 0→粘后 593，clip_set sha256 12219445...50c8ed/35369B，重开核对 593 Actions+Errors 0，第 353 行读回 'Send a Left click event at 211, 946 (Screen)'，Main 已 Run（heartbeat 11:18:25→11:18:53）。
- [机器铁证] 12-03 子代理逐行读回现网 PAD STAGE30_GRN_ENTRY（593 动作/Errors 0/无断点）：与本地 v3_grn_entry_fix2.txt 零差异，SOT 原记「现网=fix1」为误。fix2 已含时序修复，唯一缺口是 353 行 View PO 坐标 X 107→211（fix3，sha 12219445b6ae5a5f）。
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
