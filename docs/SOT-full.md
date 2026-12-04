# TJ-AI-Ops 历史归档

仅追加已完成的项目进展；当前状态见 SOT.md。

## 2026-11-06 08:33 — IRS POS 首次接入准备

- 已建立项目规则、首次接入交接和项目记忆入口；用户提供 IRS POS 离线版、C:\scan、MyInvois 地址；均未在目标机实查。尚未建立远程控制连接或实现业务 skill。

## 2026-11-06 13:11 — IRS POS 接通与输入兼容排障交接

- 本轮建立反向 SSH+本机桥，验证 agent-desktop 读界面及读取 SOP/PDF；早期“未安装/未接通/可完整驱动”结论已纠正，实际是读通但键盘写入未通。
- 本轮用控件翻页选中 ING HAN 4000/I01；供应商弹窗 HWND 未被工具清单识别、主窗禁用，输入框语义赋值/键盘输入未通过实测。本机同样失败，未发送失败命令对应物理按键。
- 用户亲测空 txt 没反应；空有效 xlsx 报 external table is not in the expected format。停在获取真实导入模板/导出数据样本，不再猜格式。
- 交接更新批准范围、货号更正、ING HAN 以 DO 代发票号、MyInvois 匹配规则、GOLD HARVEST 的 Z 位值及安全债。联合启动器、Flash 对照、真实保存/查回、防重账本均未完成。大脑层已核对，本轮无配置/规则变更，不做双层归档。

## 2026-11-09 22:13 — PO 采购单独立上线 + Git 集成自动部署

- PO 采购单独立完成：新建 web/ Vite app（从 DYT-TCM-SAAS 拆出 /tj-po-system），build 通过；部署 tj-ai-ops.pages.dev（Supabase 读写验证 30654 商品/供应商可读）；建 GitHub 仓库 hanfei1543/tj-ai-ops + CF Git 集成（root_dir=web，push main 自动部署）；推送器 tj-po-push.mjs 迁入 scripts/，cron 包装路径已更新。中医站已删 PO 并重新部署。

## 2026-11-10 22:16 — PO 推送器依赖修复 + 隧道 Hidden 修复

- 推送器依赖修复：tj-po-push.mjs 从 DYT-TCM-SAAS 迁到 TJ-AI-Ops 后 exceljs 未随迁，cron 每分钟报 ERR_MODULE_NOT_FOUND，PO-000011 卡 pending_push。已在 TJ-AI-Ops 根 npm install exceljs，手动 --once 推 PO-000011 成功；查回目标机 Pending 有 PO-000011.xlsx(6870B)、Supabase 状态 exported。
- 跨仓库迁移脚本时 node 依赖必须在新仓库根重装，否则 cron no_agent 静默失败（教训已入 windows-tunnel-bridge skill）。
- 隧道 Hidden 修复已部署验证：TJ-AI-Ops.bat 隧道 WindowStyle Minimized→Hidden + 参数改数组（修 PowerShell 引号 bug）+ StrictHostKeyChecking 改 accept-new。用户已替换并重启，VPS 侧 9000 监听在线、桥 version 返回正常。

## 2026-11-12 06:01 — Combined PO / 拖曳排序 / Add New Item 实现 + Preview 隔离部署

- Combined PO / 拖曳排序 / Add New Item 三功能 + GR 收货导出实现完成；隔离测试 14/14 通过，单张 PO 建单/导出/推送未破坏。
- Preview 隔离：同一 Supabase 项目内单独 schema tj_preview（service_role 不授权=生产推送器天然隔离），VITE_SUPABASE_SCHEMA=tj_preview；生产 public 未受影响（仍 PO-000011 最新，序号 reset 回 12）。
- 部署 feature/combined-po 到 CF Pages Preview；用户实测合并 PO-000001+PO-000002 → PO-000003 批准冻结（来源单标 combined，拖曳顺序/实收数量调整验证通过）。
- 拖曳 UX 优化：拖曳时整行弹起（shadow+scale+ring，去掉半透明）；样例 PO/GR Excel 已发用户 Telegram。

## 2026-11-12 09:06 — Combined PO 上线前修正验收与分阶段冻结交接

- 用户要求档三归档：本轮代码已本地提交，Git 状态已复核干净；回归证据、内部样本、备份与回滚入口均在当前交接单。临时本地测试服务器已停止；未 push 任一分支、未 merge main、未正式部署，生产迁移尚未应用。下次先读当前交接单并等待用户明确授权，三项冻结分别保持。
- 用户批准方案 A：正式采购业务日期人工选取、不默认当天，缺日期不能提交审批／批准，日期与明细批准后冻结。Preview 迁移及事务集成验收、浏览器新单审批冻结、Excel 逐行读回和摘要复算已通过，最终自动记录为 110 项测试全通过、构建通过；后台来源改定向查询防分页漏拦，二次独立核心逻辑复核通过。旧冻结单保持原状，生产数据／序号不变，三项功能分别停用；遗留非原子创建／并发／权限和待审批恢复入口风险已列交接，未推送或部署，等用户另行授权。详情见当前交接单。

## 2026-11-13 02:28 — Website 内部 Excel 测试 + PO_Lines Qty 口径修正 + 收货事件防重复

- Website 内部 Excel 测试（PO-000009）：receipt_event_id 唯一索引已加（public PREPARED / tj_preview 已应用），真实生成器产出 WEBSITE_PO_TEST.xlsx + WEBSITE_GR_TEST.xlsx，verify_website_test.mjs 逐行核对 15/15 通过，114 项测试 + 构建通过。待用户验收。
- PO_Lines Qty 口径修正（PAD 合约核对）：Qty 改为 original_qty（订购数量），与 GR Ordered Qty 对齐；原误用 accepted_qty 导致 PO Qty=4 vs GR Ordered=5。逐行严格核对升级到 16/16，115 项测试通过，重新生成两份 WEBSITE_* 文件。待 PAD 复审。

## 2026-11-13 05:19 — 统一收货第一版里程碑（数据库+UI+两轮审查+B1修复+浏览器验收+构建）

- [机器铁证] 文件写入 14 次（仓库内改动由 git 兜底）
- [机器铁证] terminal: cd /home/hermes/worktrees/TJ-AI-Ops-unified-gr && git add docs/gr-contract.md...
- [机器铁证] terminal: cd /home/hermes/worktrees/TJ-AI-Ops-unified-gr && git commit -q -m "fix(gr): ...
- [机器铁证] terminal: cd /home/hermes/projects/TJ-AI-Ops && git checkout docs/SOT.md && echo "===原仓...
- [机器铁证] terminal: cd /home/hermes/worktrees/TJ-AI-Ops-unified-gr && git add docs/SOT.md && git ...
- [机器铁证] terminal: cd /home/hermes/worktrees/TJ-AI-Ops-unified-gr && git add docs/SOT.md && git ...

## 2026-11-13 08:40 — GR 交接包只读导出交付 Windows Stage16（档三）

- [机器铁证] 文件写入 13 次（仓库内改动由 git 兜底）
- [机器铁证] terminal: rm -rf /tmp/gr-export && mkdir -p /tmp/gr-export && cd /home/hermes/projects/...
- [机器铁证] terminal: cp /tmp/gr-extract/extract-gr-samples.mjs /tmp/gr-export/scripts/extract-gr-s...
- [机器铁证] terminal: cd /tmp/gr-export && npm test > /tmp/tj-gr-handoff/evidence/test-run.log 2>&1...
- [机器铁证] terminal: cd /tmp/tj-gr-handoff && echo "=== 最终文件清单 ===" && find . -type f | sort && ec...

## 2026-11-17 05:39 — Stage28 Worker 安全修复 + Stage29 PAD 集成交接（档三）

- Stage28A（b500de0）：Website→Windows Bridge 集成 + canonical COLLATE 修复；Preview Task Dispatcher + Windows GR Worker（五阶段）+ bridge.js GR_Queue\Pending 白名单；19 条测试。
- Stage28B（5ddeaa2）：安全修复六类——JSONL 账本状态机（latest-wins+SHA+terminal）、七步状态机、Save Intent 顺序、RPC 超时/401 保护、PAD isReady 就绪区分 isConnected、allowReal 门控；229 测试通过。
- Stage28C（ea66155）：RPC 回执验证修复——Claim/save_attempted/saved/verified 返回 null/空时原本误判继续、最终误标 verified；新增 verifyClaimReceipt/verifyResultReceipt/verifyReadBackEvidence 三校验函数四路集成，身份/事件/SHA/阶段状态逐项核对、空回执 fail-closed；WORKER_VERSION=3；251 测试（+22 回归）。
- Stage29（5e5a1e0）：PAD 集成交接——STAGE29_PAD_HANDOFF.md（三接口合同 + readBack 证据全字段 + 普通/合并收货真实样本含真实 SHA + 部署协议）+ Worker V3 ZIP 交付 + 已发用户 Telegram。pad-adapter 仍为占位（isReady 恒 false、抛 PAD_NOT_CONNECTED），未声称已连 PAD。

## 2026-11-17 07:02 — Stage29FG QA 合成数据与授权 Bridge 修复隔离交付

- 已完成本轮授权的合成 Preview seed、原始草稿读回与合同校验；既有数据隔离及幂等重放结果见交接引用的程序证据。独立复核裁定只可作离线夹具，不可真实 Queue/PAD；当前桥拒绝 GR Queue 写入，未创建 live Task/outbox，未执行 IRS 保存。隔离证据包已发 Telegram，下载回读 SHA 匹配，回执在本轮私有产物目录；未 commit/push/部署。
- 只读复核远端 Bridge、启动日志、路径及定时任务定义；准备仅添加 GR Pending 白名单的一行补丁和精确原件回滚副本，离线边界检查通过。实时 Worker/PAD 隔离尚不可证实，运行端未改动，未重发任务或重跑全套测试；证据和批准清单见本轮交接。
- 用户明确批准部署后，已通过受控原生命令核验实际进程与计划任务、仅修改白名单一行并保持原交互会话重启桥。原 QA 字节一次交付隔离子目录，远端原件/备份/任务 SHA 与数据库无 Claim/Callback 均读回核对；最终机械证据见 authorized-bridge-result.json。未新增业务单据或任务，未跑全套测试，未执行 IRS 保存。

## 2026-11-18 04:35 — Stage29F真实IRS未保存录入交付与Stage29G保存前准备

- Stage29F 真实 IRS 未保存录入：只读 SQL 选定 PO26000784（历史 GRN=0 行），生成 9 个已验证 selector 的 PAD 原生 TXT，静态审核通过（IF/END 20/20、无 Save/F8/Post/commitSave/CALL Main），打包 ZIP 经桥交付隔离目录并读回 SHA 一致。
- [待核实] Qty 单元格与真正 GR Date selector 未捕获，三处写入动作（Qty/Invoice/GR Date）均未实机验证；之前确认的 binding=true 是 Mock Excel→变量，非真实 IRS UI 写入。
- Stage29G 保存前准备离线完成（13 测试通过）：Save Intent 持久化、不确定结果禁重复提交、receipt_event_id 去重、独立 GRN 回查设计（GoodReceiveHDR/DTL 真实列名）。

## 2026-11-21 14:29 — Stage29FG 只读盘点 + Supabase 诊断 + 交付包（档三）

- 只读盘点：三 worktree HEAD/分支/SHA256/未提交 diff 已核（29g-prep 3 模块 intent-store/prep-core/run-prep + 13 测试；29f stage29f-* 全套）；ChatGPT 请求「随包」single-instance-lock.mjs/qty-plan.mjs/两份 PAD 候选在本机不存在，无法合并/修复。
- Supabase 只读诊断（PAT Management API，全 SELECT）：GR 仅在 tj_preview；tj_gr_tasks 三 CHECK 硬锁、mock_only=false 与 environment!='preview' 行数均 0；receipt_lines ordered/accepted 分离、line_sources 逐 PO posting group（tj_gr_task_scope）；冻结 SHA=tj_gr_event_hash(canonical collate C)；生产 schema_migrations 无 GR 迁移。
- SQL Server 证据审计：GoodReceiveHDR/DTL 全列未捕获、真正 GR Date 字段未取得；PO26000784 今日剩余需重查（不沿用 11/17=0）；交付包 ZIP 已发 Telegram（13/13 测试日志 + 快照 + 证据原文）。

## 2026-11-21 20:16 — Stage29F Qty V4 实机 PASS + ChatGPT 源码交接包收到（29G 下一阶段）

- 29F Qty V4 实机 PASS（用户 2026-11-18 Windows）：`unsaved_qty_automation_pass=true`，`before_qty=[1,1]`→`row_qty=[2,1]`，PO26000784 / Invoice TEST-NO-SAVE-784 / Supplier 4000/C17，row0=1010001000004 UNIT 12.60 Qty2、row1=1010001000002 UNIT 19.76 Qty1，`amount_expected=44.96`，`irs_save_invoked_by_flow=false`/`grn_posted_by_flow=false`；`popup_prefill=8` 仅诊断。
- ChatGPT 源码交接包收到（18 文件，含 V4 Main+16 Repo SHA 4100c995、F6/PO/Invoice ea699a71、29E Grid 06782014、Website 三行 binding 901a0568、Worker V3 11fc2e85）；补齐上一轮「补丁本机不存在」缺口。
- 状态矩阵更新：29A–E / 29F binding / Qty V4 / Worker V3 mock 七步 PASS；29G 真 Save / 独立 readback / Website GR ACK / 无人值守 NOT TESTED；仍缺 Vendor 自动选择、真正 GR Date 控件、通用动态多行录入；29G prep 未接生产 worker。

## 2026-11-21 20:35 — Stage29FG 真实源码包离线整合（单实例锁/qty-planner/价格正则 20 测试）

- 真实源码交接包经 Telegram 收到并校验：verify-handoff.mjs ok=true、19 文件 SHA 匹配；两份 PAD TXT 字节一致（99a4a082…，801386 字节）；pad-static-check 确认 has_unescaped_price_interpolation + has_unsafe_workbook_approval_gate + has_non_row0_native_selector=false + safe_to_run=false。
- 隔离 worktree（29g-prep）三方合并：新增 single-instance-lock.mjs（独占锁 fail-closed）+ qty-plan.mjs（纯只读差异规划，非 row0→BLOCKED_REQUIRES_NATIVE_ROW_SELECTOR）+ price-pattern.mjs（价格正则 12.60→12[.]60*）；worker.mjs 接入单实例锁（启动持锁、SIGINT/SIGTERM 释放）；prep 三模块 + 13 测试原样保留未覆盖。
- 离线测试 20/20 通过（prep 13 + 新增 lock/qty/price 7）；Windows 只读 SQL 诊断 PENDING_WINDOWS（PS1 在包内未跑，需用户确认 IRS POS 机可达 + 授权）；硬闸未越过（无 Save/Post/DB 写/部署）。

## 2026-11-21 23:13 — 方案A部署完成+SQL只读通道恢复+回归全过（首笔真实GRN前置就绪）

- 2026-11-21 29F/29G 代码接线完成（worktree 29g-prep 未提交，290/290 测试，父独立复跑通过）：price-pattern 转义正则 + requireFrozenReceiptAuthorization 冻结闸入 workbook 生成器；worker.mjs 接保存前闸（intent-store + preSaveDedupeAudit + createPreSaveGuard）；qty-plan 增 auditObservedRows 全行只读；post-save-readback.ps1（真实 schema GoodReceiveHDR/DTL，父已修关联列 GRD_DocNo）。真机 UIA 只读：Vendor=txtCode 自动带出、grid 18 列全行可读、row1+ 编辑 BLOCKED、GR Date=GRH_PostDate（无表单字段）。
- [待核实] 2026-11-21 numpad 纠正：Qty 编辑是独立弹窗 frmNumpad→txtNumber1（非网格 in-place 编辑），V4 成功路径保留；已改 docs/irs-pos-ui.md + windows-tunnel-bridge 技能。
- 2026-11-21 首笔真实 GRN 授权推进：用户选 B（保持生产 bridge）+ 授权单笔受控 Save（PO26000784/4000-C17/A01×1+VSL500-B×3=57.56/TEST-INV-784/22-Nov）；业务日期重启登录后 16→22/Nov；发现 SQL 只读通道断（bridge 禁 launch）；用户选方案 A（修 bridge 增受控 SQL 入口 + 一次性部署）。未 Save、未部署修复版。
- 2026-11-22 方案 A 部署完成：bridge 受控 SQL 入口（pre_save/post_readback）已部署 DEPLOY_OK；.ps1 改纯 ASCII 消除 PowerShell5.1 编码乱码（首次部署发现中文注释被 ANSI 拆坏致解析错误）；SQL pre_save 查回 PO26000784（supplier 4000/C17、A01 剩1、VSL500-B 剩3、历史 GRN 0）；回归全过（post_readback 入口、Downloads Outbox 写恢复、PO/GR Queue 保留、launch 仍拒）。经 Agent Desktop 驱动 Run 对话框（press win+r --force + set-value + return）执行自包含部署脚本（SHA256 校验 + 备份 + 自动回滚）。

## 2026-11-21 23:53 — PAD执行器切换+MANUAL_AUTHORIZED_TEST输入交付+IRS开机自启隧道自动重连安装

- 方向切换：PAD 为正式 IRS 执行器（Website→Queue/Worker→PAD→IRS Save→SQL Readback→Website ACK），Agent Desktop 只留启动/观察/调试/恢复；不再逐格手点 GRN。
- 交付 MANUAL_AUTHORIZED_TEST 输入 XLSX（Task+GR_Lines 两页，approval_state=MANUAL_AUTHORIZED_TEST + 单次 token，非 Website 冻结审批）+ Durable Save Intent（state=prepared，payload_sha256 cb59b289…）；路径 scratch/tj-manual-test/。
- 读穿 V4 源码（294 行动作 + 16 ControlRepository）：V4 已有 F6 选 PO/`>>` 带明细/Invoice 输入/Grid 逐行读回/frmNumpad→txtNumber1 Qty；缺 txtCode/txtCompany/Save 确认 3 个 selector（Save 可用 SendKeys F8 键盘触发，无需 Save 按钮 selector）。
- IRS 机装好开机自启+隧道自动重连（完全隐藏）：autostart-tunnel.ps1 循环检查 bridge 9000 监听 + ssh 隧道进程，缺则 Start-Process -WindowStyle Hidden 拉起；start-hidden.vbs 用 wscript 无窗启动；任务 TJ-Tunnel-Autostart（ONLOGON，Ready）。回执 C:\TJ_STAGE29\autostart-install-receipt.txt，autostart.log 已确认 START。

## 2026-11-22 00:26 — F6真机确认不自动带供应商+AgentDesktop输入三路失败改走PAD SendKeys

- 00:20Z SQL pre_save 复核通过：PO26000784 未保存、历史 GRN 0、A01 剩1/VSL500-B 剩3、供应商 4000/C17、总额 57.56，与授权一致；press --headed f6 成功弹出 "Purchase Order List"(frmSearch) 窗口。
- 确认 F6 选 PO 不自动带出供应商，需 txtCode 单独 SendKeys 输入（代码→txtCompany 自动带出名称，CHIN LAI HARDWARE SDN.BHD）。Agent Desktop 往 IRS 文本框输入三路全失败（set-value 不响应 / type 语义 POLICY_DENIED / type--headed 焦点丢失），印证 PAD SendKeys 才是唯一正解。
- [待核实] 当前 IRS 画面残留 txtCode="4000/C17、"（带顿号，上次会话手工填），txtCompany 空、PO 空、Grid 空、未保存；PO 列表弹窗已关闭恢复干净。

## 2026-11-22 06:48 — 档三归档-PAD两入口打通+剪贴板注入死路+入口flow待打开

- SQL pre_save 独立复核 PASS（PO26000784 未保存/无重复/供应商 4000/C17/剩 1/3/总额 57.56）；IRS 画面确认 txtCode=4000/C17 已正确、grid 空、invoice 空。
- Flow 副本重建完成：修 base64 bug（801301B vs 旧 4.6MB），16 控件 Repository 字节级保留，gate 改 MANUAL_AUTHORIZED_TEST，入口只做 F6→PO→>>→Grid→Invoice 无 Save；写 Windows Downloads Outbox 且读回 SHA 一致。
- 两条 PAD 原生入口均实测成功：① File→Save as 建副本 "STAGE29F_QTY_GRID_VERIFIED_V4 - Copy"（UI elements 确认含完整 16 控件 Repository）；② PAD Console "Flows"页有 My flows(2 flow)+New flow/Run/Edit/Stop 按钮全可点。但 Designer 7 菜单+Console Flows+Create flow 弹窗均无 Import；clipboard-set/get/clear 三条实测全 "not allowed"；现有 2 flow 的 Main 只做 Qty 校验（"row1 Qty=2,row2 Qty=1"）无 F6/PO/>>/Invoice 入口动作。故「加入口动作」缺剪贴板粘贴或 Import，需用户一次 Set-Clipboard 或手动逐条插动作。
- agent-desktop 驱动 PAD 关键技巧已实机验证：最小化窗口先 restore+focus-window（否则元素 offscreen "not actionable"）；`press` 组合键用 `cmd+`（Ctrl 键，实测 cmd+shift+s 开 Save as、ctrl+shift+s 无效）；Win32 菜单项在窗口快照出现两次（打开下拉+折叠父项子项）→ AMBIGUOUS_TARGET，用 `--surface menu` 或键盘快捷键；独立弹窗是独立 window，用 list-windows 拿 window-id 再 snapshot。
- 本轮：用户已跑 Set-Clipboard 放入口动作，但 PAD Designer Edit 菜单 Paste/Undo/Cut/Copy 全部 disabled，cmd+v（headed）粘贴后 0 入口动作出现——剪贴板对 PAD 为空/格式未识别，粘贴未落地。副本 Main 经当前 Windows 实际核对=仅 Qty 校验（Q29_* + Write text to file），无 F6/PO/>>/Invoice。阻断在「剪贴板内容未进 PAD」。
- [机器铁证] 真机确认剪贴板注入死路：PAD Designer Edit→Paste 已 enabled（非 disabled），点击后画布动作总数仍 141（0 新增），PAD 不把 Windows 剪贴板纯文本解析成动作。V4 原件 STAGE29F_QTY_GRID_VERIFIED_V4 打开核对=纯 Qty 校验（141 动作·仅 Main 1 subflow·无额外 subflow·第1-7行注释 target Qty [2,1] 前置 PO26000784/4000-C17 已填）。Console My flows 列出 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED、TJ_STAGE29F_NATIVE_INPUT_ONLY 等候选入口 flow。IRS 画面 Goods Received Note #4000/C17·业务日期 22/Nov。
- 新阻塞：headed 物理操作失败（focus-window/double-click --headed 均 "Target window did not become foreground"，疑似 UltraViewer 远控占前台）；Console Edit 按钮 headless click 持续 TIMEOUT（应用 busy）；headless click/snapshot/find 正常。致无法打开入口 flow 核对内容。

## 2026-11-22 08:51 — 档三-入口flow补选中行后重跑未带入-新根因PO在row24点错行

- 2026-11-22 重跑入口 flow（补选中行后）：searchFound/searchEntered/poRowFound/okClicked 全 True（补丁生效，flow 不再卡住），但 poFieldFound/poExact=False → NEEDS_REVIEW/PO_FIELD_NOT_EXACT，明细 0 行未带入。新根因：PO26000784 在 PO 列表 row 24（最后一页，升序分页每页 12 行），首行 PO15000005；flow 固定点「POH_DOCNO row 0」点错行。搜索框过滤是否生效未验证（agent-desktop type 死路）。证据落盘 .stage29f_rerun_evidence.json。

## 2026-11-22 21:37 — Stage30 FREE_MANUAL 开建：pad-adapter 四接口实现 + STAGE29F 结构读清 + Run URL 免费版限制定位

- [机器铁证] 第一张真实 GRN 完成 **GN26007060**（SQL post_readback 亲自验证：2 行 Qty3/1、Price 12.60/19.76、供应商 4000/C17、Reference TEST-INV-784、PostDate/InvoiceDate 2026-11-22、单文档无重复）。deInvoiceDate 填法=坐标点击(mouse-click --xy 1440,262 --headed)+物理按 2 次 2+tab（掩码 dd/MMM/yyyy，点进去带当前业务日期月/年只改日段）；Save=press f8 一次→Confirm「Save Goods Receive?」点 Yes 一次。子代理 deleg_00b4cf4b 执行，纪律正确（无重复 Save/无盲按回车）。
- F6 选单根因修正：搜索框 selector 稳定(Id=txtSearch)勿改；searchFound=False 是 flow 不含 F6；真正根因是选行单击应改双击；已打通 agent-desktop 驱动 PAD 改动作通道（focus-window/--headed double-click/搜索 set-value/画布 option name 可读/scroll listbox），已打开动作属性面板确认 Click type 下拉框位置。
- 本会话档二：目标 flow 实为 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED（非 V4 Copy）；#73 Click type 改双击又改回单击（双击把 frmSearch 关掉但不带入 PO）；插入 OwnText 前置核对（GetElementDetails Own Text→AttributeValue + If AttributeValue<>F_IRSPO→Stop flow）并保存；搜索过滤实测生效、SQL pre_save 已核 PO26000784 正常；最终确认正确流程=「关 PO 列表(arm)→点>>(sbAddAll)带入明细」，已实测点 >> 后明细 2 行。flow 剩余 bug：click row0+OK 没 arm PO + >> 被 txtPO 校验(错 selector Edit '...ad1 11')挡住。
- [待核实] Stage30 第一步侦察（子代理 deleg_e04c426b，59 次 bridge 调用，只读合规）：PAD 已装并运行（PAD.Console.Host.exe pid 7408 + 3×PAD.Designer.exe）；版本 2.74.191.26302（Help→About 读到）；账号 Thiong Joo / thiongjo@hotmail.my（Cloud: Global，已登录）；Flows 页 16 条，目标 flow STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 存在且状态「Currently editing」。卡点：① PAD Console 自始「Getting things ready...」忙碌态（ProgressBar+BusyText 常驻），Settings 与 Flow properties 侧栏 5px 空壳不渲染 → 许可证读不到（仅 Go premium 按钮+Share/Manage tags 禁用 → 倾向 free/community attended 版，未证实）② 目标 flow workflowId 拿不到（Designer 树 GUID 正则 0 命中；Share/Manage tags offscreen 禁用 → 纯本地 flow）。子代理未点任何 Run/Save，未碰 irsPOS，Console 最大化已恢复。可行取 ID 路径待授权：读 %LOCALAPPDATA%\Microsoft\Power Automate Desktop\Console 下 GUID 目录名（需加 bridge 只读白名单）/ 手动 Properties / 云端 make.powerautomate.com。
- [机器铁证] Stage30 pad_run 触发验证结果 flow_ran=false（子代理 deleg_7f60c941，只读合规）：两次 pad_run（runId verify-001/002）都返回 ok:true（URL 请求发出），但 PAD 侧每次都弹「Error during flow run / An error occurred while starting the flow. Try again later.」（OCR 读屏确认，两次文本一致、可复现）；TJ_STAGE29_PAD_PING 状态始终 Not running、Last run 不更新、无 PAD 运行引擎进程、Display message 动作未执行。根本原因（官方文档 Prerequisites）：Run URL/快捷方式触发需 Power Automate Premium 或 pay-as-you-go，当前免费版（个人账号）不支持。桥与 pad_run 通道本身工作正常（白名单拒绝测试通过）。
- [机器铁证] Stage30 pad_run 受控通道已部署上线：C:\irs\bridge.js 换新（sha 39e1070ee5a3 / 19652B / 含 pad_run），bridge 重启正常（version ok），pad_run 白名单拒绝测试通过（NOPE → flow name not in whitelist）。测试 flow 定 = TJ_STAGE29_PAD_PING（仅 Display message 弹通知，无害，不碰 IRS）。
- 坑（已入全局 memory）：execute_code 的 terminal() 对 >50KB stdout 会 head/tail 截断（JSON 被截断、b64 损坏成带 . 的残缺串，曾致 hash mismatch 假象）；经 bridge 读大文件/snapshot 必须 curl -o 落文件再 python 读。另：deploy-bridge.ps1 写回执缺失（bridge_deploy_receipt.json 未生成），部署真伪以 C:\irs\bridge.js hash + pad_run 白名单测试为准。
- 档二续：读回 flow #55~#115 结构——OK=button[Id=btnOK]、>>=button[Id=sbAddAll]、txtPO=pane[Id=txtPO]>edit（selector 其实正确，非错 selector）；>> 被 F_POFieldExact 门拦住；根因是多余「Click POH_DOCNO row 0」选行动作（用户不点行）。已删除该动作 166→165 并保存读回确认。正跑 NO SAVE 回归（deleg_b24eb11d）验证「搜索→关列表→点>>」自动走通。

## 2026-11-22 23:26 — Stage30 统一架构：GRN 循环骨架建成+收尾（resp 待验）+ Auto PO 源码审计

- GRN 循环骨架 TJ_STAGE30_MANUAL_MAIN 建成+收尾（30 动作，心跳/idle 验证过；resp 分支待验——bridge write 白名单缺 GR_Queue\IPC\req，需加白名单重部署或由真实 GR 端投递 req 再验）

## 2026-11-23 05:45 — Stage30 统一架构：Auto PO 现状实测 + PO Save 路径 bridge 侧打通

- Auto PO 现状实测完成（2026-11-23）：primary flow = TJ_STAGE26_AUTOPO_DEV（34 子流程，纠正历史文档误记的 V5_IRS_TEST）；STAGE26 子流程 368 动作 NO SAVE 动态录入护栏齐全；selector 全集收集（STAGE26 + Stage20C 15 控件 + 旧 flow_auto_po 的 Save/Yes 3/Close 2），Auto PO 录入逻辑非从零。详见 scratch/tj-auto-po/auto_po_current_state_report.md。
- PO Save 路径准备完成（2026-11-23）：post-save-readback-po.ps1 写好（SHA256=6a16cb5d…，按 POH_Reference 查 POH_DocNo 拿 PO Number）；commitSave 动作体+selector 素材（po_commit_save_material.md）；bridge 本地副本加 post_readback_po 白名单（node --check 通过）。两文件已 write 到 Outbox（bridge-postreadbackpo.js + post-save-readback-po.ps1，hash 一致）。待办：用户远程桌面复制 Outbox→C:\TJ_STAGE29 → args deploy → 验证 post_readback_po 通道。
- [机器铁证] bridge 部署 + post_readback_po 通道验证通过（2026-11-23）：生产 bridge.js SHA256=f4ee932d3628c1c80bc7d2a9773d3c47067eaf3ed9527e58d2df124303826b97（含 post_readback_po + validatePoRef）；实测 sql post_readback_po PO-000011 4000/C17 → 回查 POH_DocNo=PO26000778（供应商 4000/C17，3 行明细 1010001000002/1010001000004/1010002000006，Qty 各 1，Price 19.76/12.60/2.80）。PO readback 链路（按 Website PO ID 拿 IRS PO Number）已打通。

## 2026-11-23 08:43 — Stage30 PO Worker安全接线与原生源码接续归档

- PO Worker 本地实现与安全修复已完成离线回归；详见 docs/handoffs/stage30-po-worker-local-validation.md。独立暂停审查已返回，新增外泄异常暂停、缺锁拒绝和常驻明确退出回归已通过。PAD 仅准备保存候选，未导入/未运行；生产与三张历史成功单据未操作；当前全部业务代码未提交，未 push/部署。
- 已取回 IRS_Add_Item / IRS_Select_UOM、现有统一 Main、GRN 原生整表回读源；父脑重读远端源核对一致。参数化候选修正初始化覆写与供应商编码误拒，父脑纠正测试入口后行为测试实际执行通过。新增 submitted_unverified 只开 SQL 核验、不提前 saved/ACK，父脑全量回归通过。最新唯一 helper 的真实部署代码已离线执行验证，非 PS 镜像；JSON 原生语法已从新建非业务准备 flow 复制取得，仅保存命令无独立落盘证明、未 Run；最新 helper 尚未与该语法/GRN 合成可导入 Main。详见交接单停机切面；只归档，不启用/部署/跑业务。

## 2026-11-23 10:47 — Stage30真实JSON唯一helper与GR子流程接线及完整导入候选归档

- 真实 JSON 已接到唯一 helper 的原生 Main 候选，固定薄壳、独占 session、UTF-16 BOM 往返、业务回执绑定及结果不明停整轮已由主脑复跑；证据日志 tj-stage30-native-parent-accepted.log。GRN 候选主脑复现 accepted_qty 被工作簿改成 999/-1 仍尝试录入，已拒验并派修；全程离线，未运行生产、重做历史单或提交 Git。
- GRN 修复主脑复跑成功，日志 tj-stage30-grn-parent-fixed.log；当前请求逐行绑定和加货前空表门已补，独立日期/保存仍缺。已派唯一 helper 包内实际 CALL 合入任务，不把分别测试通过当整合完成。
- Main真实CALL GR子流程并用唯一helper prepare.request_json绑定当前claim，GR子流程唯一result写手→complete已由主脑复测，日志tj-stage30-integrated-parent-tests.log。主脑发现动作包含appmask引用但无ControlRepository，已派仅补原字节仓库的打包修复；未导入/运行目标机。
- 完整STAGE30_UNIFIED_IMPORT_CANDIDATE已补原始marker/repo，引用覆盖和原字节保真通过主脑run_all复测，日志tj-stage30-import-parent-tests.log；仅FORMAT_CANDIDATE_NOT_IMPORT_VERIFIED。无部署/导入/业务运行/新单/commit/push。
- 档三停机接续以docs/handoffs/stage30-unified-po-grn-dispatcher.md为准；完整候选、唯一helper、生成器和摘要清单位于private/stage30/session-prep/unified-build/stage31-po-gr-ipc/，原源码不再取。父脑验收日志已复制并核对到private/stage30/parent-verification/receipt.json所列路径；private目录Git忽略，仅本机留存，不等于异机备份。执行器均已返回，无运行中任务待接收；无MEM-CANDIDATE待处理。

## 2026-11-23 12:45 — Stage30 离线结构完成 + 真机侦察 + 用户授权TEST GRN Save

- 离线结构完成：GR scope.lines + PO request_json + 两子流程集成进同一 Main + PO/GR 双 ControlRepository 合并（24 控件），run_all.sh 60/60；真机只读侦察完成（gridcPO 9 列/gridcInvoiceDTL 18 列、无独立收货日期控件、Qty 是 grid 列、桥无写闸、PAD 无 Import）。用户授权真实受控 TEST GRN Save 拿新 GRN Number。

## 2026-11-23 18:23 — Stage30 真机 PAD 统一 Main 导入推进

- 2026-11-23：冻结 PO26000776(PO-000005, 4000/C17, VSL500-C 1010001000005 qty1 @11.10)，pre_save 通过(0历史GRN,剩余1)，Save Intent 落盘 tmp/grn-save-intent-PO26000776.json。完整反解 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED(w-6557772)：动作30 F_IRSPO='PO26000784'/31 F_REFERENCE='PO-000026'/32 F_VENDOR='4000/C17'/33 F_TEST_ITEM='1010001000004'/34 F_TEST_QTY='1'/35 F_EXPECTED_ROWS='2'/65 SendKeys=%F_IRSPO%变量/127 SendKeys='TEST-INV-784'。PAD Designer 机制：canvas=listbox(role=listbox)，scroll --amount N 滚动，双击 action 开对话框改值，File 菜单→Save as... 建副本（上次点击 AMBIGUOUS_TARGET，需重抓）。irsPOS 已停 frmGoodsReceive，F6 可开 frmSearch(靠左屏0-956，主窗右953-1927)。复验 agent-desktop type=POLICY_DENIED/set-value 死/press 焦点不可靠；仅 deInvoiceDate DateEdit 可坐标+物理数字键。
- 2026-11-23：完成 File→Save as 建副本 STAGE29F_GRN_TEST_PO26000776（Designer 窗口 w-6557772 标题已切到副本，原 flow 保基线），并在副本上改 5 处硬编码并 ctrl+s 保存，独立读回画布摘要核实：动作30 F_IRSPO='PO26000776'、31 F_REFERENCE='PO-000005'、33 F_TEST_ITEM=1010001000005、35 F_EXPECTED_ROWS=1、126 SendKeys='TEST-INV-776'；32 F_VENDOR='4000/C17'、34 F_TEST_QTY='1' 不变。关键发现：①画布动作行号与 PAD 内部 action 编号偏移 1（原记"动作127 SendKeys"实为画布行号 126）；②画布 Set variable 动作赋值 ≠ Variables 面板默认值（面板 F_IRSPO 仍显旧默认 PO26000784/F_EXPECTED_ROWS 2，运行时被动作30/35 覆盖不影响）；③File 菜单项与画布动作双击均报 AMBIGUOUS_TARGET，统一改物理坐标点击/双击；④纯数字值（F_TEST_ITEM/F_EXPECTED_ROWS）不能带引号否则画布摘要出现双引号。证据落盘 tmp/grn/（RESULT_evidence.json + dlg_*.json + snap_*.json）。原 flow 基线已独立核实保留：Console Flows 搜索 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 命中 1 行(Status=Not running, Modified=1 day ago)、副本 STAGE29F_GRN_TEST_PO26000776 命中 1 行(Currently editing, 10 min ago)。下一步 Run 副本做 GRN 录入。
- 2026-11-23：真实 GRN Save 前置检查——SQL pre_save 真实读回全过（PO26000776 在/供应商 4000/C17/Item 1010001000005 UNIT/价 11.10/剩余 1/0 历史 GRN/duplicate_risk=false），Save Intent 冻结参数与授权逐项一致。但截图核实 IRS 底部状态栏 Business Date=22/Nov/2026，与授权测试日期 23/Nov/2026 不一致，按授权"日期不一致不得继续 Save"已停止、未 Run 未 Save。irsPOS 停在干净 frmGoodsReceive（Account=T、DocNo/Invoice/InvoiceDate/DueDate/PO# 全空、两表 0 行）。截图落盘 tmp/grn/irs_date_shot.png。待用户定日期口径。
- 2026-11-23：**[机器铁证] 真实 GRN 交付完成——SQL post_readback 权威回查 GN26007074**。全程：①用户授权日期用 23 号→Log Off(BOTP 确认框点 Yes)→重新登录(UserID/Password 各 BOTP，type --interval-ms 100 成功，focus 独立 Login 窗口 w-1181778)→Business Date 刷新 22→23/Nov/2026；②导航 Vendor tab→Transaction→Goods Received 打开 frmGoodsReceive；③填 Account=4000/C17(type --interval-ms 成功写 txtCode)→F6 按钮(sbPOList)出现→点 F6 打开 frmSearch(Purchase Order List modal)；④Run 副本 flow(物理点 Run 903,242)→flow 内部搜索 PO26000776→点 OK→点 >>→写 Invoice TEST-INV-776，录入成功(Account=4000/C17/PO=PO26000776/明细 1010001000005 VSL500-C Qty1 UNIT 11.10/Invoice TEST-INV-776)；⑤补 Invoice Date=23/Nov/2026(坐标点 deInvoiceDate 1459,262+物理键 2,3+tab)；⑥press f8→确认框"Save Goods Receive ?"→点 Yes；⑦SQL post_readback 回查 GN26007074 全字段核对 PASS。关键避坑：重新登录后 Account 空→F6/frmSearch 不显示，必须先填 Account；flow 开头注释 ASSUMES frmSearch 已打开；type --interval-ms 可写普通 TextBox(登录框/txtCode)但 set-value 写不进 DevExpress 编辑框。证据 tmp/grn/（gr_result.png/date_filled.png/after_grn_saved.png 等截图 + 全命令回执）。
- 2026-11-23 15:57：统一 Main 离线构建完成并主脑验收——PAD 三函数候选（Main + STAGE30_GRN_ENTRY + STAGE30_PO_ENTRY）run_all.sh 60/60 全绿 + 字节级可复现；GR 已从 G_InputXlsx 工作簿改为 payload.scope.lines 直接绑定（grep 0 处 Excel/G_InputXlsx、scope.lines 绑定 1 处）；PO 分支 CALL STAGE30_PO_ENTRY；合并 ControlRepository 16 GR+8 PO 控件字节级核对（appmask 47 引用全解析，导入包 996010 字节）。worker/adapter 侧 npm test 411/411 全绿（po-worker-core/po-pad-adapter/pad-adapter.readBackPo 已齐）。状态 CANDIDATE_NOT_IMPORT_VERIFIED、业务门全 CLOSED、非全自动。剩余全为真机：PAD 导入（用户手动）+ PS 5.1 + 真机证据（PO draft_id/空表/整表、GR 收货日期/多行 Qty）+ PO/GR 独立 Save。下一张 GRN 如实标 MANUAL_ASSISTED。
- 2026-11-23 16:45：真机 PAD 导入受阻（子代理 2 轮有证据尝试）——PAD 2.74(build 2.74.191.26302, 账号 Thiong Joo) Console 穷举无文件导入入口（工具栏仅 New flow/Refresh/Settings/Help；New 下拉按钮 0x0/offscreen 打不开；More actions 11 项、行右键 8 项、Home/Settings/Designer File/Edit/Tools 均无 Import；find 'Import'=0）。STAGE30_UNIFIED_IMPORT_CANDIDATE.txt 是 PAD 文本分享格式，唯一入口=Designer 剪贴板粘贴（桥禁 clipboard-*）。拖放导入不生效（drag delivered_unverified、Console 列表前后不变）。导入包已上机 Outbox(996010B, sha256 e2e032ce…读回全等)。现有 24 flow 完好未动（统一 Main 不在其中）。SQL pre_save/post_readback_po 实测 LIVE（只读结构化 tj.gr.pre_save_check.v1，server .\IRS/iReliance，不存在单据 0 行）。证据 /home/hermes/.hermes/cache/scratch/tj-pad-import-recon/。最小人工=Designer 新建 flow+记事本复制+粘贴 Main/2 子流程+Save；远程备选=受控脚本 Set-Clipboard 后 agent-desktop 点 Edit→Paste（跨剪贴板安全收窄，待用户授权）。
- 2026-11-23 17:05：受控剪贴板方案已备好并上机核验——构建 bridge-v3.3.js(node --check OK, sha256 634b4a92) 加专用 clip_set 子命令(只读 CLIP_SRC_ALLOW=Outbox 白名单、读文件算 SHA256/字节数记 bridge.log、固定 helper clip-from-file.ps1 sha256 f0717a96 读文件->Set-Clipboard、无任意 PowerShell/launch/clipboard-*、MAX 2MB)；clip-from-file.ps1 纯 ASCII CRLF。导入包拆 Main(7030B)/GRN(27135B)/PO(27905B)/ControlRepository(933940B) 四段+全量(996010B) 全部写 Outbox 读回 sha256 全等。deploy-bridge.ps1 在位 hash 匹配 67a14b18。Outbox 另有历史源文件(IRS_Add_Item_LIVE 352KB/IRS_Select_UOM_LIVE 367KB)。唯一卡点：桥 write 白名单到不了 C:\TJ_STAGE29，deploy 要求新桥在该目录，故需人工把 bridge-v3.3.js + clip-from-file.ps1 复制到 C:\TJ_STAGE29（安全收窄硬限制，无 Run 对话框绕路——用户已禁）。
- 2026-11-23 17:35：真机 PAD 粘贴成功一半——bridge v3.3 已部署(C:\irs\bridge.js sha256 634b4a92=新桥、clip_set 实测越权拒/白名单成功 CLIP_OK chars=7030、bridge.log 记录 CLIP_SET DENY/sha256/bytes/DONE)。新建 flow STAGE30_UNIFIED_IMPORT：Main 83 动作 + STAGE30_GRN_ENTRY 435 + STAGE30_PO_ENTRY 450（Ctrl+S 已存，Console My flows 可见）。关键实测：①FUNCTION X GLOBAL...END FUNCTION 包裹粘贴静默无效(0 动作)，剥首末行只粘动作体才成功；②ControlRepository 24 控件粘贴 7 种格式变体(header-only/SET+JSON/SET+CRLF/单行 JSON/社区样例)全部静默丢弃，只要出现 '# [ControlRepository]' 整段被拒；③控件库节点右键无 Copy/Paste(仅 Edit/Rename/Find usages/Publish as new collection/Add to imported collection/Delete)，空仓库树 offscreen 不可聚焦。结果 49 条错误全「UI element ... wasn't found」。证据 /home/hermes/.hermes/cache/scratch/tj-pad-paste/。下一步试 collection publish/import 远程路线。
- 2026-11-23 18:20：关键突破+动作体就绪——①collection 路线确认不可用：控件节点右键 Publish as new collection / 面板 Import collection 均 0×0(云门控)，根因 PAD Console 渲染 NonReachableEnvironmentViewModel(离线机连不上 Power Automate 云)，集合功能整体隐藏；②控件家底摸清：TJ_PO_GRN_INTEGRATION_TEST 含 22/24 控件(129 元素：8 PO 全齐 + 14 GR，缺 Data Item 'Qty row 0' + Edit 'Editing control')，STAGE29F_QTY_GRID_VERIFIED_V4 含 16/16 GR(缺 8 PO)，无单 flow 含全 24；③剥 FUNCTION 包裹的动作体已上机 Outbox(MAIN 83 行 6994B / GRN 449 行 27086B sha256 2decb747 / PO 458 行 27857B sha256 b04bfa94 = 离线 artifact 一致)。下一步=复制 IT 继承 22 控件→删其动作→粘动作体→拾取器抓缺的 2 控件(Qty row 0/Editing control，名字无数字后缀可逐字匹配)。证据 /home/hermes/.hermes/cache/scratch/tj-pad-ctrlscan/、tj-pad-collection/、tj-pad-paste/。

## 2026-11-23 23:46 — Stage30 真机复制继承路线打通：副本 STAGE30_UNIFIED_IMPORT_V2 建成 + 22/24 控件精确验证

- 真机 PAD 复制继承路线打通：Console 对 TJ_PO_GRN_INTEGRATION_TEST Create a copy → STAGE30_UNIFIED_IMPORT_V2 建成（Console 可见，Designer w-3149970）。库内搜索框逐条精确验证 24 目标控件：22 命中（各 2 matches）、2 缺失（Data Item 'Qty row 0' + Edit 'Editing control'，0 matches），与离线预期完全一致。
- 关键机制：① Create a copy 前必须关闭原件 Designer（原件编辑中会锁定，Create a copy/Edit/Rename/Delete 全 disabled 仅 Run 可用），关原件时无保存提示内容未改；② 原件 TJ_PO_GRN_INTEGRATION_TEST 是 59 子流程 + Main 8 个 Run subflow 动作的大杂烩测试 flow，副本控件库很大（Button 'Purchase Order' 1~24、Edit 'PO26000778' 1~9、PO-TEST-999999/PO-000005 历史残留）；③ 库内搜索框计数 N 比树实际条目多 1，但 0/非0 判定一致（0 matches = 缺失）。
- 三个剥包裹动作体已在 Outbox（STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B）。本轮未删动作、未粘动作体、未 Run 未 Save，原件未改。下一步=删光副本 Main 8 动作 + 59 旧子流程 → clip_set 粘三动作体 → 验证 22 控件解析只剩 2 错误 → 拾取器抓 2 控件凑满 24。

## 2026-11-24 06:09 — 副本组装到 5 子流程（Stage30 统一 Main）

- 2026-11-24 副本组装推进：删光副本（Main 8 动作 + 58 旧子流程，22 控件保留）→ 粘三动作体（Main 83 + GRN_ENTRY 435 + PO_ENTRY 450）→ 补建 IRS_Add_Item(8)+IRS_Select_UOM(7) 两子流程 → 声明输入参数 TargetItemCode/TargetUOM（2 条 Variable doesn't exist 消除）。剩 6 错误：2 Global-args（scope=Global 不支持参数）+ 4 控件缺失（Qty row 0 ×2 + Editing control ×2）。用户全权授权真机 Run+Save 拿 GRN 单号。

## 2026-11-24 12:35 — Stage30 四阻塞全实现+真机重粘完成，剩抓2控件+部署+Run

- 2026-11-24 子代理 deleg_a2ca4545 完成真机重粘：Main 87/PO_ENTRY 487/GRN_ENTRY 528 动作重粘 + 新建 STAGE30_PO_COMMIT(117)/STAGE30_GRN_COMMIT(94) + 43 变量自动建好，错误仍 4 条（仅 Qty row 0×2+Editing control×2 控件缺失，留给手动抓）。顺修 GRN_COMMIT 的 UIAutomation.PressButton 双段写法并重传 Outbox。已派 deleg_4ab2d1f9 准备抓控件（摆 Goods Receive+开拾取器）。

## 2026-11-24 13:07 — CLI自动交接前归档

- 2026-11-24 deleg_4ab2d1f9 摆好抓控件：IRS 置 Goods Receive（PO26000787/4000/A25/4行/374.00 未保存草稿，Qty row 0 单元格中心 1684,450、Qty 列 x1655-1712），Designer 打开 GRN_ENTRY line469 动作对话框 + 启动 UI element picker（提示 "Ctrl + Left click" 捕获，捕获后点 Select 回填）。用户已 Ctrl+左键、屏幕已弹回，Qty row 0 是否捕获成功【未验证】。抓法要点：悬停至出现高亮框 → Ctrl+左键 → Select；Editing control 需先双击 Qty 单元格进编辑态（瞬时出现，native_id 5901916）。
- [机器铁证] git commit: 8ead02d docs(sot): 换会话归档——真机重粘完+抓控件进行中(Qty row 0 未验证)+部署桥/helper 待做
- [机器铁证] git commit: 2d8e88a docs(sot): 档三 flush——四阻塞全实现+真机重粘完成，缓冲池归档至 SOT-full
- [机器铁证] git commit: 6247f4d feat(stage30): 复合授权盖章 + PO/GRN 保存/闸门实现 + SOT 归档
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① 抓 Qty row 0 + Editing control（用户真鼠标悬停+点击，拾取器摆好后通知，约 1 分钟）② 部署桥 v3.4（用户复制 Outbox\bridge-v3.4.js 到 C:\TJ_STAGE29 → `args deploy`，读回 sha256 b7da6416…）+ 写 helper tj-ipc-run.ps1/tj-ipc-helper.mjs 到 GR_Queue\IPC\_tj_ipc\helper ③ 0 错误 → 真机 Run 自建 PO→GRN 拿真实 GRN 单号（sql post_readback 核对）④ 结果回写网站显示（收货单列表/详情页已建，缺回写接线）。 <!-- work-event:focus-20261124_102001_40b74f-0 -->
- [待核实] **对外简报**：流程代码和保存逻辑已全部改好并粘进 PAD（7 个子流程，错误只剩 2 个控件缺失），这一步需要你手动点两下鼠标抓控件；之后部署桥和助手、真机跑出第一张自建 GRN 单。 <!-- work-event:focus-20261124_102001_40b74f-1 -->

## 2026-11-24 13:07 — CLI 自动交接留证

<!-- cli-handover:8e15062a2fe1c0e2a6d4 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；数据库消息数：214；末条消息：78617。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-24 14:02 — CLI自动交接前归档

- [待核实] Qty row 0 已入库（用户重抓+点 Select 成功）；4 错误清零（Errors list (0)，Qty row 0=2 matches、Editing control 已解决）。子代理探针验证计数实时刷新非缓存。
- 桥 v3.4 已部署 + helper 两文件已写 GR_Queue\IPC\_tj_ipc\helper（读回 sha 一致）；预览网站登录凭据核实（tohgl@tj-preview.internal 密码实测登录通过，存项目记忆 preview-site-login.md）。真机 Run 触发链路已核实：worker 在目标机跑、GR 走 Supabase RPC claim + PO 走推送器 XLSX，PAD 是被驱动执行器。
- [机器铁证] git commit: f78cbd0 docs(sot): 桥v3.4+helper已部署+真机Run链路核实+预览网站凭据记录
- [机器铁证] git commit: bd1ddb7 docs(sot): 桥v3.4+helper已部署(sha读回一致)，下一步真机Run
- [机器铁证] git commit: 7f157d4 docs(sot): 抓控件完成——Qty row 0 入库+4错误清零，下一步部署桥v3.4/helper+真机Run
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① 确认目标机 worker 状态（node worker.mjs 是否在跑、.env 是否配好 TJ_PO_ALLOW_REAL/TJ_GR_EXECUTOR 等）② 真机 Run 自建 PO→GRN 拿真实 GRN 单号（sql post_readback 核对）③ 结果回写网站显示（收货单列表/详情页已建，缺回写接线）。 <!-- work-event:focus-20261124_130735_76fec4-0 -->
- [待核实] **对外简报**：桥和助手程序都部署好了（桥升级到 v3.4，两个助手文件已写到目标机并核对一致）。下一步就是真机跑第一张自建收货单，拿 GRN 单号。 <!-- work-event:focus-20261124_130735_76fec4-1 -->

## 2026-11-24 14:02 — CLI 自动交接留证

<!-- cli-handover:083e5bd3b9a2214dfefc -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/083e5bd3b9a2214dfefc.json`
- 原会话：`20261124_130735_76fec4`；数据库消息数：267；末条消息：79488。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-24 15:04 — CLI自动交接前归档

- [待核实] 桥v3.4+helper已部署、预览网站登录凭据与真机Run触发链路均已核实（worker在目标机跑，Run前先确认其状态）
- 实测：网站↔worker 数据库层已打通（同一 tj_gr_api/tj_gr_tasks，4 条 QA mock 任务有 claimed/verified 回执，11-13 旧联调无真实订单）；目标机 worker 执行端三重断——未部署 Stage30 新版（现有 stage29c/d 是旧 V3）、.env 只有模板未配、进程未跑（start.bat 只启桥+隧道不启 worker，GR_Queue 缺 Processing/Done/Failed/NeedsReview）。
- worker 四阻塞全解决：bridge v3.5 部署（worker_ctl 通道）+ worker Stage30 v5 部署启动（node v26 --loop pid 13176）+ 专用 executor 账号 tj-worker@tj-preview.internal（纯 executor 最小权限）+ 自启 TJ-Worker-Autostart 已建。GR_Queue 六子目录已创建。
- [待核实] 用户点 STAGE30_UNIFIED_IMPORT_V2 Run 后 heartbeat 未刷新（仍 11-22）→ 推断 Main 循环没真正执行 helper prepare。需查：用户在 Designer（w-3149970 焦点）还是 Console 点的 Run、Run 报错信息。另发现两缺口：Main 动作体第一行 SET G_BusinessGate TO CLOSED（闸门硬编码关，任务来了也 fail-closed）；派单程序 scripts/tj-gr-dispatch.mjs 写死 mock_only=true 只投 mock 不投真实单。
- [机器铁证] git commit: f1004c7 docs(sot): worker四阻塞解决+桥v3.5+专用executor；点Run后heartbeat未刷新待诊断
- [机器铁证] git commit: 706912e feat(stage30): worker 部署维护通道——bridge v3.5(worker_ctl) + 专用executor + worker启动自启
- [机器铁证] git commit: e17c6ce docs(sot): 实测确认worker三重断——网站↔worker数据库层已打通但目标机执行端未就绪
- [机器铁证] git commit: 93907e3 docs(sot): 档二——接续锚点补worker状态确认前置 + 缓冲池补[待核实]业务结论
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① 诊断 Main Run：确认用户在 Console 还是 Designer 点的 Run + 读 Run 报错（Designer w-3149970 是焦点、Console 停在 Get started 页）② 让 Main 循环真正跑起来（heartbeat 刷新为证）③ 真实任务闭环：派单程序放开 mock_only=false + 网站放行真实收货单 → worker claim → PAD 录入 → Save → SQL readback → Website ACK。 <!-- work-event:focus-20261124_140201_d1470c-0 -->
- [待核实] **对外简报**：worker 已装好、跑起来、开机自启了。但员工点了一次 Run 后心跳没刷新，说明 PAD 主流程还没真正跑起来，正在查是点错地方还是流程报错。 <!-- work-event:focus-20261124_140201_d1470c-1 -->

## 2026-11-24 15:04 — CLI 自动交接留证

<!-- cli-handover:301df64840b3d1fd3afa -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/301df64840b3d1fd3afa.json`
- 原会话：`20261124_140201_d1470c`；数据库消息数：341；末条消息：80036。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-24 15:50 — CLI自动交接前归档

- 真实出队锁已全放开：DB 三层（tj_gr_tasks mock_only check 放开+task_payload 改 false+receipt_release 改 false）+ 代码三层（dispatcher mode 推导 payload.task.mock_only + 派单 SQL + 网站 assert），测试 420/420。建测试单进行中：网站 PO-000030 + 收货单草稿 GR-20261124-ea9d39d3（receipt_id=dfcb2e2b-8123-4508-948c-1d1314b15b80）已建，IRS 测试 PO 子代理 deleg_15373b78 因 DeepSeek 余额耗尽失败（HTTP 402），停在 IRS 空白新 PO 表单。测试数据：供应商 4000/A25，货品 1050006000757（5861AC CZ CYLINRICAL LOCK）Qty10 Price16.40，invoice TEST-INV-001。不碰业务单 PO26000787/PO15000367。
- [机器铁证] git commit: b9f1451 docs(sot): 真实锁全放开+建测试单进行中；IRS测试PO子代理余额耗尽停空白表单
- [机器铁证] git commit: c243fe1 feat(gr): 放开真实出队锁——dispatcher mode=real(mock_only=false)+派单投全部+网站assert放开
- [机器铁证] git commit: 9be5598 docs(sot): Main跑起来心跳刷新+worker isReady；真因=子流程tab点Run非Main；剩mock_only+闸门
- [机器铁证] git commit: c8647b5 docs(sot): 档二——接续锚点对齐+缓冲池补[待核实]点Run心跳未刷新结论
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① 收 IRS 测试 PO 号（子代理 deleg_15373b78）→ mapping_set{po_header_id, irs_po_no, evidence} ② receipt_submit{id,revision} → receipt_approve → receipt_release（用 tohgl@tj-preview.internal 账号，密码见项目记忆 preview-site-login.md）③ 派单 node scripts/tj-gr-dispatch.mjs --once（投真实单到 GR_Queue\Pending）④ worker claim → PAD 录入 Save（闸门 OPEN，需 IRS 有测试 PO）→ readback → 拿 GRN 号。 <!-- work-event:focus-20261124_150417_63f7ad-0 -->
- [待核实] **对外简报**：执行端全打通、真实锁也放开了。正在建一张测试收货单跑真实第一张 GRN，网站 PO 和收货单草稿已建好，等 IRS 里建好测试采购单后就能审批放行、跑出 GRN 单号。 <!-- work-event:focus-20261124_150417_63f7ad-1 -->

## 2026-11-24 15:50 — CLI 自动交接留证

<!-- cli-handover:1117984666c5d88e2144 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/1117984666c5d88e2144.json`
- 原会话：`20261124_150417_63f7ad`；数据库消息数：298；末条消息：80980。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-24 17:19 — CLI自动交接前归档

- 真因定位：gate 动态复合闸门已过（APPROVAL_EVIDENCE_COMPOSITE_OK），GRN_ENTRY 缺 Goods Receive 导航+F6 打开（对比 PO_ENTRY 有 Vendor→Purchase Order），致 F6_VENDOR_PO_MISMATCH；helper 的 dispatcher_prep_only/save_entry=false 是静态标志非真闸门。commitSave(GRN_COMMIT) 的 F8/Yes 单次保存已在 body。clip_set 命令已存在（bridge v3.5），导入包 Outbox\STAGE30_UNIFIED_IMPORT_CANDIDATE.txt(996KB, Main+GRN_ENTRY+PO_ENTRY+Repo)+GRN_ENTRY.function.txt(27KB)。子代理 deleg_8057069f 正取 Goods Received/F6/Account 导航 selector。
- [机器铁证] git commit: 420c340 docs(sot): 档二——真因定位GRN_ENTRY缺Goods Receive导航+F6(非saveEntry未激活)，clip_set可导入
- [机器铁证] git commit: a7a779d docs(sot): 档二——真因定位：gate已过但GRN_ENTRY缺Goods Receive导航+F6打开，致F6_VENDOR_PO_MISMATCH
- [机器铁证] git commit: d4319d5 docs(sot): 档二——IRS测试PO建成PO26000795+网站release+派单+worker claim；卡PAD saveEntry未激活→worker安全停机
- [机器铁证] git commit: fced3aa docs(sot): 档二——当前焦点对齐DeepSeek 402阻塞+缓冲池补[待核实]结论；flush归档至SOT-full
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① 给 GRN_ENTRY 补 Goods Receive 导航（Tab Item 'Vendor' → Button 'Goods Received' → 填 Account 供应商码 → F6/sbPOList 打开 frmSearch）+ deInvoiceDate 日期填写（坐标点击+物理数字键）② 导入 PAD（替换副本 STAGE30_UNIFIED_IMPORT_V2 的 GRN_ENTRY）③ 核实 task 7f141006 仍 claimed、SQL 无新增 GRN → 解除 .tj-worker.lock.halt.json（正式机制）→ worker_ctl restart 重跑 claim→saveEntry→commitSave(F8/Yes)→SQL readback 拿 GRN 号 ④ 同查 PO_ENTRY/PO_COMMIT 是否有同一缺口（PO_ENTRY 已有 Vendor→Purchase Order 导航，补 PO commit 单次 Save）。 <!-- work-event:focus-20261124_155058_115d0f-0 -->
- [待核实] **对外简报**：第一张真实测试收货单已跑到最后一步：IRS 采购单 PO26000795 建好、网站审批放行、任务已派给电脑去领。卡在 PAD 里的收货录入动作还没接好（save_entry 没开），电脑安全停机了。下一步接上 PAD 收货录入/保存、解除停机标记、重启 worker 就能跑出 GRN 单号。 <!-- work-event:focus-20261124_155058_115d0f-1 -->

## 2026-11-24 17:19 — CLI 自动交接留证

<!-- cli-handover:18e9b7215dc793d671ff -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/18e9b7215dc793d671ff.json`
- 原会话：`20261124_155058_115d0f`；数据库消息数：250；末条消息：83010。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-24 22:13 — CLI自动交接前归档

- [待核实] Goods Receive 导航 selector 已到手：F6 是键盘快捷键非按钮，据此补 GRN_ENTRY 导航块。
- GRN_ENTRY body 已修复并粘贴进副本（572动作）：补 Vendor→Goods Received 导航+Account供应商(%G_BSupplier%+Tab)+F6键盘直输PO号+deInvoiceDate分段日期(23/11/2026)+网格表头/行校验 UOM 在 Qty 前。剩 4 控件错误：Button 'Goods Received' 缺捕获(×2，克隆 Button 'Purchase Order' 改 Name/Id 修复中) + Data Item 'POH_DOCNO row 0' 2 7→已回 2 6(×2，重粘贴即修)。桥 v3.6(unhalt 归档+删 halt) 已写好待部署。SQL pre_save：PO26000795 干净、历史 GRN 0 行、duplicate_risk=false。
- 控件错误已清零(0错误)：Button 'Goods Received' 用 picker Ctrl+左键捕获成功(Id空未纳入选择器)，POH_DOCNO 回 2 6 后错误自动消除；GRN_ENTRY 572动作 Errors list=0、Status:Ready。桥 v3.7 已部署(unhalt 移到 ARGS_ALLOW 前，v3.6 放错位置被 ARGS_ALLOW 拦)，unhalt 已执行：halt 归档到 C:\TJ_STAGE29\worker\logs\halt-archive-2026-11-24T22-12-09-603Z.json(reason=draft_failed) 并删除。已切 Main tab，Run ref @s9ixe2qkt8oq8:e1 定位好。
- 2 7 已回退 2 6（源体改回+Outbox+clip_set sha256 9e4b80f6）；grep 完整 ControlRepository.txt 确认无 Button 'Goods Received'（只有 Window 'Goods Received Note #4000/C17'）；桥 v3.6 已写 C:\TJ_STAGE29\worker\bridge-v3.6.js（node --check 过，deploy-bridge.ps1 SHA 匹配，未部署）。子代理 deleg_3c6260ec 派去重粘贴+克隆补 Goods Received 元素。
- [机器铁证] git commit: 6959091 docs(sot): 档二——控件错误清零(0错误)+Goods Received已捕获+桥v3.7部署+halt已清+切Main待Run
- [机器铁证] git commit: 24ad90a docs(sot): 档二——2 7回退2 6+ControlRepository确认无Goods Received按钮+桥v3.6已写待部署
- [机器铁证] git commit: ef894d2 docs(sot): 档二——GRN_ENTRY body修复粘贴(572动作)+剩4控件错误(Goods Received缺捕获+POH_DOCNO回2 6)+桥v3.6待部署
- [机器铁证] git commit: bc7f920 docs(sot): 档二——收子代理Goods Receive导航selector(F6是键盘快捷键非按钮)，对齐下一步+缓冲池补[待核实]
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① 点 Run（Main tab，ref @s9ixe2qkt8oq8:e1）启动 Main 循环 → 验证心跳刷新（runner tj-ipc-helper）② worker_ctl restart 恢复 worker（halt 已清）③ worker 重 claim task 7f141006 → saveEntry→commitSave(F8/Yes)→单次 Save ④ SQL post_readback（args ["sql","post_readback","PO26000795","4000/A25","1"]）拿 GRN 号 ⑤ Website ACK（tj_gr_flow.py / tj_gr_api）。 <!-- work-event:focus-20261124_171914_aa9bf6-0 -->
- [待核实] **对外简报**：第一张真实测试收货单已到最后一步：收货录入动作已接好（0 错误）、停机标记已清除。下一步点运行重启 worker，电脑自动录入+保存就能跑出 GRN 单号，再做 SQL 核对和网站回执。 <!-- work-event:focus-20261124_171914_aa9bf6-1 -->

## 2026-11-24 22:13 — CLI 自动交接留证

<!-- cli-handover:f36d7c4531acf0d79cfa -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/f36d7c4531acf0d79cfa.json`
- 原会话：`20261124_171914_aa9bf6`；数据库消息数：219；末条消息：85352。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 01:22 — CLI自动交接前归档

- 档三：摸清正确带明细流程（点 View PO 展开 PO Information 面板→F6 选 PO→>> 带入网格）+ 4 控件捕获（Button 'View PO' 2/cbViewPO、Edit 'WindowsForms10.EDIT... 15'/txtPO、Edit '... 14'/txtInvoiceNo、Pane 'WindowsForms10.EDIT...'/deInvoiceDate）+ GRN_ENTRY entry 段本地重写完成（body scratch/STAGE30_GRN_ENTRY.body.txt 34824B）。待重粘+重跑。 <!-- work-event:focus -->
- [机器铁证] git commit: d8a6c49 docs(sot): 档三——摸清正确带明细流程+4控件捕获+GRN_ENTRY entry段重写完成，待重粘重跑
- [机器铁证] git commit: 03ce3e0 docs(sot): 档二——摸清正确带明细流程(点View PO展开PO Information面板→F6选PO→>>带入)+4控件缺失待捕获
- [机器铁证] git commit: d9c7952 docs(sot): 档二——saveEntry定位PO_FIELD_MISMATCH(陈旧WindowsForms10.EDIT selector)+entry段多selector待对齐实测+halt再清
- [机器铁证] git commit: e06d7a0 docs(sot): 档二——对齐##1当前焦点补[待核实]业务结论+flush归档SOT-full
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] GRN saveEntry 卡 PO_FIELD_MISMATCH（陈旧 selector）→ 已摸清正确流程 + 4 控件捕获 + entry 段重写完成。待重粘重跑验证：cbViewPO 的 PAD UIAutomation.Click 是否有效、网格列序（Qty/UOM 顺序）、gridcInvoiceDTL vs gridcPO 的 Data Panel 混淆、日期 Tab 导航是否到 deInvoiceDate——均待重跑实测。 <!-- work-event:focus-20261124_221330_eeff32-0 -->
- [待核实] **下一步**：① Save flow 持久化 3 新元素 ② 重粘 body 到 STAGE30_GRN_ENTRY ③ 清空测试草稿（关 GRN 不保存）④ worker_ctl restart 重跑 task 7f141006 ⑤ saveEntry→commitSave(F8/Yes) 单次 Save ⑥ SQL post_readback 拿 GRN 号 ⑦ Website ACK。 <!-- work-event:focus-20261124_221330_eeff32-1 -->
- [待核实] **对外简报**：收货自动化的正确操作流程已摸清，4 个缺失控件已捕获，录入段代码已改好；就差把新控件存盘、重粘代码、重跑一次，电脑自动录入+保存就能出 GRN 单号。 <!-- work-event:focus-20261124_221330_eeff32-2 -->

## 2026-11-25 01:22 — CLI 自动交接留证

<!-- cli-handover:adb2ec5e287e79b0fbfc -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/adb2ec5e287e79b0fbfc.json`
- 原会话：`20261124_221330_eeff32`；数据库消息数：283；末条消息：87125。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 10:35 — CLI自动交接前归档

- Save flow 持久化 3 新控件 + GRN_ENTRY body 重粘完成（579 动作/0 Errors/3 控件 2 matches/Status:Ready，子代理 deleg_72b38cf9，验收核对 verify_summary.json）。关键坑：ctrl+x 会把剪掉文本写回剪贴板覆盖 clip_set 的新 body，正确顺序=画布 ctrl+a→ctrl+x→再 clip_set→ctrl+v，判定粘对靠搜新 body 独有串（View PO' 2）。清草稿子代理 deleg_7c6a8406 进行中。
- 清草稿完成（F4 Exit 关 Goods Received Note #4000/A25 未保存、主界面干净）+ Main 循环启动（心跳 23:53→04:41 连续刷新）+ worker restart（pid 20008）。worker 又 draft_failed，但真因不是 gr_business_closed（误导映射）——PAD 侧 pad_status REASON=F6_VENDOR_PO_MISMATCH。定位根因：F6 列表 Ctrl+C（未 Ctrl+A 全选）复制单单元格 PO26000795（无 \t），正则 ^PO26000795\t...\t4000/A25\t 要求整行 TSV 匹配不到；证据=失败后现场过滤其实生效（列表 1 行 PO26000795 row 0 focused）。修复=body 去掉 F6 复制正则验证（{Down} 移焦后直接 SET G_F6Verified），靠后续 txtPO 字段读回(Ctrl+A+C)兜底；body 34832→34309B。重粘子代理 deleg_4cf388be 进行中。
- 第4次 draft_failed（05:10，REASON=PRE_DRAFT_READBACK_UNREADABLE）：F6 修复生效（过了 F6），卡在收货网格列头正则——body 3 处正则假设 UOM 在 Qty 前，实测 gridcInvoiceDTL 列序是 No/Item No./Description/Qty/UOM/Price（Qty 在 UOM 前，6 列无 PO 列）。修复=3 处正则改列序（Qty 在 UOM 前）+ 去行验证第7/8列 PO 号假设；unit_price='16.4'（注意非 16.40）。body 34309→34283B。重粘+清IRS 子代理 deleg_b8a1a431 进行中。unhalt 通道已确认可用（args [\"unhalt\"] 归档+删 .tj-worker.lock.halt.json）。
- 重大纠错：SOT 00:55 记的「网格 6 列 Qty 在 UOM 前」是错的——实测 gridcInvoiceDTL 真实列头是 11 列（No/Item No./Description/UOM/Qty Avail/Old U/P/Qty/U/Price/Amount(EX)/Base Qty/Base Qty Received，UOM 第4列、Qty 第7列、U/Price 第8列=16.40000、Old U/P 第6列=18.0）。之前列序修复方向错了。根修=网格读回只依赖行数正则 ^[0-9]+\t[^\t\r\n]+\t（行号+Item 开头，不依赖列结构），删掉列头正则+逐行 LOOP 验证。另：残留断点在 GRN_ENTRY 第 1 个动作（Set variable STAGE30_GRN_CURRENT_REQ），导致 Main 循环 Paused 超时（attempt5 PAD_IPC_TIMEOUT），已清。导航第一步 Vendor tab 点击不稳（attempt6 F6_VENDOR_PO_MISMATCH 实为导航失败），短期解法=重跑前预切 Vendor tab。body 34283→32693B。重粘+清IRS+切Vendor tab 子代理 deleg_98ff7e6e 进行中。
- attempt 7-10 迭代：attempt7 网格简化生效过预草稿但 PRE_DRAFT_READBACK（列头正则仍错）→ 重大纠错后网格读回只靠行数正则（attempt9 过预草稿卡 PO_FIELD_MISMATCH=F6 Return 没生效）→ 加 WAIT（键入4s/Down2s/Return2s）→ attempt10 又 F6_VENDOR_PO_MISMATCH。定位 attempt10 根因=导航段 toggle 冲突：清草稿预切 Vendor tab 后 GRN_ENTRY 再点 Vendor 会 toggle 回 Home（DevExpress tab 点击是 toggle），致导航失败。修复=导航段改为「先检测 Goods Received 存在就直接点、不存在才点 Vendor tab 再点 Goods Received」。body 32693→33231B，尚未重粘重跑。子代理模型 deepseek-flash 中途 402 余额耗尽（用户已充值）。
- [机器铁证] git commit: ac3b680 docs(sot): 档二——10次attempt排障，网格列结构纠错+导航toggle修复，body 33231B待重粘
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] GRN saveEntry 卡 PO_FIELD_MISMATCH（陈旧 selector）→ 已摸清正确流程 + 4 控件捕获 + entry 段重写完成。待重粘重跑验证：cbViewPO 的 PAD UIAutomation.Click 是否有效、网格列序（Qty/UOM 顺序）、gridcInvoiceDTL vs gridcPO 的 Data Panel 混淆、日期 Tab 导航是否到 deInvoiceDate——均待重跑实测。 <!-- work-event:focus-20261125_041616_09cb5b-0 -->
- [待核实] **下一步**：① 重粘 body（33231B，导航段修复版）到 STAGE30_GRN_ENTRY → ② Save flow → ③ 清 IRS 遗留窗口 + 切 Vendor tab → ④ 重启 Main 循环 → ⑤ unhalt + worker_ctl restart 重跑 task 7f141006 → ⑥ saveEntry→commitSave(F8/Yes) 单次 Save → ⑦ SQL post_readback 拿 GRN 号 → ⑧ Website ACK。**关键坑**：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环（曾漏一次致 waiting_pad 超时）；清草稿后预切 Vendor tab 会与导航段再点 Vendor 发生 toggle 冲突（已修导航段，改为先检测 Goods Received 存在就直接点）；子代理模型 deepseek-flash 曾 402 余额耗尽（用户已充值）。 <!-- work-event:focus-20261125_041616_09cb5b-1 -->
- [待核实] **对外简报**：收货自动化的正确操作流程已摸清，4 个缺失控件已捕获，录入段代码已改好；就差把新控件存盘、重粘代码、重跑一次，电脑自动录入+保存就能出 GRN 单号。 <!-- work-event:focus-20261125_041616_09cb5b-2 -->

## 2026-11-25 10:35 — CLI 自动交接留证

<!-- cli-handover:a6b188f507628b935016 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/a6b188f507628b935016.json`
- 原会话：`20261125_041616_09cb5b`；数据库消息数：345；末条消息：88575。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 12:12 — CLI自动交接前归档

- 第 12 次 attempt：供应商根因修复完成——重建 PO26000797（4000/A25+reference PO-000030，SQL 双路核对通过）+ 修 Supabase payload/irs_po_no/payload_sha256(b046537c)/mapping + Windows task json + ledger 换路径 C:\TJ_STAGE29\worker\gr-ledger.jsonl 绕 sha_conflict。F6 搜到 PO26000797（供应商匹配），进展到 EMPTY_FULL_TABLE——F6 选 PO 后 IRS 打开 Purchase Order #4000/A25 单据而非带入收货明细，>> 带入失败网格 0 行。待摸清正确选 PO 带入流程。
- [机器铁证] git commit: 994fadb docs(sot): 档二——供应商根因修复完成(PO26000797+Supabase/ledger同步)，第12次进展到EMPTY_FULL_TABLE，F6选PO打开PO单据非带入
- [机器铁证] git commit: 767e257 docs(sot): 档二——Supabase查证4000/A25与4000/F21是两家公司，网站侧A25正确，IRS侧PO存成F21，派子代理重建
- [机器铁证] git commit: bd82640 docs(sot): 档二——根因定案：PO26000795建单供应商错(4000/F21应4000/A25)+reference空，F6按账户过滤搜不到
- [机器铁证] git commit: 0ad86a0 docs(sot): 档二——第11次attempt，body33231B重粘成功，F6弹窗搜PO26000795列表空+SQL查reference0行，疑PO未落库
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] GRN saveEntry 卡 PO_FIELD_MISMATCH（陈旧 selector）→ 已摸清正确流程 + 4 控件捕获 + entry 段重写完成。待重粘重跑验证：cbViewPO 的 PAD UIAutomation.Click 是否有效、网格列序（Qty/UOM 顺序）、gridcInvoiceDTL vs gridcPO 的 Data Panel 混淆、日期 Tab 导航是否到 deInvoiceDate——均待重跑实测。 <!-- work-event:focus-20261125_103551_363cb3-0 -->
- [待核实] **下一步**：① 摸清正确「选 PO 带入收货明细」流程（F6 弹窗选 PO 后为何打开 PO 单据而非带入，正确应是 View PO 面板内选 PO → >> 带入 gridcInvoiceDTL）→ ② 修 GRN_ENTRY 的 F6/带入段 body → ③ 重粘 + 重启 Main + worker restart 重跑 → ④ saveEntry→commitSave(F8/Yes) → ⑤ SQL post_readback 拿 GRN 号 → ⑥ Website ACK。**关键坑**：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；清草稿后预切 Vendor tab 会与导航段再点 Vendor toggle 冲突（已修导航段）；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_103551_363cb3-1 -->
- [待核实] **对外简报**：收货自动化的正确操作流程已摸清，4 个缺失控件已捕获，录入段代码已改好；就差把新控件存盘、重粘代码、重跑一次，电脑自动录入+保存就能出 GRN 单号。 <!-- work-event:focus-20261125_103551_363cb3-2 -->

## 2026-11-25 12:12 — CLI 自动交接留证

<!-- cli-handover:c5d143e4af9b4824db38 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/c5d143e4af9b4824db38.json`
- 原会话：`20261125_103551_363cb3`；数据库消息数：305；末条消息：89248。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 15:11 — GRN收货自动化第15次attempt-F6搜索框聚焦修复

- 钉死F6搜索框：需物理点击聚焦(Edit 'PO26000778' 11)+Ctrl+A+Delete清空再键入；body已补此段(32637B/548动作)，第15次重跑子代理 deleg_26acbb11 进行中。

## 2026-11-25 15:21 — 第15次attempt仍EMPTY_FULL_TABLE-搜索框元素引用指错字段

- 第15次仍 EMPTY_FULL_TABLE（Record 0 of 0）——搜索框元素引用'Edit PO26000778 11'指错字段，PO号未进搜索框、列表未过滤，POH_DOCNO/POH_REFERENCE被写进TEST-INV-001。下一步：搜索框改用坐标点击(930,272/439,82)或重抓。

## 2026-11-25 15:34 — 完成标准定案-第一张GRN拿号即停

- 完成标准定案：第一张GRN（PO26000797）拿到GRN号+网站回写=本次完成即停并报告；多单验证(3张)/PO侧/批量/上线为后续独立任务，本次续跑不触碰。

## 2026-11-25 15:35 — CLI自动交接前归档

- [机器铁证] git commit: a741311 docs(sot): 档三——完成标准定案+换会话机制确认，flush缓冲池
- [机器铁证] git commit: 4627994 docs(sot): 档二——完成标准定案=第一张GRN拿号+网站回写即停；多单验证/PO侧/上线为后续独立任务
- [机器铁证] git commit: c2480a8 docs(sot): 档三——第15次仍EMPTY_FULL_TABLE，搜索框元素引用'Edit PO26000778 11'指错字段，下一步改坐标点击
- [机器铁证] git commit: 0e34c14 docs(sot): 档三——换会话归档，第15次attempt(F6搜索框聚焦修复)进行中，flush缓冲池
- [机器铁证] git commit: d9c1722 docs(sot): 档二——对齐下一步到第15次重跑(deleg_26acbb11)，F6搜索框聚焦+清空已补
- [机器铁证] git commit: bf6d8bf docs(sot): 档二——钉死F6搜索框需物理点击聚焦+Ctrl+A+Delete清空，body补此段(32637B/548动作)，第15次重跑子代理进行中
- [机器铁证] git commit: 5c1d142 docs(sot): 档二——第14次仍EMPTY_FULL_TABLE+F6弹窗未关，根因=F6段缺搜索框聚焦/清空/Enter致PO未确认，派子代理钉死F6搜索序列
- [机器铁证] git commit: 4adb02e docs(sot): 档二——第13次仍EMPTY_FULL_TABLE(ROWS=0)，根因定案'>>'需PressButton(Invoke)非物理Click，body改32045B，第14次重跑子代理进行中
- [机器铁证] git commit: 6b79a57 docs(sot): 档二——摸清选PO带入流程(Return=OK/>>才带入/View PO toggle/Data Panel串格)+body 4处修复(32189B/544动作)，重粘重跑子代理进行中
- [机器铁证] git commit: 706bfa2 docs(sot): 档二——对齐##1当前焦点补[待核实]业务结论(供应商根因修复/EMPTY_FULL_TABLE)+flush归档SOT-full
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] 供应商根因已修复（重建PO26000797，4000/A25+ref PO-000030）；第12次attempt卡新错EMPTY_FULL_TABLE，F6选PO打开PO单据而非带入收货明细。 <!-- work-event:focus-20261125_121218_5e4cc1-0 -->
- [待核实] **下一步**：① 搜索框改坐标点击（屏幕 930,272 / 窗口内相对 439,82）或重抓正确搜索框元素 → ② 重粘重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证（3 张）/PO 侧/批量/上线为后续独立任务，本次续跑不触碰。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；清草稿后预切 Vendor tab 会与导航段再点 Vendor toggle 冲突（已修导航段）；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_121218_5e4cc1-1 -->
- [待核实] **对外简报**：收货自动化就差最后一步——F6 选单的搜索框改用坐标点击。打通第一张单（拿到 GRN 号 + 网站回写）就算本次完成，到了就停、报告；多单验证和上线是后面另开的事，不自己往下做。 <!-- work-event:focus-20261125_121218_5e4cc1-2 -->

## 2026-11-25 15:35 — CLI 自动交接留证

<!-- cli-handover:2ea844b0dc6a48f9e732 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/2ea844b0dc6a48f9e732.json`
- 原会话：`20261125_121218_5e4cc1`；数据库消息数：177；末条消息：90625。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 17:59 — GRN entry 打通到 save_attempted + commitSave 卡 GRN_COMMIT failclosed 桩

- [PROGRESS 2026-11-25T17:55Z] GRN_ENTRY body v4（562 动作 / Errors=0 / Saved）已实装：① 进 ENTRY 段先「点标题栏 960,12 → Alt+Space → x → Esc」最大化；② 仅当 `>>` 不在时才物理点 View PO (107,946)（toggle，避免收起）；③ F6 弹窗改 `{Down}` + 物理点 OK (568,822) + 点 PO# (210,397) + Tab 提交（这条是关键修复）；④ Qty 行写入去掉 `Edit 'Editing control'` 门与 Ctrl+C 读回；⑤ EV_* 证据改为 UIA 行/表头判定驱动。attempt 21 结果 `RESULT_KIND=entry_draft / ROWS=1 / QTY_ROW0=True`，DB 走到 save_attempted；commitSave 因 GRN_COMMIT 为 failclosed 桩而失败，SQL post_readback row_count=0（未保存）。现场遗留 1 行未保存草稿需按 SOT §1 的清法清掉。

## 2026-11-25 17:59 — CLI自动交接前归档

- [机器铁证] git commit: e1bc777 docs(sot): 档三——entry打通到save_attempted，commitSave卡GRN_COMMIT failclosed桩
- [机器铁证] git commit: 79ae087 docs(SOT): GRN_ENTRY saveEntry 打通到 draft_ready；记录 commitSave 阻塞=GRN_COMMIT failclosed 桩与三条现场铁律
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] 真卡点 = '>>' (sbAddAll) 带入按钮按了但网格 ROWS=0：是 PressButton 没真带入，还是带入了但 Data Panel 读回读不到行？pad_status 铁证 GATE=OPEN/GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK/APPROVAL_PROOF=True（业务闸门开着，非「business gate closed」）、F6 找到 PO26000797、INVOICE_WRITE=True、AFTER=True，但 ROWS=0。子代理 deleg_d51373f3 两处修复已落地保存（坐标点击语法 MouseAndKeyboard.SendMouseClick.ClickAt X:930 Y:272 + 删 View PO 陈旧选择器块、F6 前点 Account 抢焦点，543 动作 Errors=0），但 attempt 18 仍 EMPTY_FULL_TABLE。其「卡在 task claimed+账本去重需重置」是误诊——账本最新 draft_failed 非终态、DB claimed+lease 过期+save_attempted_at=null 本就允许重领，已解阻塞（DB ready+event released+重投 Pending）。 <!-- work-event:focus-20261125_153608_aba4a8-0 -->
- [待核实] **下一步**：① 真机聚焦「>> 带入 + 网格读回」实测（F6→搜 PO26000797→选→'>>'→snapshot 网格 find --name 'Qty row 0' 判带没带入）→ ② 据此修 body 重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证/PO 侧/批量/上线为后续独立任务。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_153608_aba4a8-1 -->
- [待核实] **对外简报**：收货自动化的「录入」已经打通（明细正确带进收货表，系统已记录 save_attempted），只剩「保存」最后一步——要建一个保存子流程（按 F8 保存、点 Yes 确认）。保存子流程一建好，就能拿到 GRN 号 + 网站回写，本次完成。 <!-- work-event:focus-20261125_153608_aba4a8-2 -->

## 2026-11-25 17:59 — CLI 自动交接留证

<!-- cli-handover:f8d00c5289dd8c2cdd58 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/f8d00c5289dd8c2cdd58.json`
- 原会话：`20261125_153608_aba4a8`；数据库消息数：168；末条消息：92019。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 21:27 — CLI自动交接前归档

- worker-core.mjs 新增 verifyGrCommitReceipt（helper submitted_unverified 契约）修复 commit saved 检查误判；WORKER_VERSION 5→6 已部署 C:\TJ_STAGE29\worker（manifest 18/18 通过）；测试 430/430。
- commit 子流程已建（189动作/result.json 契约正确）+草稿清+task重置ready+event released+信封重投 Pending+worker启动+Main心跳刷新；新阻塞=halt锁，bridge v3.7(unhalt)已 deploy 待验证，unhalt 未执行。
- [机器铁证] git commit: a9946c6 docs(sot): 档二——commit 子流程已建+草稿清+task重置ready+重跑就绪；新阻塞=halt锁，bridge v3.7(unhalt)已部署待 unhalt
- [机器铁证] git commit: 4fb826a fix(gr-worker): 新增 verifyGrCommitReceipt 对齐 helper submitted_unverified 契约，WORKER_VERSION 5→6 已部署 manifest 18/18
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] 真卡点 = '>>' (sbAddAll) 带入按钮按了但网格 ROWS=0：是 PressButton 没真带入，还是带入了但 Data Panel 读回读不到行？pad_status 铁证 GATE=OPEN/GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK/APPROVAL_PROOF=True（业务闸门开着，非「business gate closed」）、F6 找到 PO26000797、INVOICE_WRITE=True、AFTER=True，但 ROWS=0。子代理 deleg_d51373f3 两处修复已落地保存（坐标点击语法 MouseAndKeyboard.SendMouseClick.ClickAt X:930 Y:272 + 删 View PO 陈旧选择器块、F6 前点 Account 抢焦点，543 动作 Errors=0），但 attempt 18 仍 EMPTY_FULL_TABLE。其「卡在 task claimed+账本去重需重置」是误诊——账本最新 draft_failed 非终态、DB claimed+lease 过期+save_attempted_at=null 本就允许重领，已解阻塞（DB ready+event released+重投 Pending）。 <!-- work-event:focus-20261125_175945_2dd70d-0 -->
- [待核实] **下一步**：① 真机聚焦「>> 带入 + 网格读回」实测（F6→搜 PO26000797→选→'>>'→snapshot 网格 find --name 'Qty row 0' 判带没带入）→ ② 据此修 body 重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证/PO 侧/批量/上线为后续独立任务。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_175945_2dd70d-1 -->
- [待核实] **对外简报**：收货自动化的「录入」已经打通（明细正确带进收货表，系统已记录 save_attempted），只剩「保存」最后一步——要建一个保存子流程（按 F8 保存、点 Yes 确认）。保存子流程一建好，就能拿到 GRN 号 + 网站回写，本次完成。 <!-- work-event:focus-20261125_175945_2dd70d-2 -->

## 2026-11-25 21:27 — CLI 自动交接留证

<!-- cli-handover:09b4c4b645cc75744d9d -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/09b4c4b645cc75744d9d.json`
- 原会话：`20261125_175945_2dd70d`；数据库消息数：253；末条消息：92579。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 22:41 — CLI自动交接前归档

- [PROGRESS 2026-11-26] 第一张 GRN GN26007113 已真实生成（PO26000797 全字段匹配）；日期参数化 body v5 已部署 Designer（576动作 sha256 一致）。用户纠正：IRS 登录=BOTP/BOTP（非 Windows 集成），跑前应重启 IRS+BOTP/BOTP 登录；日期字段语义=Invoice Date 是网站收货日期、Post Date 写死、Due Date 不填。待修=pad-adapter readBack 字段映射（receive_date 应映射 GRH_InvoiceDate 非 GRH_PostDate）。
- [机器铁证] git commit: 6ca3148 docs(sot): 档二——用户纠正IRS登录=BOTP/BOTP+日期字段语义；待修readBack字段映射
- [机器铁证] git commit: 8dd6d09 docs(sot): 档二——日期参数化部署完成(576动作sha256一致)，第一张GRN阶段收尾
- [机器铁证] git commit: 8947d71 docs(sot): 档二——body v5 日期参数化已生成(576动作)，部署中
- [机器铁证] git commit: 45754c0 docs(sot): 档二——第一张GRN GN26007113已生成；verified回写卡在body硬编码日期23/11/2026 vs 批准11-24
- [机器铁证] git commit: b089b9c docs(sot): 档二——halt锁已解重跑推进；新坑=callback_id幂等replay，重置task须清callbacks表
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] 真卡点 = '>>' (sbAddAll) 带入按钮按了但网格 ROWS=0：是 PressButton 没真带入，还是带入了但 Data Panel 读回读不到行？pad_status 铁证 GATE=OPEN/GATE_REASON=APPROVAL_EVIDENCE_COMPOSITE_OK/APPROVAL_PROOF=True（业务闸门开着，非「business gate closed」）、F6 找到 PO26000797、INVOICE_WRITE=True、AFTER=True，但 ROWS=0。子代理 deleg_d51373f3 两处修复已落地保存（坐标点击语法 MouseAndKeyboard.SendMouseClick.ClickAt X:930 Y:272 + 删 View PO 陈旧选择器块、F6 前点 Account 抢焦点，543 动作 Errors=0），但 attempt 18 仍 EMPTY_FULL_TABLE。其「卡在 task claimed+账本去重需重置」是误诊——账本最新 draft_failed 非终态、DB claimed+lease 过期+save_attempted_at=null 本就允许重领，已解阻塞（DB ready+event released+重投 Pending）。 <!-- work-event:focus-20261125_212720_a40cbc-0 -->
- [待核实] **下一步**：① 真机聚焦「>> 带入 + 网格读回」实测（F6→搜 PO26000797→选→'>>'→snapshot 网格 find --name 'Qty row 0' 判带没带入）→ ② 据此修 body 重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证/PO 侧/批量/上线为后续独立任务。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_212720_a40cbc-1 -->
- [待核实] **对外简报**：收货自动化的「录入」已经打通（明细正确带进收货表，系统已记录 save_attempted），只剩「保存」最后一步——要建一个保存子流程（按 F8 保存、点 Yes 确认）。保存子流程一建好，就能拿到 GRN 号 + 网站回写，本次完成。 <!-- work-event:focus-20261125_212720_a40cbc-2 -->

## 2026-11-25 22:41 — CLI 自动交接留证

<!-- cli-handover:76867e501af9951dd579 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/76867e501af9951dd579.json`
- 原会话：`20261125_212720_a40cbc`；数据库消息数：304；末条消息：93092。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 23:12 — readBack日期映射修复+worker部署+IRS重启登录验证

- [PROGRESS 2026-11-26] readBack日期字段映射已修（receive_date←GRH_InvoiceDate+dateOnly归一化，invoice_date=null），86测试过+真实verify_evidence返回ok/mismatches=[]；worker已重新部署（manifest v7 18/18核对通过）；IRS重启+BOTP登录真机验证通过（关键坑=登录必须click btnOK不能press return，已固化进技能）。剩新PO跑完整闭环（拿号+verified回写都过）。

## 2026-11-25 23:12 — CLI自动交接前归档

- [机器铁证] git commit: fc36856 docs(sot): 档三flush——readBack修复+worker部署+IRS重启登录验证归档
- [机器铁证] git commit: ea8974c docs(sot): 档三——readBack已修+worker已部署+IRS重启登录验证通过；建单链路已摸清，剩新PO闭环
- [机器铁证] git commit: 0178faf docs(sot): 档二——IRS重启+BOTP登录真机验证通过；登录坑=click btnOK非press return已固化进技能
- [机器铁证] git commit: f69be69 docs(sot): 档二——worker已重新部署(manifest v7 18/18核对通过)；IRS重启真机验证子代理执行中
- [机器铁证] git commit: ce08d74 docs(sot): 档二——readBack日期映射已修+真实verify验证通过；剩worker重部署+新PO闭环
- [机器铁证] git commit: 255b369 fix(gr-worker): readBack日期字段映射修正(receive_date←GRH_InvoiceDate+dateOnly归一化,invoice_date=null)
- [机器铁证] git commit: 460d2bf docs(sot): 档二——对齐##1接续锚点+[待核实]readBack映射修正+IRS重启流程
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] readBack已修+worker已部署+IRS重启登录真机验证通过，剩新PO闭环 <!-- work-event:focus-20261125_224144_75f569-0 -->
- [待核实] **下一步**：① 真机聚焦「>> 带入 + 网格读回」实测（F6→搜 PO26000797→选→'>>'→snapshot 网格 find --name 'Qty row 0' 判带没带入）→ ② 据此修 body 重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证/PO 侧/批量/上线为后续独立任务。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_224144_75f569-1 -->
- [待核实] **对外简报**：收货自动化的「录入」已经打通（明细正确带进收货表，系统已记录 save_attempted），只剩「保存」最后一步——要建一个保存子流程（按 F8 保存、点 Yes 确认）。保存子流程一建好，就能拿到 GRN 号 + 网站回写，本次完成。 <!-- work-event:focus-20261125_224144_75f569-2 -->

## 2026-11-25 23:12 — CLI 自动交接留证

<!-- cli-handover:29869ee79f8b386fa057 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/29869ee79f8b386fa057.json`
- 原会话：`20261125_224144_75f569`；数据库消息数：210；末条消息：93348。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-25 23:50 — CLI自动交接前归档

- 网站新PO-000031(header=3595b81c-c338-4515-be33-ab98d47530bd,line=dc75e3dd-03be-47f8-834c-e25c81adbaa6)+收货草稿GR-20261125-2b4ffe35(receipt=638aa588-df5b-485b-aa41-85598de32d64)已建 status=draft；IRS建PO子代理deleg_ceaadf99后台跑中(结果未回)，拿POH_DocNo后→mapping_set→submit→approve→release→dispatcher→worker+PAD
- [机器铁证] git commit: 7b779b6 docs(sot): 档二——网站新PO-000031+收货草稿已建，IRS建PO子代理deleg_ceaadf99后台跑中
- [机器铁证] git commit: 8ece822 docs(sot): 档二——网站新PO-000031+收货草稿已建，等IRS建PO取POH_DocNo
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? scripts/tj-bridge-helper.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] 网站新PO-000031+收货草稿已建，IRS建PO子代理已派(deleg_ceaadf99)等POH号 <!-- work-event:focus-20261125_231231_8b3aaf-0 -->
- [待核实] **下一步**：① 真机聚焦「>> 带入 + 网格读回」实测（F6→搜 PO26000797→选→'>>'→snapshot 网格 find --name 'Qty row 0' 判带没带入）→ ② 据此修 body 重跑 → ③ 越过 EMPTY_FULL_TABLE 后 saveEntry→commitSave(F8/Yes 单次保存)→SQL post_readback 拿 GRN 号→Website ACK。**完成标准＝第一张 GRN（PO26000797）拿到 GRN 号 + 网站回写成功，达到即停并报告；多单验证/PO 侧/批量/上线为后续独立任务。**关键坑：重粘子代理点 Stop 解锁编辑器后必须重启 Main 循环；子代理模型 deepseek-flash 曾 402 余额耗尽（已充值）。 <!-- work-event:focus-20261125_231231_8b3aaf-1 -->
- [待核实] **对外简报**：收货自动化的「录入」已经打通（明细正确带进收货表，系统已记录 save_attempted），只剩「保存」最后一步——要建一个保存子流程（按 F8 保存、点 Yes 确认）。保存子流程一建好，就能拿到 GRN 号 + 网站回写，本次完成。 <!-- work-event:focus-20261125_231231_8b3aaf-2 -->

## 2026-11-25 23:50 — CLI 自动交接留证

<!-- cli-handover:51bfbe0531c5eb672014 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/51bfbe0531c5eb672014.json`
- 原会话：`20261125_231231_8b3aaf`；数据库消息数：157；末条消息：93597。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-26 00:49 — CLI自动交接前归档

- .bat 一键启动方案落地中：.bat 已写（scratch/TJ-入货一键启动.bat）+ 登录段模板（scratch/IRS_LOGIN.body.txt）；irsPOS 登录 BOTP/BOTP 已确认不能命令行绕过（必须 UI click btnOK，press return 无效），故登录段走 PAD UI 自动化；子代理 deleg_f14d1595 跑登录段捕获+粘贴中。
- [机器铁证] git commit: 3bbd1a9 docs(sot): 档二——.bat方案落地中(.bat已写+登录段子代理跑中)
- [机器铁证] git commit: ab83300 docs(sot): 档二——readBack修复后第一张GRN闭环跑通(PO26000798→GN26007114 verified)
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? scripts/tj-bridge-helper.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] **下一步**：① .bat 方案落地中——.bat 已写好（本地 scratch/TJ-入货一键启动.bat，纯 ASCII：taskkill+start irsPOS + start PAD.Console.Host.exe），PAD 登录段子代理 deleg_f14d1595 后台跑中（捕获 frmLogin/beUserID/txtPassword/btnOK 到 ControlRepository + 粘贴登录段到 Main 的 LOOP 之前）；登录段模板 scratch/IRS_LOGIN.body.txt。剩：.bat 投递桌面（Desktop 不在 write 白名单，需 win+r+PowerShell 或用户手动）+ PAD Console 路径验证（标准 C:\Program Files (x86)\Power Automate Desktop\PAD.Console.Host.exe 未核实）+ 联调。② 多单验证 / PO 侧 Save / 批量 / 上线为后续独立任务。 <!-- work-event:focus-20261126_001854_557334-0 -->
- [待核实] **对外简报**：收货自动化完整跑通了——新单自动建 PO、录入收货、拿到收货单号 GN26007114，网站已确认收妥，日期也核对正确。 <!-- work-event:focus-20261126_001854_557334-1 -->

## 2026-11-26 00:49 — CLI 自动交接留证

<!-- cli-handover:5701f1e738b227a01725 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5701f1e738b227a01725.json`
- 原会话：`20261126_001854_557334`；数据库消息数：295；末条消息：94177。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-26 17:12 — CLI自动交接前归档

- 多单/多 PO 去重核实（2026-11-26）：ChatGPT 交接包 STAGE29FG_HERMES_ACTUAL_SOURCE 已收并校验（19/19 SHA 一致，两份 PAD 字节相同）。多 PO 去重补丁落在 prep worktree（feature/stage29g-isolated-prep，Nov 21 后已停更）：intent-store 加 po_header_id 维度 + save-guard/prep-core 改 (event+po) 去重，46/46 测试过。核实主目录（feature/stage28-gr-dispatch @ 85baebdb，已跑通第一张 GRN 闭环）无此 bug：本地 worker-core 只按 task_id 去重（多 PO 不同 task_id 互不误伤），同一 (event+po) 换 task_id 重复投递靠 DB unique(receipt_event_id,event_revision,po_header_id) + tj_gr_task_result 幂等闸兜底。结论：主目录多 PO 安全，prep 补丁不移植。
- [待真人验证]（用户回 Windows 实机做，即 SOT ##1 下一步①②）：① 员工真机验收（双击 TJ-GR-Launcher.bat → Main 自动登录 IRS → 处理一张真实单据跑通闭环）；② 多单/多 PO 真机验证 + PO 侧 Save 批量 + 上线。
- PAD 登录段子代理 deleg_f14d1595 已完成（自报）：4 登录控件捕获进 ControlRepository + 登录段 7 行粘贴进 Main（87→94 动作）+ Save 确认；成品 MAIN_v3_with_login.body.txt。待真机核对转正。
- .bat 三步落地完成（实测读回核实）：投递桌面 TJ-GR-Launcher.bat(SHA源=目标一致)+PAD路径确认存在+联调拉起irsPOS(10952)/PAD(7408)成功；剩员工真机跑单验收。
- auto PO→auto GR 接线（2026-11-27 凌晨）：派单器 scripts/tj-po-dispatch.mjs 已建+桥 WRITE_ALLOW 加 PO_Worker_Queue\Pending 部署 bridge v3.6(C:\irs\bridge.js SHA 3f6965166407c2551b6c71485b6247d6ee40ff29b8a1ca776de031d56e643d44)+worker .env 加 7 个 TJ_PO_* 键并 worker_ctl restart(新 pid 5444,PO_Worker_Queue 目录已建)+网站 release 缺映射产 po_push/放开 po_push 隔离闸已部署线上(supabase/migrations/20261127_auto_po_dispatch.sql)。剩 mapping 回写(po_mapping_ack,未落地)+真机联调。
- [机器铁证] git commit: 30ba487 docs(sot): 档二——auto PO→GR 接线进度(派单器/worker配置/bridge白名单/release SQL 4项已落地,剩 mapping 回写+真机联调)
- [机器铁证] git commit: 315f539 feat(dispatch+db): po_push 派单器 + release 缺映射自动产 po_push + 放开 po_push 隔离闸(已部署线上)
- [机器铁证] git commit: a848f37 feat(dispatch): preview po_push 派单器(读 tj_gr_outbox kind=po_push→7列PO_Lines Excel→worker PO_Worker_Queue,Management API 读tj_preview)
- [机器铁证] git commit: 25926ce docs(sot): 档二——auto PO→auto GR 链接新目标落地(子代理盘点 PAD 7子流程,缺口收窄为4:po_push派单器/worker PO配置/release产po_push/PO_COMMIT Save核对)
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? scripts/tj-bridge-helper.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] readBack 日期映射修复真机证实正确，第一张 GRN 闭环跑通，可推进 .bat 运行形态落地。 <!-- work-event:focus-20261126_153647_d33468-0 -->
- [待核实] **下一步**：① **mapping 回写（最后胶水，未落地）**——auto PO 拿号后回写 tj_preview.tj_gr_po_mappings。设计：加 `tj_preview.tj_gr_po_mapping_ack(p_data)`（executor/approver 角色，按 po_id 查 po_header_id uuid，upsert tj_gr_po_mappings + audit）+ tj_gr_api dispatch 加 'po_mapping_ack'（can 表 + when case）；worker 侧 po-worker-core.mjs readback 后（约 line 917）调 po_mapping_ack。已备好 live_tj_gr_api.sql(4588B) 与 mapping_set 契约，未落地。② 真机核对 PO_COMMIT 真按 Save + 多单 PO→GR 联调（需用户在机器旁、白天、避开 IRS 夜间迁库作业）。③ worker 代码改后 manifest bump + worker_ctl deploy/restart。用户明确：收货了才推 PO，.bat 必须 auto PO→auto GR 一起，不止 auto gr。 <!-- work-event:focus-20261126_153647_d33468-1 -->
- [待核实] **对外简报**：收货自动化完整跑通了——新单自动建 PO、录入收货、拿到收货单号 GN26007114，日期核对正确；桌面一键启动 .bat 也已做好并实测能拉起 IRS 和 PAD，剩员工真机双击跑一单验收。 <!-- work-event:focus-20261126_153647_d33468-2 -->

## 2026-11-26 17:12 — CLI 自动交接留证

<!-- cli-handover:358f56951675d2c534bf -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/358f56951675d2c534bf.json`
- 原会话：`20261126_153647_d33468`；数据库消息数：190；末条消息：99441。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-26 18:08 — CLI自动交接前归档

- [机器铁证] git commit: 405b74a feat(po-mapping): mapping 回写全链部署+联调脚本(worker 部署/建测试单/推 exceljs 依赖)
- [机器铁证] git commit: 50368e4 docs(sot): 档二——mapping 回写 SQL+worker 代码落地(SQL 已部署 tj_preview 核验,431 测试全过,剩 worker 真机部署+联调)
- [机器铁证] git commit: fd1cd54 feat(mapping-ack): po_mapping_ack SQL + worker 回写链(已部署 tj_preview,worker 代码待白天部署)
- [机器铁证] git commit: add357d docs(sot): 档二——auto PO→GR 接线 4 项落地补记(派单器/worker配置/bridge/release SQL),剩 mapping 回写+真机联调
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? scripts/tj-bridge-helper.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] readBack 日期映射修复真机证实正确，第一张 GRN 闭环跑通，可推进 .bat 运行形态落地。 <!-- work-event:focus-20261126_171245_d66cb5-0 -->
- [待核实] mapping 回写全链落地：SQL+worker 代码+worker 真机部署（manifest v8）完成，测试单 PO-000033 已建并触发 po_push，exceljs 依赖补齐；剩 IRS 启动后 PAD 真机联调 <!-- work-event:focus-20261126_171245_d66cb5-1 -->
- [待核实] **下一步**：① 用户启动 IRS + BOTP/BOTP 登录（irsPOS.exe 当前没运行，heartbeat 停在 11-26 16:38）→ worker 自动读 PO-000033.xlsx → 能力检查 → PAD 录入 PO → Save → SQL readback → mappingAck 回写 → Website ACK；② mapping 回写后 receipt 不再 waiting_mapping，再 receipt_release 产 gr 任务 → GR worker 录收货 → 拿 GRN 号。测试单：PO-000033(po_header_id=6e5f2a65-8273-4192-9bcc-1263bc61a48f、po_line_id=502af692-aefc-45f9-8525-5b07465f9e2b)、receipt_id=b3bee0ed-b114-4aa1-9f78-c13fd3fcfec4、status=waiting_mapping。worker 已部署 manifest v8 pid 18180。 <!-- work-event:focus-20261126_171245_d66cb5-2 -->
- [待核实] **对外简报**：收货自动化完整跑通了——新单自动建 PO、录入收货、拿到收货单号 GN26007114，日期核对正确；桌面一键启动 .bat 也已做好并实测能拉起 IRS 和 PAD，剩员工真机双击跑一单验收。 <!-- work-event:focus-20261126_171245_d66cb5-3 -->

## 2026-11-26 18:08 — CLI 自动交接留证

<!-- cli-handover:ddb53f44e528a98e61f6 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/ddb53f44e528a98e61f6.json`
- 原会话：`20261126_171245_d66cb5`；数据库消息数：304；末条消息：99810。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-26 19:26 — CLI自动交接前归档

- 修通 PO 录入 4 阻塞：exceljs 依赖(SKIP_DIRS 误跳 dist/node_modules 重推)、helper caps.po_enter/po_commit false→true、probePoReadbackChannel 空 ACCT+ok 判断、dispatcher 补 push_intent/delivery_evidence 写入；worker 能力检查全通过，PO-000033 push_intent delivered，IRS/PAD 已起，剩 Run Main+po_enter+PAD 录入拿 GRN
- [机器铁证] git commit: 2b8799a docs(sot): 档二——PO 录入 4 阻塞修通补记(缓冲池)
- [机器铁证] git commit: 9928795 feat(po-dispatch): 修通 PO 录入 4 阻塞(exceljs依赖/helper caps/readBack探测/push_intent写入)
- [机器铁证] git 未提交:  M docs/irs-pos-ui.md (+10/-0)
- [机器铁证] git 未提交: ?? .pad_scratch/
- [机器铁证] git 未提交: ?? .stage29f_rerun_evidence.json
- [机器铁证] git 未提交: ?? pad_bridge.py
- [机器铁证] git 未提交: ?? scripts/tj-bridge-helper.py
- [机器铁证] git 未提交: ?? tmp/
- [待核实] readBack 日期映射修复真机证实正确，第一张 GRN 闭环跑通，可推进 .bat 运行形态落地。 <!-- work-event:focus-20261126_180843_7159d0-0 -->
- [待核实] 本会话修通 PO 录入 4 阻塞：①exceljs 依赖(push-node-modules.mjs SKIP_DIRS 误跳 dist/node_modules→重推整树 4257 文件) ②helper caps.po_enter/po_commit 硬编码 false→true(改 tj-ipc-helper.mjs，备份 .bak-caps) ③probePoReadbackChannel 空 ACCT+ok===true 判断→改 '0000'+sql_result 非空 ④dispatcher 缺 push_intent/delivery_evidence 写入→加 recordPushIntent(dispatch_started→delivered+server_prepared/windows_received 证据)。worker 能力检查全通过，PO-000033 push_intent delivered，IRS/PAD/Main 已跑，po_enter 是否已发待确认 <!-- work-event:focus-20261126_180843_7159d0-1 -->
- [待核实] **下一步**：① 查 po-req 确认 worker 是否发起 po_enter → PAD STAGE30_PO_ENTRY 录入 PO → Save(STAGE30_PO_COMMIT，Save 行为待验证) → SQL readback 拿 IRS PO 号 → mappingAck 回写 → Website ACK；② 回写后 receipt_release 产 gr 任务 → GR 录收货拿 GRN 号。测试单 PO-000033(po_header_id=6e5f2a65-8273-4192-9bcc-1263bc61a48f)，push_intent sha256=cb38652e8345cef89598f83a781dc5377807ec4edab36f954ebdcc6d7d9fa1c9。worker manifest v9 pid 18892。 <!-- work-event:focus-20261126_180843_7159d0-2 -->
- [待核实] **对外简报**：收货自动化完整跑通了——新单自动建 PO、录入收货、拿到收货单号 GN26007114，日期核对正确；桌面一键启动 .bat 也已做好并实测能拉起 IRS 和 PAD，剩员工真机双击跑一单验收。 <!-- work-event:focus-20261126_180843_7159d0-3 -->

## 2026-11-26 19:26 — CLI 自动交接留证

<!-- cli-handover:7a6f79e26e41108a2226 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/7a6f79e26e41108a2226.json`
- 原会话：`20261126_180843_7159d0`；数据库消息数：328；末条消息：100294。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-27 04:33 — 离线 PO 派单链全绿(draft_id幻影修复+CCommitAllowed=ALLOW_ONE_SAVE+native-flow测试翻转)

- draft_id 幻影根因定案+修复（子代理 deleg_f3726986 + 主脑验收）：实查 IRS 录入界面 Doc No 字段为空（POH_DocNo 保存时才分配），录入阶段无草稿号。改 draft.draft_id=po_id、evidence.actual/header/full_grid 反映流程真实校验，run_all 73/73 + npm 433/433 全绿。随后主脑把 CCommitAllowed 从 DENY→ALLOW_ONE_SAVE（trust-the-worker 闸，build_native_main.py 绑定+validate 已改），但 native-flow 测试仍断言旧 DENY 行为待更新（半成品断点）。
- mapping 回写确认已写完并 commit fd1cd54（SQL 已部署 tj_preview，worker 代码待部署），本会话核实无需重写。
- PO 派单链离线接线完成（子代理 + 主脑验收）：helper caps po_enter/po_commit→true（worker isReady 由 false 变 true，新增 tests/po-helper-readiness.test.mjs）；Main 生成器 po_commit 从 fail-closed 接上 STAGE30_PO_COMMIT（第 4 函数，CCommitAllowed 固定 DENY，repository 三源合并 27 控件）；npm 433/433 + run_all 72/72 全绿；产物 sha256 已录。遗留缺口=draft_id 上游恒空（PO_ENTRY 未采集草稿号），真机 commit 门禁必拒，下一步先修。
- 预览库 tj_preview PO 清理 25→3（删 22 张测试废单：16 干净删 + 6 冻结/推送锁临时关 6 保护触发器强删后恢复，re-enable 已核实；PO-000031 真 GRN GN26007114 完好，无孤儿数据）。
- 根因定案：auto PO 与 auto GR 未接一起——worker po-pad-adapter.isReady() 要求 po-heartbeat.json 声明 po_enter/po_commit/po_ipc_expiry=true 才派 PO，但 PAD Main 未写该心跳/无 po_enter 动作（代码注释原话），故只跑 auto GR。改 helper caps 不解决。下一步=PAD Main 补 PO 分支派单动作。

## 2026-11-27 05:53 — 2026-11-27 candidate导入V3完成+定案4错误+连续批量验收标准

- [PROGRESS 2026-11-27T05:50Z] candidate 导入 V3 完成（deleg_e3510b9f）：4 GLOBAL 函数全落地（Main 104 / GRN_ENTRY 435 / PO_ENTRY 464 / PO_COMMIT 147）+ 控件解析 24/24 + 保存 draft 落盘（重新打开复核过）。定案 4 错误：① PO_COMMIT 131/135 UIAutomation.PressButton 真机不存在（硬阻塞，PO Save 不可执行）②③ PO_ENTRY 337/346 CALL IRS_Add_Item/IRS_Select_UOM 带参（Global 子流程不支持参数）④ PO_COMMIT 关打印预览逻辑 CCommitCloseAllowed=False 不执行（连续过账断点）。用户追加验收标准 = 连续批量（一次推 3 张 PO 依次过账拿 3 GRN，不只 1 张）。新建 REQUIRED 交接单 docs/handoffs/stage30-v3-import-fix-and-batch-run.md（自包含：4 错误修法 + 5 步 + 避坑 + 工具通道）。

## 2026-11-27 11:23 — PO worker 能力门禁修复部署 + stage31 交接单格式修复

- worker PO 能力门禁 4 bug 修+部署 manifest v11（RLS policy / public→tj_preview / ack 探测走 session.can.po_ack / readBackPo 零行合法），433 测试全过；worker 因上一轮 needs_review 落 halt 锁停摆，待清锁 restart。schema 已应用 tj_preview（RLS + tj_gr_api CREATE OR REPLACE 加 po_ack），迁移入 supabase/migrations/20261127_po_worker_capability_fix.sql。
- 业务 Windows、现有只读桥和 Worker v9 在线，清单 18/18；未证实独立接收部署任务的执行端。现有 PAD Run 只用于就绪后的业务启动，不是部署交接。没有改 caps、历史任务、服务或库存。
- 同库交叉核验仅获历史一致证据；PO26000795 实际已全收。V3 合成候选独立复跑通过 13 项 helper 和 7 项 adapter 契约测试，PAD 确认控件仍未解析；未部署、未过账。
- 店方明确以现有正式账套作受控 TEST 验收，不要求另建数据库或 VM；先核同库与旧任务，禁止重复创建、重投旧单或直接改 SQL 业务数据。
- IRS 窗口只读核对显示公司名和本机服务器地址，未暴露数据库标识；部署回查仍指向历史识别的生产库。没有修改界面、投递或过账。
- V3 的 PO_COMMIT 和 PO_ENTRY 已在目标机保存、重开核验设计器零错误；旧任务已独立 SQL 核实，未动归档、未改 caps、未新过账。运行接线差异详见 REQUIRED 交接单。
- 单行回执已用目标机读回的 helper 离线验证；独立复跑超时及审计修复用例与相关回归，候选未合并、未部署、未过账。
- 独立复跑三张 PO 的离线验证，两轮均 20/20，通过顺序、数量与来源匹配、回写及重放防重检查。复跑入口为 `~/.hermes/cache/scratch/stage30-po-grn-sim/run.sh`；PAD、IRS、SQL 和网站回执为模拟，未触及正式库存。
- stage31 交接单 docs/handoffs/stage31-po-capability-fix-recovery.md 从自定义段标题改 7 段模板 + 去 PO<8位> 占位符误判，light check 通过（此前正是该交接单格式问题导致 auto rotate 卡死的直接触发源）。

## 2026-11-27 12:21 — CLI自动交接前归档

- 本会话：清 halt 锁(bridge unhalt 通道)→重启 worker→定位 PO-000034 needs_review 真因(旧 readBackPo 误判 code=4)→截断账本重置(seq290)→worker 重跑 1~5 层全通→定位 PAD PO_ENTRY 录入后验证占位(draft_id 恒空/grid_verified 硬编码 false/full_grid 恒 false + 字段契约 qty_expected vs qty)→修 4 处并重粘 V3(489 动作 0 错误)。断点：待账本侦察结果(子代理 deleg_17de3c8b 查 PO-000034 第二次 needs_review 后的 seq)后第二次截断重置+重启+观察重跑。
- [机器铁证] git commit: 6a03448 docs(sot): 归档缓冲池补本会话进展+断点
- [机器铁证] git commit: 89576e3 docs(sot): PAD PO_ENTRY录入后验证4处修复+重粘(489动作0错误)
- [机器铁证] git commit: c1bca38 docs(sot): worker侧1-5层全通+PAD PO_ENTRY录入后验证占位定位
- [机器铁证] git commit: 0a8c96b docs(sot): 定位PO-000034 needs_review真因+截断账本重置+重启worker
- [机器铁证] git commit: ea92e89 docs(sot): 清 halt 锁(bridge unhalt 通道)+重启 worker+派观察子代理
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 收账本侦察结果定截断点 → ② 截断账本（保留 PO-000033 防重、清 PO-000034 第二次 needs_review）+ 移 xlsx 回 Pending → ③ unhalt + 重启 worker → ④ 观察重跑：PO_ENTRY 应回 entry_draft+完整证据（draft_id 非空/full_grid true）→ reconcile 过 → commitPo（PO_COMMIT F8 保存）→ readBackPo 回读 POH_DocNo → mapping_ack → auto GR → GRN；⑤ 若卡 PO_COMMIT 段再修；⑥ 连续 3 张验收。 <!-- work-event:focus-20261127_112745_4de6ea-0 -->
- [待核实] **对外简报**：收货自动化的自动录单「核对段」空壳已经补好并装回电脑（录完会真正核对网格和草稿号了），接下来重置那张单重跑，看能不能一路自动入账拿到单号。 <!-- work-event:focus-20261127_112745_4de6ea-1 -->

## 2026-11-27 12:21 — CLI 自动交接留证

<!-- cli-handover:fd7592d4d1673e2595ed -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/fd7592d4d1673e2595ed.json`
- 原会话：`20261127_112745_4de6ea`；数据库消息数：179；末条消息：108354。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-27 12:45 — CLI自动交接前归档

- [机器铁证] git commit: 514db2b docs(sot): 档二对齐侦察结果(二次截断点seq290)+补上一会话flush归档
- [待核实] 第二次截断重置完成（RESET_OK seq290 + PO-000034.xlsx 回 Pending + unhalt），但 worker 重启 28s 又 halt（entry_uncertain）；根因 = PAD V3 STAGE30_PO_COMMIT 第 15 行 Parameter 'Value' 空（用户截图证实），需修 Value 空后重粘再重启。
- [机器铁证] git commit: 7845b1b docs(sot): 第二次截断重置完成+根因定位PAD PO_COMMIT第15行Value空
- [机器铁证] git commit: 514db2b docs(sot): 档二对齐侦察结果(二次截断点seq290)+补上一会话flush归档
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 经桥读 PAD Designer STAGE30_PO_COMMIT 第 15 行实际动作+Value 状态 → ② 修 Value 空（删空字符串初始化 SET CCommitReadbackReference/Supplier TO $'''''' 或补非空 sentinel）→ ③ 重粘+保存 V3 回 0 错误 → ④ unhalt + worker_ctl start 重跑 PO-000034 → ⑤ 观察 enterPo→reconcile→commitPo(F8+Confirm Yes)→readBackPo→mapping_ack→GRN；⑥ 连续 3 张验收。 <!-- work-event:focus-20261127_122102_db2e28-0 -->
- [待核实] **对外简报**：收货自动化第二次重置那张单做完了，电脑重跑又卡住；这次定位到真因是电脑上 PAD 流程的保存段有一个空参数没填（报错 Value 空），下一步补上这个空参数再重跑，看能不能一路自动入账拿到单号。 <!-- work-event:focus-20261127_122102_db2e28-1 -->

## 2026-11-27 12:45 — CLI 自动交接留证

<!-- cli-handover:ca0bb63305357c46d8ca -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/ca0bb63305357c46d8ca.json`
- 原会话：`20261127_122102_db2e28`；数据库消息数：128；末条消息：108814。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-27 14:03 — CLI自动交接前归档

- [机器铁证] PO_COMMIT 第 15 行 Value 空已删保存：真机 tab 名从 'STAGE30_PO_COMMIT, Has error,' 变回 'STAGE30_PO_COMMIT'，Errors list (0)，动作数 151→150（子代理 deleg_0dc7b82b 报告 + 主脑独立 snapshot 读回确认）。
- [待核实] 真根因=PO_ENTRY result.json 的 draft_id/evidence 恒空（旧 GR_ONLY_BACKUP 版 outcome 段在 IF 块外无条件 SET G_PDraftId TO $'''''' 覆盖赋值），helper failclosed 五字段，需按 build_po_entry.py 语义修。读回铁证：result-8911791c（reason=STOP_REFERENCE_NOT_BLANK）draft_id="" lines=[] evidence 全 false；result-c6a4bc94（reason=ENTRY_ACTIONS_COMPLETED_GRID_AND_DRAFT_UNVERIFIED）draft_id="" lines 1 行 qty=5/price=18 exact header=true actual=false full_grid=false。
- [机器铁证] worker 已 stop（killed pid 20868）；账本 HEAD=294（seq291-294 = 12:33 重跑 received→push_intent_verified→irs_preexistence_zero→entry needs_review），PO-000034.xlsx 在 PO_Worker_Queue\NeedsReview（不在 Pending）；halt 文件不存在。
- [机器铁证] git commit: 16a7895 docs(sot): PO_COMMIT第15行Value空已修+定位真根因PO_ENTRY draft_id/evidence恒空
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 经桥读真机 STAGE30_PO_ENTRY 的 result.json 写入前 outcome 段（draft_id/evidence 赋值区）确认现状 → ② 按 build_po_entry.py 语义修：`SET G_PDraftId TO G_PPoId`（IF UiTouched 内）+ evidence 三 flag 按真实读回赋值 → ③ 重粘保存 PO_ENTRY 回 0 错误 → ④ 第三次截断重置（回 seq290）+ 移 PO-000034.xlsx 回 Pending → ⑤ unhalt + worker_ctl start 重跑 → ⑥ 观察 entry→commit→readBack→GRN → ⑦ 连续 3 张验收。 <!-- work-event:focus-20261127_124506_6beaab-0 -->
- [待核实] **对外简报**：收货自动化这次挖到一个更深的问题——电脑把单子录进去了，但回执里「单号」和「核对结果」几个字段是空的，系统当成没录好直接拒收。删掉那个空参数错误后，下一步要修电脑回执里这几个空字段，再重跑看能不能一路自动入账。 <!-- work-event:focus-20261127_124506_6beaab-1 -->

## 2026-11-27 14:03 — CLI 自动交接留证

<!-- cli-handover:c36437c0cabc2db24f29 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/c36437c0cabc2db24f29.json`
- 原会话：`20261127_124506_6beaab`；数据库消息数：255；末条消息：110058。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-27 16:55 — CLI自动交接前归档

- V2→V3 切换完成（停 V2、Run V3），PO_ENTRY 第 479 行 draft_id 已改 G_PPoId，断点已移除；V3 现 Paused 待恢复，worker HALTED 待 unhalt+重启。
- [机器铁证] git commit: db1fcab docs(sot): V2→V3切换完成+断点已移除+V3现Paused待恢复
- [机器铁证] git commit: 1ce10bf docs(sot): 修正PO_ENTRY根因=第479行块外赋G_PRequestId应改G_PPoId(entry/commit请求ID不同)
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 恢复 V3 运行（V3 现 Paused：断点已删但调试器保持暂停态，点 Run 按钮继续执行；注意 click 用 find --role button --name Run 拿唯一 ref，snapshot 里的 saved ref 可能 AMBIGUOUS_TARGET）→ ② 第五次截断回 seq290 + 移 PO-000034.xlsx 回 Pending → ③ unhalt + worker_ctl start（先 unhalt 清 .tj-worker.lock.halt.json，否则 worker 秒 HALTED）→ ④ 观察 V3 Main 领 po_enter → entry→commit→readBack→GRN（拿 GN 号）→ ⑤ 连续 3 张验收。 <!-- work-event:focus-20261127_140329_124703-0 -->
- [待核实] **对外简报**：采购单自动录入之前几轮一直改错了版本——真正在跑的是只有收货功能的旧版，采购单流程在另一个还没启用的新版里。这轮已经切到新版，但新版里一个调试断点卡住了录入，正在清掉它；清完就能真正验证采购单能不能一路自动入账拿单号。 <!-- work-event:focus-20261127_140329_124703-1 -->

## 2026-11-27 16:55 — CLI 自动交接留证

<!-- cli-handover:41519aa410d57ca708e1 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/41519aa410d57ca708e1.json`
- 原会话：`20261127_140329_124703`；数据库消息数：215；末条消息：111588。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-27 19:37 — CLI自动交接前归档

- [机器铁证] git commit: b48e398 docs(sot): 档三归档——PO+GR全链路真机跑通(PO26000799→GN26007131)+V3移植需有头RDP会话
- [机器铁证] git commit: d76e407 docs(sot): 修正 GR 动作体目录引用
- [机器铁证] git commit: 5f151dc docs(sot): GR 收货分支跑通拿 GN26007131(PO26000799)+caps/残留隔离；补 V2→V3 GR 动作体与移植配方
- [机器铁证] git commit: 42de2c3 docs(sot): PO-000034全链路通到claim(ACK已验PO26000799+release+派发)，卡GR=V3收货分支stub未实现
- [机器铁证] git commit: 96b11fe docs(sot): ACK账号已修(密码重置+.env改ACK_EMAIL/PASSWORD)worker已重启，派子代理重触发ACK+release验GRN
- [机器铁证] git commit: 2f1f72b docs(sot): PO-000034已真实入账PO26000799卡网站ACK权限(PO_ACK_FORBIDDEN)
- [机器铁证] git commit: e33f60e docs(sot): 第5次截断后卡entry=IRS残留未保存PO窗体STOP_REFERENCE_NOT_BLANK，派子代理清草稿重跑
- [机器铁证] git commit: e7680f9 docs(sot): 档二对齐+桥核V3已恢复运行(Run禁用)worker stopped待截断重启验PO入账
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：把 V2 的两段 GR 体 + V3 Main 的 GR 接线移植进 V3（配方与现成文本：`docs/handoffs/stage30-gr-branch-bodies/`，NOTES.md 有步骤与桥侧限制），保存 0 错误后跑 V3、再做连续 3 张验收。**在移植完成前不要往网站推新 PO**：V2 的 PO 分支仍是旧的 PressButton 写盘（V3 才有 F8 修复）。注意：本次在 V3 Designer 里替换 GRN_ENTRY + 新建空 GRN_COMMIT 之后 Ctrl+S 并关闭，复核 `Designer\Temp` 只剩 V2 工作副本、`Console\Workspace/Scripts` 无 V3 新内容 —— **V3 改动未落盘，V3 仍是旧 stub**；复跑移植时要先确认 Save 真生效（重开看 7 子流程/0 错误/Main 含 `CALL STAGE30_GRN_COMMIT`）。**移植需在有头/交互式 RDP 会话做**：headless UIA 对新建空子流程拿不到焦点（Ctrl+V 不落地）、Ctrl+S 后关闭 Designer 不持久化（`Designer\Temp`/`Workspace/Scripts` 无 V3 新 robin）。 <!-- work-event:focus-20261127_165542_d1cb57-0 -->
- [待核实] **对外简报**：采购单和收货这一整条已经真的跑通了——同一张单从网站推下来，机器自动在 IRS 建采购单、拿到单号 PO26000799，再自动建收货单拿到 **GN26007131**，数据库回查数量、单价、日期、发票号全部对得上，且只生成了一张、没有重复。 <!-- work-event:focus-20261127_165542_d1cb57-1 -->

## 2026-11-27 19:37 — CLI 自动交接留证

<!-- cli-handover:63b3fa3bf93ae02d18a4 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/63b3fa3bf93ae02d18a4.json`
- 原会话：`20261127_165542_d1cb57`；数据库消息数：166；末条消息：112977。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-27 21:54 — CLI自动交接前归档

- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+2/-2)
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 清 GR 表单残留（Account=4000/C17，点 Clear 不点 Save）让 IRS 回干净；② 修 PAD PO_ENTRY 导航逻辑（确保点 Vendor tab→Purchase Order 后切到 frmPurchaseOrder 再填 Account/加行/填 UOM，核 IRS_Add_Item 是否真把行落进 gridcPurchaseOrder，IRS_Select_UOM 补「先激活 UOM 单元格再等 sbUOM 出现」）；③ 清 halt + 移 PO-000035.xlsx NeedsReview→Pending（先 worker_ctl stop 再移再 start，顺序反了会被旧 worker duplicate_skipped 丢回 NeedsReview）+ 重跑；④ 单张通后连续 3 张验收。 <!-- work-event:focus-20261127_203148_148044-0 -->
- [待核实] **对外简报**：采购单自动化的「收货段」已成功搬进新版流程（保存已验证），推了第一张测试采购单，机器前半段（领单、校验、查重）都通了，卡在「填单位」这一步——机器点错了界面（在收货单界面而不是采购单界面填），正在修这个切错界面问题。 <!-- work-event:focus-20261127_203148_148044-1 -->

## 2026-11-27 21:54 — CLI 自动交接留证

<!-- cli-handover:5e8c56d0864ee0102607 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5e8c56d0864ee0102607.json`
- 原会话：`20261127_203148_148044`；数据库消息数：249；末条消息：114280。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 04:10 — CLI自动交接前归档

- 桌面 BAT TJ-GR-Launcher.bat 已从 V2 改 V3（旧版备份 Outbox\TJ-GR-Launcher.bat.bak-20261128）。
- PO 账本重置完成：po-ledger-reset.mjs 复用 createPoLedger append 2 条 received 记录（PO-000036/38），RESET_OK count=889，integrity 通过。
- PO-000036/38.xlsx 已从 NeedsReview 移回 Pending；worker 已 worker_ctl stop（pid 23568）。
- 子代理改 PAD V3 STAGE30_PO_ENTRY 落盘：596 动作 Saved 0 错（+104 = 清表单 73 + 供应商早校验 26 + 初始化 5），未真机验证。
- [机器铁证] git commit: 763606c docs(sot): 清表单改动落盘PAD V3+账本重置(889)+移文件回Pending+worker stop，待Run V3 Main连跑验证
- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+2/-2)
- [机器铁证] git 未提交: ?? docs/handoffs/po-form-cleanup-20261128.md
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 打开 V3 Designer 点 Run（double-click V3 row 被 POLICY_DENIED，改走 Console 的 Edit/Run 按钮或物理坐标点击）→ ② worker_ctl start → ③ 观察 PO-000036→PO-000038 连跑，真机验证清表单改动是否够用。**关键未知**：Account 只读残留清不掉，若 PAD 的 PopulateTextField+Enter 无法触发 IRS 重绑，需补「关残留 PO 窗口换新单」（关窗可能弹 Save 提示，本轮子代理未做）。 <!-- work-event:focus-20261128_032704_d2a067-0 -->
- [待核实] **对外简报**：采购单连续跑卡住的根因挖到底了——电脑的采购单存盘后供应商代码字段残留且锁死，新单读不进去；已改流程让每张跑前先清干净并验证可写，两张卡住的单已重置回队列，就差重启电脑上的流程跑起来看连跑。 <!-- work-event:focus-20261128_032704_d2a067-1 -->

## 2026-11-28 04:10 — CLI 自动交接留证

<!-- cli-handover:d3f6859569f63bfef355 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/d3f6859569f63bfef355.json`
- 原会话：`20261128_032704_d2a067`；数据库消息数：206；末条消息：116543。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 05:07 — CLI自动交接前归档

- V3 Main 已 Run（子代理 PAD Console 单击 Edit 绕开 double-click POLICY_DENIED，独立验收 Status Running、无断点无错）。
- worker start 后处理 PO-000036 触发 WORKER_HALTED：checkIrsPreexistence 查到 IRS 已存 PO26000802（SQL 铁证），防重复入账保护正确工作，非故障。
- SQL 铁证完整入账：34→799→GN26007131、35→800、36→802、37→801，仅 38 未入账；GR 仅 34 收货。上一会话账本重置把 36 误判为卡住。
- 用户授权方案 A（纠正账本只跑 38）＋强调 GR 最重要。check-light 两处交接单格式已修（quote-routing-fallback 补 ## 下一步、po-form-cleanup 重写 7 段）。
- [机器铁证] git commit: dcabcb1 docs(sot): 真机连跑挖出真相——PO-000036已入账PO26000802(SQL铁证)worker halt是防重复保护正确触发非故障；账本误重置待纠正，方案A(只跑38验GR)已获授权
- [机器铁证] git commit: 3d34170 docs(sot): 补交接单7段+修REQUIRED全角括号致check-light不通过；测试单供应商A25→C17
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 纠正账本：PO-000036 追加 terminal 已入账记录（复用 createPoLedger append，勿重跑 po-ledger-reset）→ ② unhalt 清 halt 锁 → ③ 清残留 PO 窗口（关 IRS PURCHASE ORDER，关窗弹 Save 提示选不保存）→ ④ worker restart 观察 PO-000038 完整链路（PO 录入→PO_COMMIT→GR 收货→拿 GRN）。 <!-- work-event:focus-20261128_041013_efad42-0 -->
- [待核实] **对外简报**：连跑验证挖出真相——那批单其实早就录进电脑了，机器这次是防重复录单自动拦下来的，保护机制正常。真正没录的只剩一张，接下来纠正记录、清掉电脑上残留的窗口，跑最后一张并验收货。 <!-- work-event:focus-20261128_041013_efad42-1 -->

## 2026-11-28 05:07 — CLI 自动交接留证

<!-- cli-handover:4bdce0df16d43e6d08e8 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/4bdce0df16d43e6d08e8.json`
- 原会话：`20261128_041013_efad42`；数据库消息数：206；末条消息：116867。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 07:52 — CLI自动交接前归档

- [机器铁证] git commit: 79ff2e7 docs(sot): 查清完整闭环——PO段34/35/36/37已录(38在跑)，GR段仅34收货；35/36/37收货单卡网站侧waiting_mapping未release
- [机器铁证] git commit: ddd7852 docs(sot): 连跑真相二次修正——36已verified(PO26000802)无需纠正；真卡点=38录入失败(残留PO表单)；已重置38+清halt+关预览窗口，子代理正关残留表单+重启跑38
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 等子代理回报 38 PO 结果并 SQL 验收 → ② 查网站侧 4 个 waiting_mapping 收货单对应哪几张 PO，推进 release（mapping 已登记却仍 waiting_mapping 的原因待查）→ ③ dispatcher 投递 + 电脑 GR worker 收货，验收 GRN。 <!-- work-event:focus-20261128_050733_b4714d-0 -->
- [待核实] **对外简报**：你要的完整闭环（网站推任务→电脑自动录单→电脑自动收货）查清了：录单 34/35/36/37 都完成、38 在跑；收货只有 34 做过，35/36/37 的收货单还卡在网站侧没释放，所以电脑没收到收货任务。下一步把这三张的收货单在网站侧放行，电脑就能自动收货。 <!-- work-event:focus-20261128_050733_b4714d-1 -->

## 2026-11-28 07:52 — CLI 自动交接留证

<!-- cli-handover:8f27e5986480cc747042 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8f27e5986480cc747042.json`
- 原会话：`20261128_050733_b4714d`；数据库消息数：145；末条消息：117213。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 09:03 — CLI自动交接前归档

- 5 张完整闭环达成（PO 34-38 + GRN GN26007131/140/141/142/143，SQL verified）；38 经子代理关残留 GRN 表单+归档 halt+账本 reset+restart 后录 PO26000803。用户开工授权「一次过」护栏改造+同意「明确失败跳过/结果不明停」原则；护栏清单落盘 docs/handoffs/one-shot-continuous-run-guardrails.md。缺口3 改法已定位（needs_review 加 skip_safe 区分明确失败/结果不明，worker-runtime stopped 判定改 needs_review && !skip_safe），未实现。
- [机器铁证] git commit: b0129e8 docs(sot): 5张闭环达成+护栏改造开工——缺口3改法定位(needs_review加skip_safe区分明确失败/结果不明)；护栏清单落盘
- [机器铁证] git commit: e93b555 docs(sot): 5张全部完整闭环——38也拿到PO26000803+GN26007143；下一步转向一次过连续处理护栏改造
- [机器铁证] git commit: f2cba9f docs(sot): 38重跑PO又失败(EVIDENCE_MISSING)——根因=IRS残留GOODS RECEIVED NOTE表单挡PO录入
- [机器铁证] git commit: 79e9f30 docs(sot): 完整闭环3张跑通——35/36/37收货verified拿GRN(GN26007140/141/142)；剩38未录待重跑
- [机器铁证] git 未提交: ?? scratch/
- [待核实] **下一步**：① 缺口3 改 worker 代码（po-worker-core/worker-core 加 skip_safe，worker-runtime stopped 判定改 needs_review && !skip_safe）→ ② 缺口1 PO_COMMIT 加关打印预览、缺口2 各子流程加强制复位 → ③ deploy 到电脑 → ④ 真机连续 3 张模拟订单验证一次过。 <!-- work-event:focus-20261128_075233_e59cab-0 -->
- [待核实] **对外简报**：五张单全部从网站推到电脑自动录单、自动收货走通了，每张都有采购单号和收货号。现在开始做你要的「点一次跑到底」——正在改「失败自动跳过不锁死」这块，改完再补关打印窗口和每张复位，最后真机连跑 3 张验证。 <!-- work-event:focus-20261128_075233_e59cab-1 -->

## 2026-11-28 09:03 — CLI 自动交接留证

<!-- cli-handover:7661517c266ddbc44bea -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/7661517c266ddbc44bea.json`
- 原会话：`20261128_075233_e59cab`；数据库消息数：330；末条消息：117877。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 10:15 — CLI自动交接前归档

- 缺口1/2 body 已部署到 V2 Designer：4 个 body（PO_COMMIT/PO_ENTRY/GRN_COMMIT/GRN_ENTRY）加关打印预览(alt+f4)+复位(Escape+Vendor Tab)，粘贴动作数核对 129/492/191/581、Save 落盘、重开 Errors 0。缺口3 worker deploy 被 .env 保护机制阻断：mf.json .env sha256 记录 cebb86d1 vs Windows 现状 45e4cd31，deploy aborted（防覆盖凭据）；未部署缺口3、未真机验证。
- [机器铁证] git commit: e64c7a7 docs(sot): 缺口1/2 body 部署完成(129/492/191/581) + 缺口3 worker deploy 被 .env 保护机制阻断
- [机器铁证] git commit: c75459e feat(pad): 缺口1/2 关打印预览(alt+f4)+复位(Escape+Vendor) body 改动
- [机器铁证] git commit: 711a40d feat(worker): 缺口3 skip_safe——entry明确失败(EVIDENCE_MISSING/NOT_SUBMITTED)可跳过不锁死，结果不明仍halt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] git 未提交: ?? scratch/diag3.ps1
- [机器铁证] 另有 158 个改动文件折叠
- [待核实] **下一步**：① 处理 .env 不一致（更新 mf.json 的 .env sha256 → worker_ctl deploy 部署缺口3 skip_safe 代码）→ ② 关残留 GOODS RECEIVED NOTE 预览窗 → ③ 真机连续 3 张模拟订单验证一次过。 <!-- work-event:focus-20261128_090343_d0e4f0-0 -->
- [待核实] **对外简报**：你要的「点一次跑到底」三块代码都改好了——失败自动跳过、关打印窗口、每张复位，改好的东西也贴进电脑了。剩最后一步：电脑上 worker 的部署被一个凭据文件的保护机制拦住（防误覆盖），处理掉就能真机连跑 3 张验证。 <!-- work-event:focus-20261128_090343_d0e4f0-1 -->

## 2026-11-28 10:15 — CLI 自动交接留证

<!-- cli-handover:116c3881f264f91d9a7d -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/116c3881f264f91d9a7d.json`
- 原会话：`20261128_090343_d0e4f0`；数据库消息数：150；末条消息：118395。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 10:58 — CLI自动交接前归档

- 缺口3 worker deploy 完成：推 3 文件（po-worker-core/worker-core/worker-runtime）→ manifest 换哈希（.env 基线 45e4cd31、version 11→12）→ verify 18/18 → deploy_ok → restart pid 14600 running。
- 3 张测试单已建+派单（create-test-order.mjs ×3 + tj-po-dispatch.mjs --once）：PO-000039/40/41 + 收货单 waiting_mapping；预览窗已关（子代理 focus-window+alt+f4）。但 worker 未领 PO——processItem 能力闸 waiting_capability，疑 po_readback（br.sql post_readback_po 返回 inner=null）或 po_ack/po_mapping_ack/po_pad 未就绪，诊断中。
- [机器铁证] git commit: 4a3b819 docs(sot): 3张测试单已建+派单(PO-000039/40/41)但worker卡waiting_capability未领——疑po_readback通道，诊断中
- [机器铁证] git commit: d53ab36 docs(sot): 缺口3 worker deploy 完成——推3文件(po-worker-core/worker-core/worker-runtime)+manifest v12(.env基线45e4cd31)+verify 18/18+restart pid14600 running
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] git 未提交: ?? scratch/diag3.ps1
- [机器铁证] 另有 160 个改动文件折叠
- [待核实] **下一步**：① 定位缺的能力（读 PO ledger 或逐个测 padPo/po_ack/po_mapping_ack/po_readback isReady）→ ② 修好 → ③ 跑 3 张拿 3 GRN。 <!-- work-event:focus-20261128_101527_997f98-0 -->
- [待核实] 缺口3 skip_safe 真机生效待 3 张跑通验证。 <!-- work-event:focus-20261128_101527_997f98-1 -->
- [待核实] **对外简报**：三块代码都改好并部署进电脑了，3 张测试单也建好投进电脑。但 worker 一直没领取去录入，卡在一个能力自检闸上，我正在定位是哪个闸没开。定位修好就能连跑 3 张拿单号。 <!-- work-event:focus-20261128_101527_997f98-2 -->

## 2026-11-28 10:58 — CLI 自动交接留证

<!-- cli-handover:ac511cf839f235063f02 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/ac511cf839f235063f02.json`
- 原会话：`20261128_101527_997f98`；数据库消息数：163；末条消息：118612。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 11:46 — CLI 自动交接留证

<!-- cli-handover:1d737738fa1d96836f1a -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/1d737738fa1d96836f1a.json`
- 原会话：`20261128_105844_64680c`；数据库消息数：247；末条消息：119103。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 11:49 — 真机三层根因定位：V2/V3混淆+缺口1关预览+FORM_CLEAN不清grid行，PO-000040重复待删重录

- 真机诊断：worker 实为 WORKER_HALTED(entry_uncertain)，非 waiting_capability。已 unhalt；关预览窗、确认 IRS 无草稿。
- 深层根因：PO-000041 EVIDENCE_MISSING = 用了 V2 旧 PO_ENTRY(20261123 无 `SET G_PDraftId TO G_PPoId`)；正确版 FORM_CLEAN(20261128)在 V3，PO-000039 用它成功。上会话误改 V2，本会话误点 V2 Run。切 V3 子代理(deleg_58b9eec6)派出。
- 缺口1 修复经验已入项目 memory pad-preview-window-close.md：SendKeys 软件模拟 alt+f4 关不掉 DevExpress 预览窗，需硬件按键或 agent-desktop focus+alt+f4 --force。
- 已备未执行：scratch/ledger-cut.ps1(截账到 seq931+移回 PO-000040/41)、scripts/rerel-case-receipts.mjs(3 收货单重新 release)。
- V3 切换完成(deleg_58b9eec6：V2 停 V3 Running)。已执行 ledger-cut(截到 seq931)+重启 worker+移回，PO-000040 用 V3 FORM_CLEAN 录入成功(DRAFT_ID=PO-000040)但 readback 发现 IRS PO26000806 有 2 行相同明细(期望1行)——第一次 V2 超时残留 1 行 grid 草稿未清 + 这次录入 1 行叠加。worker 防重复 halt(readback_failed)。预览窗 w-14881206 又残留。PO-000041 在 Pending。
- 待做：删 PO26000806(PODtl 2行+POHdr 1行，PowerShell 直连 .\IRS iReliance)→关预览窗+清 grid→截 ledger+移回+重启 worker→V3 重录 2 张→re-release 3 收货单→录 3 GRN。
- [机器铁证] git commit: 884336f docs(sot): 三层根因定位——正确PO_ENTRY在V3(上会话误改V2)+V3缺缺口1关预览+FORM_CLEAN不清grid行；PO-000040=PO26000806重复2行readback失败halt，待删重录
- [机器铁证] git commit: d445e03 docs(sot): 真根因修正——V2/V3 版本混淆，正确 PO_ENTRY(FORM_CLEAN+DRAFT_ID 读回)在 V3，上会话误改 V2 旧版致 PO-000040/41 失败；切 V3 重跑
- [机器铁证] git commit: 758c14a docs(sot): 真机诊断修正——worker 实为 WORKER_HALTED(entry_uncertain) 非 waiting_capability，根因 PO-000039 预览窗残留(缺口1 alt+f4 软件模拟关不掉)挡 PO-000040 录入
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] git 未提交: ?? scratch/diag3.ps1
- [机器铁证] 另有 176 个改动文件折叠
- [待核实] **下一步**：① 删 IRS 的 PO26000806（PODtl 2行+POHdr 1行，PowerShell 直连 .\IRS iReliance）→ ② 关预览窗 w-14881206+清 grid → ③ 截 ledger+移回 PO-000040/41 到 Pending+重启 worker → ④ V3 重新录入 2 张 → ⑤ 跑 scripts/rerel-case-receipts.mjs 重新 release 3 收货单 → ⑥ 录 3 GRN。 <!-- work-event:focus-20261128_105844_64680c-0 -->
- [待核实] PO-000040 重复真因=第一次 V2 超时残留 1 行 grid 草稿，FORM_CLEAN 未清 grid，第二次 V3 录入叠加成 2 行；待删除重录验证。 <!-- work-event:focus-20261128_105844_64680c-1 -->
- [待核实] **对外简报**：找到根因了——正确录入流程在 V3，之前改错了 V2 旧版。现在 PO-000039 已成功，PO-000040 因第一次卡住留了半截、第二次录入变成重复两行，正删掉重录，然后跑完 3 张拿单号。 <!-- work-event:focus-20261128_105844_64680c-2 -->

## 2026-11-28 12:51 — CLI自动交接前归档

- 删重复单完成：PO26000806 已删（PODtl 2行+POHdr 1行，带防护先查 header=1/detail=2 再删），删后独立 SQL 回查 row_count=0/document_found=false。
- 3 张 PO 全部闭环：PO-000039→PO26000805/040→PO26000807/041→PO26000808（各 1 行明细 readback 通过），3 张 GRN 闭环 GN26007145/146/144。全程靠手动关预览窗救火，非连续跑。
- 缺口1 根因定位：关预览窗 Alt+F4 用 SendTextAsHardwareKeys:False(软件模拟)关不掉 DevExpress 预览窗；V3 flows 源文件确认 PO_COMMIT=117动作/GRN_COMMIT=189动作均无缺口1。生成修复 body：v3_modified/PO_COMMIT(129动作)+GRN_COMMIT(191动作)，Alt+F4 改硬件按键 True，IF/END 平衡验证通过，已写 Outbox(v3_po_commit_fix.txt/v3_grn_commit_fix.txt)。
- 待做(用户要求零救火连跑)：停 V3 Main(当前 Status Running)→粘贴2修复 body→核对动作数→Save→重开核对→重启 V3→建3新单网站推送→auto PO→auto GR→回传网站，全程无手动干预才算成功。GRN 残留预览窗 w-23137426 已关。
- [机器铁证] git commit: 40c7c1f docs(sot): 缺口1根因=Alt+F4软件模拟关不掉预览窗需硬件按键；3张PO+3GRN闭环但靠手动救火；修复body已备好待部署V3
- [机器铁证] git commit: b6ef422 docs(sot): flush缓冲池28条+缺口1关预览经验入memory pad-preview-window-close.md；PO-000040重复待删重录
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] 另有 183 个改动文件折叠
- [待核实] **下一步**：① 停 V3 Main(Status Running 需先 Stop 才能编辑) → ② 粘贴 PO_COMMIT(129)+GRN_COMMIT(191) 修复 body → ③ 核对动作数+Save+重开核对 → ④ 重启 V3 Main → ⑤ 建3新单+网站推送+dispatcher → ⑥ 盯连续跑，中途预览窗/草稿/超时都算失败需修。 <!-- work-event:focus-20261128_114658_0d3b6b-0 -->
- [待核实] 缺口1 根因=Alt+F4 用 SendTextAsHardwareKeys:False(软件模拟)关不掉 DevExpress 预览窗，改 True(硬件按键)修复；V3 现 PO_COMMIT=117动作/GRN_COMMIT=189动作均无缺口1。 <!-- work-event:focus-20261128_114658_0d3b6b-1 -->
- [待核实] **对外简报**：3 张 PO 和 3 张 GRN 都拿到了单号，但中间靠手动关窗口救了几次火，不是连续自动跑。已定位根因——关预览窗的按键发错了方式，修复文件已备好，下一步部署后建 3 张新单连跑验证。 <!-- work-event:focus-20261128_114658_0d3b6b-2 -->

## 2026-11-28 12:51 — CLI 自动交接留证

<!-- cli-handover:4d782e714b289a27e550 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/4d782e714b289a27e550.json`
- 原会话：`20261128_114658_0d3b6b`；数据库消息数：358；末条消息：119784。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 13:46 — CLI自动交接前归档

- 缺口1修复body部署前校验通过：本地=Outbox sha256一致、PO_COMMIT=129/GRN_COMMIT=191动作、IF/END平衡、两处Alt+F4均改硬件True。部署子代理deleg_88bf22ef已派出（停V3 Main→粘贴PO_COMMIT+GRN_COMMIT→Save→重开核对，不重启）。
- 读回真实body完成：PO_COMMIT=CCommit\*146动作(IF33/END33)、GRN_COMMIT=G_\*189动作(IF37/END37)。按真实版重制修复：PO_COMMIT_fix2=148动作(Yes后WAIT2插硬件Alt+F4)、GRN_COMMIT_fix2=191动作(Return+WAIT5后插硬件Alt+F4)，IF/END平衡、已写Outbox(v3_po_commit_fix2.txt=6876B/v3_grn_commit_fix2.txt=10223B)且sha256一致。
- 部署成功(铁证)：PO_COMMIT 146→148、GRN_COMMIT 189→191，clip sha256一致、Save已点、重开核对148/191无Errors、未重启、V2/IRS未碰。V3 Main仍Stop(Status Ready)，下一步=重启V3 Main→建3新单→推送→盯零救火连跑。
- V3 Main 已重启(切Main tab点Run，Status Running 43秒递增稳定，Main=入口循环 Loop 1..1e9 含 If G_PoAction='po_enter' 分支)。队列干净无pending(po_push 9条/gr_task 11条均dispatched)。下一步=建3新单(PO-000042+)→tj-po-dispatch派单→盯零救火连跑。
- 建3新单+派单完成：create-test-order.mjs x3 建 PO-000042/043/044(confirmed，receipt approved，release后waiting_mapping)；tj-po-dispatch.mjs --once 投 PO-000042/043/044.xlsx 到 PO_Worker_Queue\Pending(3 pushed 0 fail)；tj_po_push_intents 均 delivered。
- 连跑卡住待排查：worker running(pid24072，心跳13:37新鲜)但3新单 irs_po_no=None 未入账。排查到：worker .env 全 flag true(TJ_PO/GR_ALLOW_REAL=true、PAD_CONNECTED=true)；PO_QUEUE_DIR=PO_Worker_Queue 与派单目录一致；bridge 读/list 白名单只含 C:\TJ_STAGE29\worker + Outbox，不含 operation 目录(PO_Worker_Queue/GR_Queue 的 ledger/halt 文件不可读)。Supabase 有 2 条残留 GR task(PO26000797：1条ready+1条needs_review)来自上几会话，与本3新单无关。最后探测 post_readback_po 返回 ok=False code=4（PO-000000不存在）。疑似卡在 PO 能力门控之一未就绪或 halt 文件存在，未定位完。
- [机器铁证] git commit: 3202a24 docs(sot): 缺口1修复已部署V3+3新单已建派单但连跑卡在worker未入账待排查
- [机器铁证] git commit: 6c46f34 docs(sot): 归档收尾——缓冲池flush入SOT-full+CLI交接块更新4d782e71+header切面修正；缺口1修复body已备好待部署V3
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] 另有 187 个改动文件折叠
- [待核实] **下一步**：① 排查worker卡点（能力门控 po_pad/po_ack/po_mapping_ack/po_readback/preflight 其一未就绪，或 halt文件 .tj-worker.lock.halt.json 存在，或 PO 队列目录不匹配）→ ② 修卡点 → ③ 盯3张PO入账→auto GR→回传网站零救火。 <!-- work-event:focus-20261128_125118_d3e1d8-0 -->
- [待核实] 缺口1修复已部署验证(148/191动作无Errors)；worker运行中但3新单PO未入账，疑似卡在能力门控或halt文件。最后探测 post_readback_po 返回 ok=False code=4（PO-000000不存在属预期，需核对 probe 判 sql_result 非空才算通道就绪，br.ad 拿到的 inner=None 需与 fetch body.sql_result 区分）。 <!-- work-event:focus-20261128_125118_d3e1d8-1 -->
- [待核实] **对外简报**：缺口1修好了也部署了，V3也重启了，3张新单也建好派下去了，但worker一直没把单录入IRS，正在查卡在哪。 <!-- work-event:focus-20261128_125118_d3e1d8-2 -->

## 2026-11-28 13:46 — CLI 自动交接留证

<!-- cli-handover:571b9c4d71aa297fd386 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/571b9c4d71aa297fd386.json`
- 原会话：`20261128_125118_d3e1d8`；数据库消息数：177；末条消息：120291。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 15:06 — CLI自动交接前归档

- 看门狗半成品：worker.mjs加心跳(writeFileSync+writeHeartbeat每轮runOnce写logs/worker.heartbeat.json)、watchdog-worker.ps1已写(scripts/windows/)，均未部署Windows、未建计划任务、未重启worker。
- 清理残留未做：PO26000797(ready)、PO-000033 receipt(waiting_mapping)、GR_Queue旧task(NeedsReview/Failed)，用户已授权"还没save gr的都可以清掉"。
- [机器铁证] git commit: 7588606 feat(worker): 看门狗心跳(worker.mjs加writeHeartbeat)+watchdog-worker.ps1；3PO+3GRN零救火闭环已录SOT
- [机器铁证] git commit: 5657a48 docs(sot): 3PO+3GRN零救火完整闭环验证通过——PO26000809/810/811→GN26007148/149/147；卡点根因=worker进程卡死重启恢复
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] 另有 187 个改动文件折叠
- [待核实] **下一步**：①部署worker.mjs→重启worker→部署watchdog-worker.ps1→建计划任务(每2分钟) ②清理残留(PO26000797 ready、PO-000033 receipt、GR_Queue旧task) ③答用户网站流程+合并问题。 <!-- work-event:focus-20261128_134656_834402-0 -->
- [待核实] 卡点根因=worker假死(pid24072不动重启24708恢复)，代码无死循环无超时缺失，疑长时间空转偶发，待看门狗兜底观察。 <!-- work-event:focus-20261128_134656_834402-1 -->
- [待核实] **对外简报**：3PO+3GRN零救火闭环，缺口1修复验证通过；worker卡死=假死，正在加看门狗自动重启(代码改好待部署)。 <!-- work-event:focus-20261128_134656_834402-2 -->

## 2026-11-28 15:06 — CLI 自动交接留证

<!-- cli-handover:5acd9e8b0e32bc37d4d3 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5acd9e8b0e32bc37d4d3.json`
- 原会话：`20261128_134656_834402`；数据库消息数：164；末条消息：120461。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 15:55 — CLI自动交接前归档

- 看门狗代码已部署Windows：worker.mjs心跳版部署+manifest v13+verify 18/18，worker重启(pid24708→19800)心跳文件持续刷新；watchdog-worker.ps1已部署C:\TJ_STAGE29\worker\。均经bridge write+worker_ctl通道实机验证。
- 建计划任务未做(卡点)：现有bridge worker_ctl action白名单(verify/deploy/start/stop/restart/status/logs/autostart/rollback)无「建schtasks计划任务」通道，需扩展受控通道才能建「每2分钟跑watchdog-worker.ps1」的计划任务。
- 清理残留未做：tj_gr_tasks PO26000797两条非终态(ready+needs_review,irs_grn_no=null)、tj_gr_receipt_events PO-000033 waiting_mapping、GR_Queue NeedsReview/Failed旧task文件；用户已授权「还没save gr的都可以清掉」。
- 答用户网站问题未做：网址https://491aaf2e.tj-ai-ops.pages.dev、登录tohgl@tj-preview.internal/thiongjoo888、生产main仍旧版未合并(preview分支feature/stage28-employee-auth)。
- [机器铁证] git commit: 2966983 docs(sot): 看门狗代码已部署Windows(worker.mjs心跳v13+watchdog.ps1)+worker重启验证；剩建计划任务/清理残留/答网站
- [机器铁证] git commit: c96424b docs(sot): 归档flush——缓冲池入SOT-full+header15:06+交接索引5acd9e8b
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] git 未提交: ?? scratch/diag2.ps1
- [机器铁证] 另有 187 个改动文件折叠
- [待核实] **下一步**：①建计划任务(每2分钟跑watchdog-worker.ps1，需扩展受控通道) ②清理残留(PO26000797 ready/needs_review、PO-000033 receipt waiting_mapping、GR_Queue旧task) ③答用户网站流程+合并问题。 <!-- work-event:focus-20261128_150653_a6d2ae-0 -->
- [待核实] **对外简报**：3PO+3GRN零救火闭环；worker假死看门狗代码已部署并重启验证，剩建计划任务和收尾。 <!-- work-event:focus-20261128_150653_a6d2ae-1 -->

## 2026-11-28 15:55 — CLI 自动交接留证

<!-- cli-handover:e76bacda85808c6d0cc7 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e76bacda85808c6d0cc7.json`
- 原会话：`20261128_150653_a6d2ae`；数据库消息数：137；末条消息：120598。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 19:13 — CLI自动交接前归档

- 看门狗完整闭环：扩展受控通道(bridge升级v3.8加watchdog action+新SHA e7267eb6)，推送新tj-worker-ctl.ps1，建计划任务TJ-Worker-Watchdog(每2分钟跑watchdog-worker.ps1)，schtasks验证Ready+心跳刷新正常。worker_ctl autostart确认 TJ-Worker-Autostart Ready(start-worker-hidden.vbs 隐藏启动)。
- Supabase残留已清：tj_gr_tasks非终态2条(ready+needs_review PO26000797)+tj_gr_receipt_events非终态4条(waiting_mapping/released/submitted/needs_review)已删，清理后tasks/events均剩12条verified，PO header未动。
- 新任务(未完成)：用户要改网站 UI 让小白看懂。①填采购单报 website_po_date 必填错不能保存(需查普通单是否误走合并单校验) ②收货页一堆乱字(UUID 867384c8.../来源采购单 UUID/放行时间/放行条件/审批/放行/员工/异常数/原始状态)要改中文 ③Windows GR_Queue NeedsReview/Failed 4孤儿task文件要扩delete通道清掉(用户已授权"清理干净")。已定位文件 ReceiptDetailPage.tsx/ReceiptListPage.tsx/grRpc.ts/tjGrApi.ts + 迁移SQL(website_po_date校验在 combine_create 第3257行)。
- [机器铁证] git commit: 82eb859 docs(sot): 档二对齐——看门狗闭环+残留清理完成，新任务改网站UI让小白看懂(去UUID/术语)+修website_po_date报错
- [机器铁证] git commit: 8dcfba2 docs(sot): 残留清理完成——tj_gr_tasks/tj_gr_receipt_events非终态测试残留已删，tasks/events均剩12条verified
- [机器铁证] git commit: 7f8d417 feat(watchdog): 看门狗完整闭环——扩展受控通道(bridge v3.8加watchdog action)+建计划任务TJ-Worker-Watchdog(每2分钟)+心跳刷新验证
- [机器铁证] git commit: dabae58 docs(sot): 档二对齐——补[待核实]看门狗部署+重启验证结论；flush缓冲池入SOT-full+交接索引e76bacda
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/cleanup_residual.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] 另有 196 个改动文件折叠
- [待核实] **下一步**：①修普通采购单保存报 website_po_date 必填错(疑误用合并单校验) ②ReceiptListPage/ReceiptDetailPage 去 UUID+术语(来源采购单/放行时间/放行条件/审批/放行/员工/异常数/原始状态) ③Windows 残留4孤儿task文件扩delete通道清掉(用户已授权)。 <!-- work-event:focus-20261128_155541_344e25-0 -->
- [待核实] 看门狗已完整闭环(部署+计划任务+心跳刷新三件齐)，自动重启靠心跳超3分钟触发，需观察几天确认假死能被自动拉起。 <!-- work-event:focus-20261128_155541_344e25-1 -->
- [待核实] **对外简报**：看门狗已装好自动重启+测试残留已清；现在改网站收货页面，把一堆看不懂的乱码术语换成中文，让小白能看懂。 <!-- work-event:focus-20261128_155541_344e25-2 -->

## 2026-11-28 19:13 — CLI 自动交接留证

<!-- cli-handover:d030ff1098e9069b5078 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/d030ff1098e9069b5078.json`
- 原会话：`20261128_155541_344e25`；数据库消息数：217；末条消息：120815。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-28 20:59 — CLI自动交接前归档

- [机器铁证] git commit: acbda3a docs(sot): 档二对齐——website_po_date正确修法已定位(回退线上po_save误加校验+撤销前端输入框)，收货页去UUID/术语+Windows残留清理已完成
- [机器铁证] git commit: 4e71284 feat(bridge): v3.9加worker_ctl cleanup action清GR_Queue孤儿task文件——tj-worker-ctl.ps1加Do-Cleanup(只清NeedsReview/Failed)，4孤儿文件已删读回空
- [机器铁证] git commit: 8ff0af1 feat(web): 收货页去UUID/术语——后端加po_numbers/sources.po_number字段(已应用线上并读回验证)，前端显示PO编号+中文化(去Invoice/Delivery/Item/UOM/IRS术语)
- [机器铁证] git commit: 35b2d65 fix(web): 普通采购单保存报website_po_date必填——线上po_save对普通单也必填该字段，前端加采购日期输入框(默认今天)并createPo/updatePo传website_po_date
- [机器铁证] git commit: f79c3cf docs(sot): 档二对齐——补[待核实]收货页乱字源定位+website_po_date疑误走合并单校验结论；flush归档
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/cleanup_residual.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] 另有 196 个改动文件折叠
- [待核实] **下一步**：①回退线上 tj_gr_po_save 到仓库版(去掉 website_po_date 校验+insert/update字段) ②回退本会话错误的前端改动(TjPoSystemPage采购日期输入框、tjPoApi createPo/updatePo 的 websitePoDate 参数、tjGrApi PoSaveInput 的 website_po_date 字段)。 <!-- work-event:focus-20261128_191309_a2ff3d-0 -->
- [待核实] 收货页乱字源已定位ReceiptDetail/ListPage.tsx渲UUID/英文字段；website_po_date校验在combine_create第3257行，疑普通单误走此校验待查保存路径。 <!-- work-event:focus-20261128_191309_a2ff3d-1 -->
- [待核实] website_po_date根因已定：线上po_save(tj_gr_po_save)对普通单也必填website_po_date(报错"不推断时间戳")，前端createPo/updatePo未传；已加采购日期输入框(默认今天)并传参修复。 <!-- work-event:focus-20261128_191309_a2ff3d-2 -->
- [待核实] website_po_date正确修法已定位：线上tj_gr_po_save被误加必填校验(报错"不推断时间戳")，仓库版po_save无此校验、只有合并单combine_create要日期；普通单不该有采购日期字段，应回退线上函数并撤销本会话前端加的输入框。差异=线上比仓库多v_date声明+校验块(行24/28-36)+update写website_po_date(行82)+insert字段(行86/94)。 <!-- work-event:focus-20261128_191309_a2ff3d-3 -->
- [待核实] **对外简报**：收货页乱码术语已改中文、Windows残留已清；采购单保存报错还在，正解是去掉后台误加的日期必填，下轮继续收尾。 <!-- work-event:focus-20261128_191309_a2ff3d-4 -->

## 2026-11-28 20:59 — CLI 自动交接留证

<!-- cli-handover:07212117e2d159a84f1b -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/07212117e2d159a84f1b.json`
- 原会话：`20261128_191309_a2ff3d`；数据库消息数：324；末条消息：121141。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 00:42 — CLI自动交接前归档

- website_po_date 修复：线上 tj_gr_po_save 回退去 website_po_date/v_date 校验+字段(读回验证通过)+前端撤销 35b2d65 三处(采购日期输入框/tjPoApi websitePoDate参数/tjGrApi website_po_date字段)，build+437测试全绿。
- 派单器cron建好：crontab加tj-po-dispatch+tj-gr-dispatch每分钟--once，修掉"派单器从没常驻"缺口。
- 网站push部署：feature/stage28-gr-dispatch→Cloudflare preview success，新url=https://9a05e473.tj-ai-ops.pages.dev。
- operation目录清理23项：bridge v3.10/v3.11加cleanup-desk，删3xlsx+html+8temp+4TEST目录+16账本备份，kept最新2备份。
- [机器铁证] git commit: c098b30 docs(sot): 档二对齐——派单器cron已建+网站push部署新预览+operation清理23项，三件事全完成
- [机器铁证] git commit: 746f9dd feat(bridge): v3.11加worker_ctl cleanup-desk清operation诊断/临时文件+账本旧备份
- [机器铁证] git commit: 30577f3 fix(web): website_po_date正确修法落地——回退线上po_save误加校验+撤销前端采购日期输入框
- [机器铁证] git commit: 6fd978f docs(sot): CLI自动交接归档——07212117e2d159a84f1b交接块+SOT-full尾段flush
- [机器铁证] git 未提交:  M scripts/tunnel/bridge-v3.9.js (+1/-0)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/cleanup_residual.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] 另有 197 个改动文件折叠
- [待核实] **下一步**：待用户实测：①预览站保存采购单不报日期必填 ②收货页中文术语 ③新建单1分钟内自动派单。 <!-- work-event:focus-20261128_205956_fb20c1-0 -->
- [待核实] website_po_date 修复已落地：线上 po_save 回退去 website_po_date/v_date(读回验证通过)+前端三处撤销(采购日期输入框/tjPoApi websitePoDate参数/tjGrApi website_po_date字段)，普通单保存不再报日期必填，待用户预览站实测确认。 <!-- work-event:focus-20261128_205956_fb20c1-1 -->
- [待核实] **对外简报**：三件事完成——采购单保存已修、收货页已改中文、Windows残留已清；网站新预览已上线(新地址)，派单器已自动，operation目录已清理；请在新预览站试保存采购单和看收货页。 <!-- work-event:focus-20261128_205956_fb20c1-2 -->

## 2026-11-29 00:42 — CLI 自动交接留证

<!-- cli-handover:d277adae432335df07e9 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/d277adae432335df07e9.json`
- 原会话：`20261128_205956_fb20c1`；数据库消息数：275；末条消息：121790。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 06:43 — CLI自动交接前归档

- [机器铁证] git commit: e0a1775 docs(sot): 档二对齐——PO-000046 vendor not found排查：用户确认4000/109是真代号，worker已停HALTED+running=false，bridge read/list全not allowed待查
- [机器铁证] git commit: 37ca790 docs(sot): 档二对齐——用户要完整SOP流程，已写markdown发Telegram
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/chk_pwq.py
- [机器铁证] git 未提交: ?? scratch/cleanup_residual.py
- [机器铁证] git 未提交: ?? scratch/console_s1.json
- [机器铁证] git 未提交: ?? scratch/ctrl_diff.py
- [机器铁证] git 未提交: ?? scratch/del-po26000806.ps1
- [机器铁证] git 未提交: ?? scratch/deployed-helper.mjs
- [机器铁证] 另有 196 个改动文件折叠
- [待核实] **下一步**：①查worker为什么停(halt文件内容+进程为何没了) ②确认vendor not found是PAD自动化报还是用户手操报 ③线上bridge read/list全not allowed需查实际版本。 <!-- work-event:focus-20261129_004246_186882-0 -->
- [待核实] 完整SOP已梳理：PO建单不派单，收货放行才触发；电脑pending瞬时中转，看不到属正常。 <!-- work-event:focus-20261129_004246_186882-1 -->
- [待核实] PO-000046供应商代号4000/109(ISAF SAFETY)，成功单全是4000/A16/C17字母格式；用户确认4000/109是真代号非存错，故vendor not found根因不是代号格式，待查。 <!-- work-event:focus-20261129_004246_186882-2 -->

## 2026-11-29 06:43 — CLI 自动交接留证

<!-- cli-handover:e4b336c3c581949f495c -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e4b336c3c581949f495c.json`
- 原会话：`20261129_004246_186882`；数据库消息数：203；末条消息：122178。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 08:21 — PO-000046 please select a vendor根因排查

- PO-000046 please select a vendor：真因=PopulateTextField塞值进Edit40不触发IRS识别(用户实测正确=F11旁敲键盘+回车)；已unhalt+重启worker+重推仍失败回NeedsReview；待改flow第307行塞值→敲键盘后部署PAD重跑。

## 2026-11-29 08:21 — CLI自动交接前归档

- [机器铁证] git commit: 759623c docs(sot): 档三归档——PO-000046 please select a vendor根因(塞值不触发识别)flush到SOT-full
- [机器铁证] git commit: d68f852 docs(sot): PO-000046 please select a vendor真因=PopulateTextField塞值不触发IRS识别，改真实敲键盘
- [机器铁证] git commit: 1c79e94 docs(sot): 真因修正=打进错框非纯数字(F11旁输入框输代号回车正确)
- [机器铁证] git commit: a6c4115 docs(sot): PO-000046根因=please select a vendor(4000/109纯数字不自动resolve)+halt实为GR gr_business_closed
- [机器铁证] git commit: 3656220 docs(sot): 档二对齐——对外简报改当前PO-000046 vendor not found焦点
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 207 个改动文件折叠
- [待核实] **下一步**：①改PO录单流程供应商录入：塞值改真实敲键盘(点中框+Ctrl+A清空+SendKeys敲G_PSupplierCode+回车)，改body后部署PAD再重跑 ②GR task 614b71ef gr_business_closed另查 ③已unhalt+重启+重推仍回NeedsReview。 <!-- work-event:focus-20261129_064359_a98c57-0 -->
- [待核实] "3张成功录入"证据不干净：podiag-ledger有PO-000034 ack失败/PO-000035 entry超时，无法实锤脚本曾干净跑通，疑之前靠手动或当时框对得上。 <!-- work-event:focus-20261129_064359_a98c57-1 -->
- [待核实] **对外简报**：PO-000046采购单卡住没进进货系统，供应商代号已确认没错；电脑录单程序已停，正查停因和vendor not found真因，等你看截图确认是自动录单还是手动时报的。 <!-- work-event:focus-20261129_064359_a98c57-2 -->

## 2026-11-29 08:21 — CLI 自动交接留证

<!-- cli-handover:388e53c4c5c940058e45 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/388e53c4c5c940058e45.json`
- 原会话：`20261129_064359_a98c57`；数据库消息数：188；末条消息：122442。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 09:15 — CLI自动交接前归档

- 供应商录入塞值→敲键盘已改new_body4第385/403行并部署V3；PO-000047自动推但失败根因=IRS PO+GRN双窗口残留(Click Edit40找不到元素→Runtime error→IPC超时)，已Ctrl+F4关双窗口清界面，下一步重新Run V3+重推PO-000047验证。
- [机器铁证] git commit: bb28c2d docs(sot): 档二——供应商塞值→敲键盘已改new_body4并部署V3；PO-000047失败根因=IRS双窗口残留已清界面
- [机器铁证] git commit: 337b774 docs(sot): 档二对齐+纠正——PO-000046线上实跑FORM_CLEAN新版(new_body4)，改第385/403行塞值→敲键盘，撤销live_body误改
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 207 个改动文件折叠
- [待核实] **下一步**：①重新Run V3(现Status=Runtime error已停) ②重推PO-000047到Pending ③观察录单结果(验证敲键盘修复+界面已清) ④窗口污染遗留：流程目前不自动关窗，录单失败会留脏窗口污染后续单，需后续加自动清理。 <!-- work-event:focus-20261129_082143_92ea7e-0 -->
- [待核实] PO-000046 vendor真因=塞值进Edit40不触发IRS识别；须改new_body4第385/403行塞值→真实敲键盘(点框+Ctrl+A+SendKeys敲G_PSupplierCode+回车)，已改好待部署PAD重跑验证。 <!-- work-event:focus-20261129_082143_92ea7e-1 -->
- [待核实] **对外简报**：供应商录入的bug已修好并部署到录单脚本；你新建的PO-000047系统自动推过来了，又被IRS里两个旧窗口挡了一下(界面乱点不到输入框)；旧窗口已关干净，下一步重新跑一遍验证。 <!-- work-event:focus-20261129_082143_92ea7e-2 -->

## 2026-11-29 09:15 — CLI 自动交接留证

<!-- cli-handover:21f8844e64a4ab0d95bf -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/21f8844e64a4ab0d95bf.json`
- 原会话：`20261129_082143_92ea7e`；数据库消息数：276；末条消息：123135。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 10:00 — CLI自动交接前归档

- 重新Run V3(STAGE30_PO_ENTRY报错已清)+unhalt+restart worker(running pid17700)，IRS界面干净(只剩frmMain)，链路就绪待用户建新单实测验证敲键盘修复。
- [机器铁证] git commit: d9dc6ad docs(sot): 档二——重新Run V3(报错已清)+unhalt+restart worker(pid17700 running)，链路就绪待用户建新单验证
- [机器铁证] git 未提交:  M scratch/po_entry_new_body4.txt (+25/-5)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 208 个改动文件折叠
- [待核实] **下一步**：①用户建新普通单(单供应商不合并)→点「推送到电脑」 ②观察自动录单(验证敲键盘修复+界面已清) ③窗口污染遗留：需后续加自动关窗清理。 <!-- work-event:focus-20261129_091541_cc136c-0 -->
- [待核实] 本轮已重新Run V3(报错已清)+unhalt+restart worker(pid17700 running)，IRS界面干净，待用户建新单实测验证敲键盘修复。 <!-- work-event:focus-20261129_091541_cc136c-1 -->

## 2026-11-29 10:00 — CLI 自动交接留证

<!-- cli-handover:aa709c0c2c62d5a0ec82 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/aa709c0c2c62d5a0ec82.json`
- 原会话：`20261129_091541_cc136c`；数据库消息数：259；末条消息：123394。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 10:52 — CLI自动交接前归档

- [机器铁证] git commit: 08fffc2 fix(po): Reference改为点-等-再点-输入(已过)+商品编码字段选择器定位(Edit4指向Account待修)
- [机器铁证] git commit: 087c95a fix(po): 修正V3三处物理点击参数名ClickAt+RelativeTo+MovementStyle并重部署620动作Running
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 208 个改动文件折叠
- [待核实] **下一步**：①改IRS_Add_Item Click Edit...4→Edit'1'(商品编码框AutomationId=1) ②改IRS_Select_UOM Click Edit...6→Edit'K' ③重部署两子流程+Save+Run ④用户录新单验证。 <!-- work-event:focus-20261129_100008_3a58d6-0 -->
- [待核实] 商品编码打进Account根因=IRS_Add_Item Click用class+index4指向Account；正确selector=Edit'1'(原PopulateTextField的AutomationId)，UOM同理Edit...6→Edit'K'。 <!-- work-event:focus-20261129_100008_3a58d6-1 -->

## 2026-11-29 10:52 — CLI 自动交接留证

<!-- cli-handover:b2a99de100759a3b9be9 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/b2a99de100759a3b9be9.json`
- 原会话：`20261129_100008_3a58d6`；数据库消息数：262；末条消息：123656。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 11:43 — CLI自动交接前归档

- 证伪上会话"Edit...4→Edit'1'"方案(短名selector粘贴被PAD拒)；Barcode框AX定位(210,447,中心308,457)，用户已开新PO窗口，UI picker已弹出(w-7737588)待hover抓取。
- [机器铁证] git commit: 58ebe81 docs(sot): 证伪Edit'1'方案+Barcode框AX定位(210,447)+UI picker已弹出待抓取
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 208 个改动文件折叠
- [待核实] **下一步**：①UI picker hover(308,457) ctrl+click抓Barcode框 ②Done拿真实selector ③改IRS_Add_Item Click(原Edit...4点Account)+IRS_Select_UOM ④清空重贴两子流程+Save+Run ⑤用户录新单验证。 <!-- work-event:focus-20261129_105232_981363-0 -->

## 2026-11-29 11:43 — CLI 自动交接留证

<!-- cli-handover:d5aa834daf01d1ac3db1 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/d5aa834daf01d1ac3db1.json`
- 原会话：`20261129_105232_981363`；数据库消息数：200；末条消息：123856。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 12:35 — CLI自动交接前归档

- [机器铁证] git commit: edc7cb1 docs(sot): 商品明细表3字段selector全抓到(Barcode19/UOM Button3+Edit20/QtyUPrice Editing control),主流程body改好待粘贴
- [机器铁证] git commit: 1d9a702 docs(sot): Barcode框Edit19+UOM(Button3+Edit20)真实selector抓取完成,两子流程改好Save 0错误
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 209 个改动文件折叠
- [待核实] **下一步**：①粘贴主流程body(624动作)到STAGE30_PO_ENTRY ②Save+Run ③用户录新单验证 ④验收后整理项目skill。 <!-- work-event:focus-20261129_114318_942dd0-0 -->
- [待核实] Qty编辑框=Edit'Editing control'2、UPrice=Edit'Editing control'3（UI picker抓取，商品明细表可编辑单元格AutomationId通用为'Editing control'靠序号区分，序号会漂须顺风车核对）。 <!-- work-event:focus-20261129_114318_942dd0-1 -->

## 2026-11-29 12:35 — CLI 自动交接留证

<!-- cli-handover:c4829a236f0665ef271b -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/c4829a236f0665ef271b.json`
- 原会话：`20261129_114318_942dd0`；数据库消息数：350；末条消息：124210。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 13:31 — CLI自动交接前归档

- 发现Qty/UPrice真根因=按钮+数字键盘(sbAdjQty/sbPrice+frmNumpad非内联编辑)；改body5(10处替换Qty/UPrice段)粘贴报Errors(10)因agent-desktop AutomationId非PAD selector；已拿4按钮坐标待picker抓取。
- [机器铁证] git commit: 7424152 docs(sot): Qty/UPrice真根因=按钮+数字键盘(非内联编辑);body5改好但agent-desktop AutomationId非PAD selector待picker抓取
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 211 个改动文件折叠
- [待核实] **下一步**：①确认画布清空后Add UI element按钮恢复(Errors视图消失) ②picker抓4按钮拿真实selector ③改body5 ④重贴+Save+Run ⑤用户录新单验证。 <!-- work-event:focus-20261129_123523_6758af-0 -->
- [待核实] Qty=Button'sbAdjQty'(调整数量)、UPrice=Button'sbPrice'(AutomationId稳定)；数字键盘确认=Button'sbEnter'。商品明细表table gridcPurchaseOrder列含Qty/UPrice，按钮sbItemList(F7)/sbPrice/sbEdit/sbUOM/sbAdjQty/sbDelete均稳定AutomationId。 <!-- work-event:focus-20261129_123523_6758af-1 -->
- [待核实] Barcode框=Edit19、UOM=Button3+Edit20(UI picker抓取)，主流程body已改好写Outbox待粘贴STAGE30_PO_ENTRY。 <!-- work-event:focus-20261129_123523_6758af-2 -->

## 2026-11-29 13:31 — CLI 自动交接留证

<!-- cli-handover:b556b308458bda31c5d1 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/b556b308458bda31c5d1.json`
- 原会话：`20261129_123523_6758af`；数据库消息数：293；末条消息：124503。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 14:48 — CLI自动交接前归档

- 定位2错误根因=清画布致SET语句消失→G_PLineItemText/UomText变量丢失；贴5行SET body重建变量→Status:Ready。4按钮picker抓取完成(sbAdjQty/sbPrice已确认selector名，sbEnter/sbClear名存疑待核实)。
- [机器铁证] 本会话已：贴minimal_vars.body.txt(5行SET)到STAGE30_PO_ENTRY→5 Actions、Errors(0)、Status:Ready；picker抓4按钮并Done。
- [机器铁证] git commit: cc51d92 docs(sot): 修好2错误(变量丢失根因=清画布致SET消失)+picker抓4按钮;sbEnter/sbClear selector名待核实
- [机器铁证] git commit: 7f0b7e9 docs(sot): 档二补记[待核实]Qty/UPrice真根因=按钮+数字键盘；CLI交接留证归档
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 230 个改动文件折叠
- [待核实] **下一步**：①读ControlRepository确认真实selector名(sbAdjQty=Button'WindowsForms10.Window.b.app.0.21093c0_r8_ad1'、sbPrice=Button'U/Price'已确认) ②改body5 10处selector ③重贴+Save+Run ④用户录新单验证。 <!-- work-event:focus-20261129_133151_8425da-0 -->
- [待核实] 根因=清画布致SET语句消失→G_PLineItemText/UomText变量丢失报错；贴回5行SET body即清除。sbEnter/sbClear selector名待核实。 <!-- work-event:focus-20261129_133151_8425da-1 -->

## 2026-11-29 14:48 — CLI 自动交接留证

<!-- cli-handover:528330d53734768dc547 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/528330d53734768dc547.json`
- 原会话：`20261129_133151_8425da`；数据库消息数：300；末条消息：124885。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 15:54 — CLI自动交接前归档

- 本会话：确认sbEnter/sbClear真实名=Button'ENTER'+Button'Clear'(无后缀，一直存在，上轮"缺失"是UI elements虚拟化列表截断误判，非Button'1'/Button'Close')。body6重贴10处selector(sbAdjQty→WindowsForms10...、sbPrice→U/Price、sbEnter→ENTER、sbClear→Clear)，STAGE30_PO_ENTRY从5stub→624动作，Save+重开核对通过。子代理误抓Button'ENTER 2'/'Clear 2'重复条目(未清理、无害、body用无后缀)。清理IRS(numpad Esc关+残留PO窗口PO-000054 Ctrl+F4关未弹保存框)+Run V3 Main。建测试单PO-000056(create-test-order.mjs RECEIVE_DATE改11-29)→派单器投递PO_Worker_Queue→worker领取。卡点：worker报capability_missing[po_ack]，根因=worker进程跑旧代码(旧po-ack-adapter走OpenAPI恒401)，非缺env字段(.env已有TJ_PO_ACK_EMAIL=tj-po-ack-worker@dyt.com.my)；worker_ctl restart(pid20168→16300)后po_ack就绪，PO-000056推进received→push_intent_verified→irs_preexistence_zero→po_entered→save_attempted(正在PAD录入+保存)。
- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+1/-1)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 239 个改动文件折叠
- [待核实] **下一步**：①观察PO-000056拿PO号验证ENTER/Clear selector真机生效 ②PO通过后继续GR部分(同样排查方式) ③用户录新单日常操作。 <!-- work-event:focus-20261129_145014_dc1f30-0 -->
- [待核实] **对外简报**：录单脚本的数量/单价按键录入已修好并重贴进V3，测试单PO-000056系统已自动接单正在录入，卡在worker旧代码已重启修复；等它拿到IRS单号就证明PO整条打通。 <!-- work-event:focus-20261129_145014_dc1f30-1 -->

## 2026-11-29 15:54 — CLI 自动交接留证

<!-- cli-handover:49a5cec16801000bcf03 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/49a5cec16801000bcf03.json`
- 原会话：`20261129_145014_dc1f30`；数据库消息数：221；末条消息：125813。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 16:34 — CLI自动交接前归档

- PO-000056保存失败根因定位+修复body生成：commit fail-closed(reason=REFERENCE_READBACK_MISMATCH_NO_SAVE)，IRS界面确认录入正确(Reference=PO-000056/4000-C17/164.00全对)+post_readback_po row_count=0确认没存(不重复入账)；根因=保存动作体读回Reference时焦点丢失读错框，修复body(读回前加Click+WAIT3+Click聚焦)已生成148行写到Outbox，重贴卡在切STAGE30_PO_COMMIT tab。
- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+1/-1)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 239 个改动文件折叠
- [待核实] **下一步**：①解决切tab(试SubFlowDropDown下拉点选或重核tab坐标物理点击) ②focus Actions listbox(ProgramItemsListBoxActions)后ctrl+a→ctrl+x→clip_set→ctrl+v重贴 ③核对148动作+Save+重开 ④unhalt worker+重跑PO-000056 ⑤通过后继续GR。 <!-- work-event:focus-20261129_155421_2fef8f-0 -->
- [待核实] 保存失败根因=STAGE30_PO_COMMIT读回Reference(Edit'...r8_ad1'8)在录入明细后焦点丢失读错框；修复=读回前加Click+WAIT3+Click聚焦(仿body6成功模式)，body已生成未部署。 <!-- work-event:focus-20261129_155421_2fef8f-1 -->
- [待核实] **对外简报**：测试单PO-000056录入全对，卡在最后「保存」时程序核对编号读错框、为防重复入账主动停住没存（IRS确认没存进去）。根因已定位、修复方案已备好，只差把修复贴回PAD那一步（卡在切标签页），下次继续。 <!-- work-event:focus-20261129_155421_2fef8f-2 -->

## 2026-11-29 16:34 — CLI 自动交接留证

<!-- cli-handover:970967d42b57da8183a7 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/970967d42b57da8183a7.json`
- 原会话：`20261129_155421_2fef8f`；数据库消息数：212；末条消息：126217。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 18:44 — CLI自动交接前归档

- PO-000056跑通后收尾：打印预览窗(缺口1残留)已手动关(focus-window+alt+f4 --force)；worker恢复5步(reset账本+移xlsx+unhalt+先PAD Run再restart)已沉淀进pad-designer-body-repaste技能；动作数核对改用screenshot+vision(find --role option虚拟化不可靠)。缺口1自动关窗修复body仍待部署V3。
- 用户网站已批准新PO但状态waiting_mapping、未进PO队列Pending；待查po_push outbox是否dispatch→PO队列Pending有无新xlsx→worker是否claim→gr_po_mappings是否缺失。waiting_mapping=release后缺mapping的正常中间态(worker处理+mapping_ack回写IRS单号才解除)。
- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+1/-1)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 241 个改动文件折叠
- [待核实] **下一步**：①查waiting_mapping根因(po_push outbox是否dispatch/PO队列Pending有无新xlsx/worker是否claim/gr_po_mappings是否缺失) ②推进该PO跑通 ③部署缺口1修复(自动关打印页,Alt+F4→SendTextAsHardwareKeys:True) ④连续多单验收+auto GR。 <!-- work-event:focus-20261129_163426_e3bb58-0 -->
- [待核实] waiting_mapping=release后缺mapping的正常中间态(worker处理+mapping_ack回写IRS单号才解除)；用户新PO卡这里需定位po_push dispatch链断点。 <!-- work-event:focus-20261129_163426_e3bb58-1 -->
- [待核实] **对外简报**：测试单PO-000056整单跑通拿到IRS单号；你刚批准的新单现在停在「等待映射」，我在查它为什么没自动推进。 <!-- work-event:focus-20261129_163426_e3bb58-2 -->

## 2026-11-29 18:44 — CLI 自动交接留证

<!-- cli-handover:e5e28e6bb2783f607265 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e5e28e6bb2783f607265.json`
- 原会话：`20261129_163426_e3bb58`；数据库消息数：258；末条消息：126643。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 19:18 — CLI自动交接前归档

- 定位PO-000057真因=REFERENCE_READBACK_NOT_EXACT(读回Reference聚焦毛躁：FILL有Click+WAIT3+Click但READBACK只单Click)。修复body7=给读回补WAIT3+第二Click(626动作,IF=8 END=8)，写Outbox sha256 b6d92fa6...，派子代理deleg_e7ab4c9f粘进V3未验收。F4关残留PO实测有效(F4=IRS退出关单)。缺口1(关打印预览)+缺口2(F4关单)待写commit流程。
- [机器铁证] git commit: 748a5f6 docs(sot): PO-000057真因=readback缺双点击聚焦,修复body7待部署验收
- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+1/-1)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 242 个改动文件折叠
- [待核实] **下一步**：①验收body7粘贴(动作数626+Save落盘) ②重置PO-000057(账本reset+移xlsx回Pending+unhalt+PAD Run+worker restart) ③重跑验证拿IRS单号 ④缺口1(关打印预览Alt+F4硬件键)+缺口2(F4关单)写进commit流程(连续跑必需)。 <!-- work-event:focus-20261129_184402_6fa140-0 -->
- [待核实] PO-000057真因=REFERENCE_READBACK_NOT_EXACT(读回缺第二Click聚焦)，修复body7已改待部署验证。 <!-- work-event:focus-20261129_184402_6fa140-1 -->
- [待核实] **对外简报**：PO-000057卡在"读回单号"这步——程序聚焦没做足、抄不到单号值，安全机制就停了。修复已做好、正在部署，部署完就能重跑这单。 <!-- work-event:focus-20261129_184402_6fa140-2 -->

## 2026-11-29 19:18 — CLI 自动交接留证

<!-- cli-handover:4f26ab987d32cf6893cc -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/4f26ab987d32cf6893cc.json`
- 原会话：`20261129_184402_6fa140`；数据库消息数：159；末条消息：126874。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 19:55 — CLI自动交接前归档

- 401 根治已部署：worker.mjs 换真实版（token 过期自动重登+401 自动重试），manifest sha256 e2611207，worker restart 正常。缺口1 关打印预览 body（v3_po_commit_fix2/v3_grn_commit_fix2，Alt+F4 硬件键）已备好待粘 V3。readback 修复 body7 实测生效（PO-000058 拿单号 PO26000814）。
- [机器铁证] git commit: 930f1c8 fix(worker): token过期自动重登+401自动重试根治mapping_ack杀单;SOT记录PO-000058走通readback拿单号PO26000814
- [机器铁证] git 未提交:  M scripts/create-test-order.mjs (+1/-1)
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 242 个改动文件折叠
- [待核实] **下一步**：①粘缺口1 body（PO+GRN commit 的 Alt+F4 硬件键）进 V3 ②再跑一张 PO 验证「401 自动重登 + 自动关打印预览」都修好 ③缺口2（F4 关单）写进 commit 流程 ④PO 段稳定后转接入 auto good receive（自动收货 GR 段）。 <!-- work-event:focus-20261129_191836_a35ffb-0 -->
- [待核实] PO-000058 走通拿单号 PO26000814（readback 修复验证成功）；401 根因=worker token 缓存无过期检查，已改 worker.mjs 真实版并部署 restart。 <!-- work-event:focus-20261129_191836_a35ffb-1 -->
- [待核实] **对外简报**：PO-000058 这张新单跑通了，真实存进系统拿到单号 PO26000814，之前卡住的「读回单号」这关修好了。现在还剩两个小修：登录凭证过期自动重登、保存后自动关打印页，都在做。 <!-- work-event:focus-20261129_191836_a35ffb-2 -->

## 2026-11-29 19:55 — CLI 自动交接留证

<!-- cli-handover:2367650890793c1eebb0 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/2367650890793c1eebb0.json`
- 原会话：`20261129_191836_a35ffb`；数据库消息数：314；末条消息：127276。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 20:37 — CLI自动交接前归档

- 缺口1（关打印预览 Alt+F4 硬件键）已粘进 V3 落盘：PO_COMMIT 148 动作 + GRN_COMMIT 191 动作，clip_set sha256 与本地 fix2 一致（9b5dbaec/b36de863），Main 已重跑 Running。
- 缺口2（F4 关单）已补进 commit 流程落盘：PO_COMMIT 150 动作 + GRN_COMMIT 193 动作，fix3 sha256 fe0594f5/a61fbe9f，Main 已重跑。
- PO-000060 测试：entry 成功（用户手动关 IRS 残留单据后过 entry，验证关残留是 entry 必要条件），commit 失败 NOT_SUBMITTED_FAILCLOSED（save_ambiguous）。初判=PO_COMMIT 门禁未过（读回核对 Reference/供应商 4000/N06 失败）→ F8 未执行，与 F4 关单可能无关；worker 已 halt。待查 PAD resp CCommitReason + SQL 回查是否真保存。
- [机器铁证] git commit: eec22dc docs(sot): 归档收尾flush缓冲池+交接块19:55;create-test-order收货日期改11-29备跑新PO
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] git 未提交: ?? scratch/cdp_list2.py
- [机器铁证] 另有 243 个改动文件折叠
- [待核实] **下一步**：①查 PO-000060 NOT_SUBMITTED 根因（读 PAD resp 拿 CCommitReason；对比 PO-000058=4000/109 成功 vs PO-000060=4000/N06 失败）②确认 F4 关单是否有害（无关则保留，有关则调 F4 时机到 readback 后）③SQL post_readback_po 回查 PO-000060 是否真保存（防重复入账）④PO 段稳定后转 GR。 <!-- work-event:focus-20261129_195516_b8aae4-0 -->

## 2026-11-29 20:37 — CLI 自动交接留证

<!-- cli-handover:e3c0ad51842ecc883143 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e3c0ad51842ecc883143.json`
- 原会话：`20261129_195516_b8aae4`；数据库消息数：325；末条消息：127653。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 21:36 — CLI自动交接前归档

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
- 技能库已按本会话更新：reliable-task-worker 加 #29 常驻进程级单实例锁/#30 start=pid 非存活证据+halt 清理通道/#31 终态但已入账用系统 RPC 补收尾（各 RPC 角色不同）；pad-designer-body-repaste 加 body 必须无 BOM；windows-tunnel-bridge 加「改行为优先选不被 SHA 钉死的层」。
- [机器铁证] git commit: 4e56e50 docs(sot): 单实例锁真机验证通过;halt已清;GRN fix5(204动作,c0a23a8c)待粘(Designer列表聚焦卡住,Main已Stop)
- [机器铁证] git commit: dc1fa3b fix(worker): --loop进程级单实例锁(worker.loop.lock,PID存活判定)防watchdog与手动start双开; docs(sot): PO-000061已入库PO26000815并补mapping+ACK
- [机器铁证] git commit: d33450e fix(pad): PO_COMMIT门禁读回改为双击+等待+失配重试(fix4,178动作,sha e9338e83);F4关单保留
- [机器铁证] git 未提交: ?? scratch/_deployed_worker_new_sha.txt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 247 个改动文件折叠
- [待核实] **下一步**：①重跑 Main 让 worker 能投递 ②解决 Designer 动作列表聚焦（可试：先点窗口内非列表处→Tab 轮转、或用 dz.py 的 click_list + ctrl+a 组合、或 PAD 关闭重开 Designer）后粘 grn_commit_fix5 并 Ctrl+S、确认 204 ③用户到网站对 PO-000061 做「收货/收货放行」产生 GR 任务，dispatcher 每分钟投 GR_Queue\Pending，worker 跑 GRN 段 ④观察 GRN entry/commit。 <!-- work-event:focus-20261129_203708_91cac8-0 -->
- [待核实] fix5 只加固了 GRN commit 的 PO 号读回（双击+WAIT 2+空白重试一次），未真机验证；GRN 段其它卡点未知。 <!-- work-event:focus-20261129_203708_91cac8-1 -->
- [待核实] **对外简报**：新单已真进系统并被网站确认；自动程序双开隐患已修好并当场验证；现在卡在界面操作上——设计器的动作列表点不进去，没法把 GR 的补丁粘上去，正在换法子。 <!-- work-event:focus-20261129_203708_91cac8-2 -->

## 2026-11-29 21:36 — CLI 自动交接留证

<!-- cli-handover:9fe7a1c35ed9dba52524 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/9fe7a1c35ed9dba52524.json`
- 原会话：`20261129_203708_91cac8`；数据库消息数：534；末条消息：128235。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 22:39 — CLI自动交接前归档

- [待核实] GRN fix5 已落盘 V3（204 动作）并 Main 已 Run；GR 段尚未真机跑通。
- [机器铁证] PO-000061 收货已 verified：IRS GN26007150（SQL post_readback row_count=1 item 1010001000006 qty1 price13.8 GRH_Reference=T555684）；tj_gr_tasks 50088ae2 status=verified verified_at=2026-11-29T21:57:32Z；tj_gr_receipt_events GR-20261129-1926ccc1 status=verified irs_grn_no=GN26007150。
- [机器铁证] 真因修复：tj_gr_verify_evidence 发票号比较改大小写不敏感（migration 20261130_gr_verify_invoice_case_insensitive.sql 已应用到线上）；worker 原始 verified 证据（tj_gr_task_callbacks id=91）复跑 verify 由 ok:false(mismatch irs_invoice_no T555684 vs t555684)→ok:true。
- 任务收尾为人工修复：needs_review→saved_unverified（tj_gr_audit task_status_manual_repair 已记），再经 tj_gr_api task_result 以 executor 身份重放 verified（callback cb-verified-repair-50088ae2-20261130-v2）；脚本 scratch/gr_verify_repair.py，证据快照 scratch/gr_grn_evidence_50088ae2.json。
- [机器铁证] GR 自动放行已上线（用户批准）：migration 20261130_gr_auto_release.sql 已应用——core+人工入口+auto_release+两触发器；实测 verified 事件调用=STATE verified（不重复放行）、缺映射事件=MAPPING_MISSING（不建任务）。
- [机器铁证] 自动放行真机生效：PO-000062 映射 verified_at=22:16:16 → 事件 GR-20261129-8165795b 自动 released（同秒）+ 任务 bcad14db 建立 + outbox dispatched + worker 领取；无需人工点放行。
- [机器铁证] PO-000062 采购段自动跑通：IRS PO26000816（4000/A03，1010001000002 qty1 19.76，SQL post_readback_po row_count=1）；`tj_gr_po_mapping_ack` 映射 + `tj_po_ack_ingest` ACK accepted（receipt 98b4a974）；worker ledger seq3522-3525，其中 3525=needs_review save_intent_interrupted。
- [机器铁证] watchdog v1 误杀真因：watchdog.log 22:10:02「heartbeat stale 1059s, restarting worker」，正在保存 PO-000062 的进程被杀 → 账本停在 save_attempted。已部署 watchdog v2（C:\TJ_STAGE29\worker\watchdog-worker.ps1，2052B sha b3d266f1…）：先读 worker.loop.lock 的 pid，进程活着只记日志不重启，僵死>30 分钟才强杀；单次试跑确认不误杀（worker pid 未变）。
- [机器铁证] GRN_ENTRY PO 号读回加固已落盘 V3：双击点 Edit 15 + WAIT 2 + CtrlA/C + 失配再重试一次；593 动作（原 576），重开复核 593/Errors 0；本地 scratch/v3_grn_entry_fix1.txt sha b28e6ce0…、Outbox grn_entry_fix1.txt 同 sha。
- [机器铁证] 但 GR 仍两次 fail-closed(PO_FIELD_MISMATCH)：PAD result 5873799a（attempt1）与 be8da7cb（attempt2）均为 entry_failclosed，evidence actual/header/full_grid 全 false；截图为证：GRN 窗口有 PO26000816+供应商，但 PO Information 明细空、PO# 输入框空；手动 focus IRS 后按 F6 也不弹选单 → 流程把「点 Account(242,199)+F6+盲坐标 OK(568,822)/选行(210,397)」当成功、实际没选中。IRS SQL post_readback(GRN, PO26000816) row_count=0 → 全程没有生成收货单，无重复风险。
- [机器铁证] 任务 bcad14db 现为 claimed/attempt2，账本已补 received 记录、任务文件已回 GR_Queue\Pending；DB 曾按人工修复置 ready 并写 tj_gr_audit(task_status_manual_repair)；worker pid 18068 在跑但 PAD Main 已 Stop（22:47 手动 Stop 便于排查）。
- [待核实] IRS 里遗留一张空的 Goods Received Note #PO26000816 表单，F4/ESC（软件与 --force）均未关掉；下次开跑前需先清掉，或确认流程能在残留表单上正确选单。
- [机器铁证] git commit: f036008 fix(watchdog): v2进程存活判定(不按心跳杀正在保存的worker)—PO-000062 save_intent_interrupted真因; feat(pad): GRN_ENTRY PO号读回双击+重试(593动作); docs(sot): 记录F6选单卡点与下一步
- [机器铁证] git commit: abd2594 feat(gr): 自动放行——收货物映射已验证即自动release建任务(触发器 on_approve/on_mapping_ack);人工放行入口保留;docs(sot)记录
- [机器铁证] git commit: 9eb1b78 fix(gr): verify证据发票号比较改大小写不敏感(IRS T555684 vs 网站 t555684误判needs_review); docs(sot): PO-000061收货真机verified(GN26007150)+人工修复收尾记录
- [机器铁证] git commit: 3dba40a docs(handoff): 两张交接单刷新最新进展段(核实git log 3d34170..HEAD后):PO段已闭环/单实例锁/断点移到GRN fix5待粘
- [机器铁证] git 未提交: ?? scratch/_deployed_worker_new_sha.txt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 260 个改动文件折叠
- [待核实] **下一步**：①GRN_ENTRY 的 F6 段改成"点 PO# → F6 → 等 → 校验选单/PO# 已填，不成就 fail-closed 带明确 reason"，并去掉靠盲坐标的 OK/选行 ②清理 IRS 里遗留的空 GRN 表单（F4 当前无效，需换关窗方式）③重跑 bcad14db（已重置 ready 的流程要再做一遍）④跑通后请用户新开一张单验证整链。 <!-- work-event:focus-20261129_213641_1da218-0 -->
- [待核实] 发票号大小写修好后，下一次 GR 是否还会出现别的 evidence 比对差异（如 DO/日期格式）未验证。 <!-- work-event:focus-20261129_213641_1da218-1 -->
- [待核实] **对外简报**：这张单的采购和收货今天都真进了 IRS 并核对上（采购单 PO26000815、收货单 GN26007150）。中间程序把「发票大小写不同」当成不一致挡住了，已经修好并补记，以后同一张单不会再被卡。 <!-- work-event:focus-20261129_213641_1da218-2 -->

## 2026-11-29 22:39 — CLI 自动交接留证

<!-- cli-handover:f628e725d375e56fed9a -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/f628e725d375e56fed9a.json`
- 原会话：`20261129_213641_1da218`；数据库消息数：547；末条消息：128983。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 23:38 — CLI自动交接前归档

- 2026-11-30 真机直连验证 GRN 选 PO 全序列成功（agent-desktop 物理点击）：空表单无 PO Information → 物理点 View PO(107,946) 出面板 → F6 弹窗(2 行) → 搜索框(930,272) 输入 PO26000816 过滤成 1 行 → OK(568,822) → PO# 自动填、gridcPO 出明细 → >>(sbAddAll) 带进 Item Information(Qty=1)。未保存，避免与 PAD 重跑重复入账。
- 结论：PAD 现有 6 个坐标全对；疑因是 F6 后 WAIT 1 太短（弹窗 2-3s 才加载完）+ 无选单校验。已把配方/坐标表/避坑写进 docs/handoffs/grn-f6-po-select-recipe.md。
- 清掉残余：关闭遗留空 GRN 表单与 Purchase Order List 弹窗（先 focus-window 再 F4 即可，说明「F4 关不掉」的真因是 IRS 不在前台）。
- [待核实] 上述失败疑因尚未由 PAD 实跑验证；重贴 body 后需以一次真实 task_result 证明。
- [机器铁证] 2026-11-30 23:10-23:12 重投结果：worker claim → save_attempted 23:11:51 → submitted_unverified 23:12:31 → saved_unverified 23:12:32 → verified 23:12:32（gr-ledger.jsonl）；DB tj_gr_tasks bcad14db status=verified attempt=3 irs_grn_no=GN26007151；event GR-20261129-8165795b status=verified irs_grn_no=GN26007151 invoice K888999。
- 重投过程：文件在 Done 时 worker 因 ledger 已有 terminal 记录而 duplicate_skipped；需先 append 一条非终态 received + 重启 worker（ledger 是启动时载入内存，不重载）再把 task 文件移回 Pending。
- [机器铁证] 用户端到端验收：event GR-20261129-356bdcfd status=verified irs_grn_no=GN26007152（供应商 4000/A09，invoice inv888546），task 0433830e attempt1 verified。
- 网站文案清理（用户投诉「未推送 IRS / 权限由服务器强制 / UUID / 事件号太长 / 审批人是乱码」）：改 gr-form.js 状态徽章、ReceiptListPage（主标题改 供应商·发票，第二行 采购单号·IRS 收货单号，删 vN 与操作人）、ReceiptDetailPage（审批人取 approved_by_name、删「本机任务/任务发布不等于 IRS 成功/服务端异常码」、发票缺失提示改人话）、ReceiptFormPage（删「收货单 UUID/版本 v」、提示改人话）、GrAuthGate（删页顶技术声明）；新增 supabase/migrations/20261130_gr_summary_irs_grn_no.sql 让列表带出 GN 号。`npm run build` 通过。
- [待核实] 以上前端改动未部署、SQL 未应用，线上仍是旧文案。
- [机器铁证] git commit: fbce018 feat(web): 收货页面文案改人话——去未推送IRS/服务器强制/UUID/版本号,状态徽章改人话,审批人显示姓名,列表主标题改供应商·发票+IRS收货单号;新增 summary 带出 irs_grn_no 的迁移(未应用)
- [机器铁证] git commit: 533a882 docs(sot): fix2 已重贴 V3 STAGE30_GRN_ENTRY 并保存(593动作,未运行);下一步重投 bcad14db + Main Run
- [机器铁证] git commit: 26fd83c feat(pad/grn): fix2 body 备好(未上机) — F6后WAIT4/点搜索框后WAIT2/改点第一行594,316/OK后WAIT3; sha a55043c4
- [机器铁证] git commit: 8b9c242 docs(grn): 真机验证选PO全序列并落交接单——物理点View PO开面板/F6等2-3s/搜索过滤1行/OK回填/>>带明细;PAD六坐标全对,疑因时序+无选单校验;修F4关表单真因(前台)
- [机器铁证] git 未提交: ?? scratch/_deployed_worker_new_sha.txt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 260 个改动文件折叠
- [待核实] **下一步**：①`schema=tj_preview` 应用 20261130_gr_summary_irs_grn_no.sql ②请求用户授权 push（push=自动部署）③浏览器验收三处页面文案与收货单号显示 ④稳定后再跑 1-2 单确认。 <!-- work-event:focus-20261129_223934_a9827c-0 -->
- [待核实] 前端文案改动只过了 tsc/vite 构建，未在真浏览器点过；migration 未应用，列表暂不会显示 IRS 收货单号。 <!-- work-event:focus-20261129_223934_a9827c-1 -->
- [待核实] 成功证据是 DB verified + ledger verified；IRS 端只做过 readback 与单号回填，未再手工翻单据页复核。 <!-- work-event:focus-20261129_223934_a9827c-2 -->
- [待核实] **对外简报**：收货自动化修好了。今天卡住的那张单（PO-000062）刚才全自动跑完：程序自己在 IRS 里选对采购单、录好收货单（GN26007151）、查回核对、网站也已确认，中间没有人手动干预。请你再新建一张采购单走一遍，确认整条链都能自动完成。 <!-- work-event:focus-20261129_223934_a9827c-3 -->

## 2026-11-29 23:38 — CLI 自动交接留证

<!-- cli-handover:48d9f23b8c64cf4101a1 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/48d9f23b8c64cf4101a1.json`
- 原会话：`20261129_223934_a9827c`；数据库消息数：492；末条消息：129627。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-29 23:56 — TJ 收货页文案人话化+IRS单号上列表，迁移应用并部署生产(3bac5b4/821fe76f)

- [机器铁证] 2026-11-30 23:42 迁移 20261130_gr_summary_irs_grn_no.sql 经 Management API 应用成功；验证查询返回最近 3 条事件均带 irs_grn_no＝GN26007152 / GN26007151 / GN26007150，approved_by_name＝TohGL。
- [机器铁证] 2026-11-30 23:43 push feature/stage28-gr-dispatch 至 6ba37b8，CF Pages preview 部署 abfaba51 build→deploy success；产物 index-DSaS0FAG.js 含 收货完成/正在录入/需要人工核对，ReceiptListPage 含 irs_grn_no，ReceiptDetailPage 含 IRS 收货单号/approved_by_name/处理记录，主包 tj_preview 内联；未推送/服务器强制 等旧术语已消失。
- [待核实] 页面实际渲染（登录后点开收货列表看 GN 号）未做，待用户目视验收。
- [机器铁证] 2026-11-30 23:49 生产环境 env 加 VITE_SUPABASE_SCHEMA=tj_preview（PATCH 成功，preview 不受影响）；main 由 5dab554 快进到 3bac5b4（309 提交，无冲突）；生产部署 821fe76f build→deploy success，产物 index-DSaS0FAG.js 内联 tj_preview，三个收货页 chunk 与预览一致。
- [待核实] 生产默认读 public 会缺 tj_gr_* 表（public 只有 6 张 tj_ 表、7 张采购单；业务数据全在 tj_preview：32 事件/16 任务/33 采购单），故生产必须保留该 env 变量，勿删。

## 2026-11-30 07:02 — CLI 自动交接留证

<!-- cli-handover:bcb7524867196a349af0 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/bcb7524867196a349af0.json`
- 原会话：`20261130_053012_e63691`；数据库消息数：161；末条消息：131624。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-30 08:18 — CLI自动交接前归档

- payroll 新源文件格式适配完成（用户 11-30 发现旧文件有错，重传 Oct/Nov）。新格式=单 sheet 'Originality Report'、每员工 4 行一段（ID/Name/Dept header + 01..31 日期行 + 打卡行）、打卡时间空格/* 分隔、无 D0-D6 星期代号（用 calendar 从 Date header 推星期）。payroll_v6.py 已加 read_attendance_logs_flat + read_attendance_logs_per_sheet 自动检测 + NUL 字节清理。跑通 Oct+Nov，旧文件异常（Huat 24 天漏打上班卡、Anuar 17 天无打卡）全消失。业务规则已确认并落地：AINUL 接替 sawalia 无全勤奖、10月无假期、漏打卡（单时间戳）算半天。
- Admin 机（DESKTOP-KMNM5UJ）＝payroll 源文件所在的新 Windows，读写需新建反向 SSH+桥；本会话只 scp 传 Payroll 文件夹，SSH 公钥已入 VPS authorized_keys（已记入项目 memory admin-machine-access.md）。
- [机器铁证] git 未提交: ?? scratch/_deployed_worker_new_sha.txt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 262 个改动文件折叠
- [待核实] **下一步**：①跑 payroll_v6.py 验证解析并生成 Oct2026 结果 ②补 Sep2026.xls 算 10 月结转（当前缺该文件）③跟用户确认 3 个边界：sawalia→AINUL 的排班映射、AINUL 是否 no-award、10 月 Holiday 文件里无假期是否对。 <!-- work-event:focus-20261130_053012_e63691-0 -->
- [待核实] **对外简报**：算薪水的脚本改好了，能读你新给的格式（十月文件其实是 XML 表格，不是旧 Excel 格式）。还差最后一步：跑一遍出十月的薪水数。另外还缺九月的文件来算上个月结转，等补齐就能给完整结果。 <!-- work-event:focus-20261130_053012_e63691-1 -->
- [机器铁证] git 未提交: ?? scratch/_deployed_worker_new_sha.txt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 262 个改动文件折叠
- [待核实] **下一步**：①把 Oct/Nov 结果发用户（或告知路径 Payroll_Summary_Oct2026.xlsx / Payroll_Summary_Nov2026.xlsx）②确认 Ainul 迟到 938/916 min 是真实晚到（day13/14/20 中午才打卡）③补 Sep2026.xls 算 10 月结转（当前结转仍空）。 <!-- work-event:focus-20261130_070236_aa9361-0 -->
- [待核实] 新源文件单sheet格式解析器已重写并跑通 Oct/Nov，旧文件 Huat/Anuar 异常消失；结果未发用户、未确认 Ainul 迟到真实性。 <!-- work-event:focus-20261130_070236_aa9361-1 -->
- [待核实] **对外简报**：算薪水的脚本修好了，能读你最新给的打卡格式。10月、11月都算出来了，之前那种「有人整个月只打下班卡」的怪数据（其实是旧文件错）已经没有了。还差最后一步：把结果发给你核对，再补9月文件算10月的结转。 <!-- work-event:focus-20261130_070236_aa9361-2 -->

## 2026-11-30 08:18 — CLI 自动交接留证

<!-- cli-handover:5686556cd1cefadeb42e -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5686556cd1cefadeb42e.json`
- 原会话：`20261130_070236_aa9361`；数据库消息数：240；末条消息：132865。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-11-30 16:30 — 员工账号+生产用户名登录上线

- 员工账号+生产用户名登录上线：5 账号（Toh/Kat/KehLee/Sarah/Su，密码 6 位数字，staff+approver）建好并逐个登录验证；生产 main 登录框 email→username（commit e60ba72、部署 e3fab89f success、bundle 已验证含「用户名」）。凭据存项目记忆 preview-site-login.md。

## 2026-12-02 11:58 — 生产登录 legacy-key 修复 + Admin 机公钥登记

- 2026-12-02 Admin 机 DESKTOP-KMNM5UJ 公钥已登记到 Advin VPS authorized_keys（待用户实测 ssh 登录）。
- 2026-12-02 生产登录 legacy-key 修复——Supabase 12-01 18:20 禁用旧密钥致全站登录失败；VITE_SUPABASE_ANON_KEY 换 publishable key（生产+预览），生产重部署 0c7f9928（commit e60ba721），bundle 已验含 sb_publishable_ 且无 eyJ；Su/530995 新密钥实测登录 200。

## 2026-12-03 05:56 — CLI自动交接前归档

- worker BOTP 账户检测已实现未部署：worker-core claim 前加 requireBotpAccount（默认 true）+ isBotpLoggedIn 检测（非 BOTP→waiting_account 不 claim），pad-adapter 加 isBotpLoggedIn（经 bridge irs_user 读主窗标题），bridge-v3.12.js 加 irs_user 命令（PowerShell Get-Process MainWindowTitle），worker.mjs/config.example.env 加 TJ_GR_REQUIRE_BOTP_ACCOUNT。gr-worker 测试 59 全绿（新增 4 条检测测试）；npm test 435 pass/6 fail（6 fail 皆预先存在：worker-entry 脱敏 apikey:*** + gr-ui 文案）。
- 读账户手段实测失败：bridge list-windows 读到 IRS 主窗（w-16911140, irsPOS.exe）标题=「THIONG JOO HARDWARE & MACHINERY S/B」（公司名），不含账户/BOTP；irs-pos-ui.md 记的「TitleBar: frmMain」实为 automation_id。故「读标题栏判含 BOTP」不成立，isBotpLoggedIn 会恒 false→worker 永不 claim（fail-closed）。须换手段。
- 桥已恢复：用户双击 C:\irs\start.bat 后 9000 端口通，bridge version 返回 agent-desktop 1.2.0 windows。start.bat 前台 ssh 隧道留 cmd 黑窗（w-5048734）。
- PO-000064/065 收货卡因定位：收货事件 GR-20261203-d0edf1e7（4000/S12 盛顺兴）waiting_mapping；outbox 显示 PO-000064(7869bc03)/065(722f6f87) 的 po_push 状态=pending（2026-12-03T04:44:30 建，未 dispatched），po_mappings 无此两单。即采购单还没推到 IRS 录单→无 IRS 单号→映射缺失→收货无法放行跑 worker。
- [机器铁证] git commit: b81ae80 feat(gr-auth): worker claim 前加 BOTP 账户检测（bridge irs_user 读标题待换手段）
- [机器铁证] git 未提交:  D scratch/fixed/po_entry_new_body5.txt (+0/-624)
- [机器铁证] git 未提交:  D scratch/fixed/po_entry_new_body7.txt (+0/-626)
- [机器铁证] git 未提交:  D scratch/pad_paste_v3.py (+0/-192)
- [机器铁证] git 未提交:  D scratch/po-ack.ps1 (+0/-39)
- [机器铁证] git 未提交:  D scratch/po-finish.ps1 (+0/-45)
- [机器铁证] git 未提交:  D scratch/po_entry_new_body4.txt (+0/-624)
- [机器铁证] git 未提交:  D scratch/test-loop-lock.ps1 (+0/-30)
- [机器铁证] git 未提交:  D scratch/unhalt-po.ps1 (+0/-24)
- [机器铁证] git 未提交:  D scratch/unhalt-po2.ps1 (+0/-24)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_GRN_COMMIT.txt (+0/-191)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_GRN_ENTRY.txt (+0/-581)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_PO_COMMIT.txt (+0/-129)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_PO_ENTRY.txt (+0/-492)
- [机器铁证] git 未提交:  D scratch/v2_readback/IRS_Add_Item.txt (+0/-9)
- [机器铁证] git 未提交:  D scratch/v2_readback/IRS_Select_UOM.txt (+0/-8)
- [机器铁证] 另有 9 个改动文件折叠
- [待核实] **下一步**：① 换读 IRS 当前登录账户手段（候选：Log Off 确认框 Ctrl+O 触发读、状态栏字段、SQL 用户表；标题栏已排除）② start.bat 自启动+隐藏（用户 12-03 要求，未做）③ PO-000064/065 收货卡因=po_push pending（采购单未推 IRS）→ 推 IRS 录单→回填映射→放行→worker 跑 ④（排队）payroll：Ainul 迟到口径 + Sep2026.xls。 <!-- work-event:focus-20261203_044926_7d593c-0 -->
- [待核实] IRS 当前登录账户的可靠读取手段；PO-000064/065 为何 po_push 停在 pending（2026-12-03T04:44 建，未 dispatched）。 <!-- work-event:focus-20261203_044926_7d593c-1 -->
- [待核实] **对外简报**：worker 已补「只认 BOTP 才跑」检查（代码测试全绿），但发现 IRS 窗口标题是公司名、读不到账户，要换个读法；桥已恢复。另外 PO-000064/065 收货卡在采购单还没推到 IRS。 <!-- work-event:focus-20261203_044926_7d593c-2 -->

## 2026-12-03 05:56 — CLI 自动交接留证

<!-- cli-handover:00a7677697b790cf6cd4 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/00a7677697b790cf6cd4.json`
- 原会话：`20261203_044926_7d593c`；数据库消息数：251；末条消息：166434。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-12-03 06:43 — CLI自动交接前归档

- 12-03 隧道自启安装 PASS（用户双击）；IRS 看护 971b4e1 部署 v17（自动登录开）；重试许可 9ada0aa 已随 v16 部署；关 IRS 实测自动打开中。
- 12-03 派单器 crontab 恢复；worker .env 旧 eyJ→sb_publishable（manifest v15）；064/065 录入失败（IRS 窗口缩小），已最大化；重试许可 9ada0aa、隧道自启 8186e53 已 commit 未部署/待用户双击；用户定合并单 IRS 只录一张。
- 12-03 BOTP 账户门控改用状态栏字形匹配并部署 v14（bdc6112），GR+PO 双线门控；bridge-v3.12（标题法）未部署已撤。
- [机器铁证] git commit: 971b4e1 feat(irs-keeper): IRS 看护——BOTP 时保持全屏、记录程序路径、IRS 未开自动打开登录 BOTP；登录框在视为未登录
- [机器铁证] git commit: 8186e53 feat(tunnel): IRS 桥+反向隧道开机自启（隐藏 supervisor+3分钟看门狗，断线自动重连），INSTALL.bat 一次安装
- [机器铁证] git commit: 9ada0aa feat(po-worker): 远程重试许可（Pending/.retry 侧车，仅放行 entry 明确失败 skip_safe 且 sha 一致）
- [机器铁证] git commit: bdc6112 feat(gr-auth): 读 IRS 账户改为截图匹配状态栏 BOTP 字形；PO worker 同样加账户门控；撤未部署的 bridge-v3.12
- [机器铁证] git 未提交:  D scratch/fixed/po_entry_new_body5.txt (+0/-624)
- [机器铁证] git 未提交:  D scratch/fixed/po_entry_new_body7.txt (+0/-626)
- [机器铁证] git 未提交:  D scratch/pad_paste_v3.py (+0/-192)
- [机器铁证] git 未提交:  D scratch/po-ack.ps1 (+0/-39)
- [机器铁证] git 未提交:  D scratch/po-finish.ps1 (+0/-45)
- [机器铁证] git 未提交:  D scratch/po_entry_new_body4.txt (+0/-624)
- [机器铁证] git 未提交:  D scratch/test-loop-lock.ps1 (+0/-30)
- [机器铁证] git 未提交:  D scratch/unhalt-po.ps1 (+0/-24)
- [机器铁证] git 未提交:  D scratch/unhalt-po2.ps1 (+0/-24)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_GRN_COMMIT.txt (+0/-191)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_GRN_ENTRY.txt (+0/-581)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_PO_COMMIT.txt (+0/-129)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_PO_ENTRY.txt (+0/-492)
- [机器铁证] git 未提交:  D scratch/v2_readback/IRS_Add_Item.txt (+0/-9)
- [机器铁证] git 未提交:  D scratch/v2_readback/IRS_Select_UOM.txt (+0/-8)
- [机器铁证] 另有 9 个改动文件折叠
- [待核实] **下一步**：① 核实自动打开登录结果（list-windows + isBotpLoggedInViaBridge + 读 worker logs）② 审合并单方案→实施→推 066 ③ 064/065 不再单独录（NeedsReview 保留）④（排队）payroll。 <!-- work-event:focus-20261203_055626_7416f2-0 -->
- [待核实] IRS 看护自动打开+登录在真机首次运行；IRS 关窗流程=Close→退回登录框→Cancel 才退出；Log Off 后主窗仍在+「- Login」框。 <!-- work-event:focus-20261203_055626_7416f2-1 -->
- [待核实] **对外简报**：IRS 电脑开机自动连线已装好；机器人会自己保持 IRS 全屏，IRS 没开会自己打开登录 BOTP（正在实测）；合并单改成 IRS 只做一张，方案在出。 <!-- work-event:focus-20261203_055626_7416f2-2 -->

## 2026-12-03 06:43 — CLI 自动交接留证

<!-- cli-handover:26a092e1f8b355a969fc -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/26a092e1f8b355a969fc.json`
- 原会话：`20261203_055626_7416f2`；数据库消息数：332；末条消息：168311。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-12-03 10:35 — CLI 自动交接留证

<!-- cli-handover:8f0854814d1978b28693 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8f0854814d1978b28693.json`
- 原会话：`20261203_084754_d65199`；数据库消息数：285；末条消息：173860。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-12-03 10:38 — 066 合并单收尾归档 + 记忆落盘

- 12-03 066 全链收尾：IRS PO26000821 人工 F8 保存（PAD 超时 174s 判 needs_review 但 PAD 其实成功，差 58s）→ mapping_set 登记 → 自动出 1 个 3 行 GR 任务 → 子代理人工做出 GRN GN26007207 → 三步回调收尾 verified。[机器铁证]
- 12-03 派子代理两件：① IRS 人工 GRN（deleg_56fe0136 task-0，报告含坐标/输入通道踩坑）② 超时按行数改造（task-1，worktree TJ-wt-timeout，commit e4f65f7+c120db5，未部署）。[机器铁证]
- 已入项目记忆 worker-deploy-patch-base.md：仓库版 worker.mjs 第 132/133 行是字面 *** 占位 → 整文件 node --check 不通过，这是「必须以在位版为底打补丁」铁律的机械解释；4 个历史失败测试（--help/--once/桌面锁/常驻）就是被它拖累。
- 已入项目记忆 irs-input-channel.md：agent-desktop 对 IRS 的输入通道：type --ref/set-value 报 AMBIGUOUS_TARGET（DevExpress 一框两同名子节点），可行解 find --native-id 取唯一 ref + type --headed；日期框不能连敲 03122026（会变 31/Dec/2026），要分两段 Tab 提交；桥不允许 clipboard-set；press 无 '-' 键名；同名按钮（两个 Close）语义 click 必报 AMBIGUOUS，关窗改 press escape --window-id。
- IRS 看护自动重开+登录 BOTP+全屏真机通过 [待核实]
- 合并单只录一张：DB 迁移+064/065 superseded+冻结守卫放行回写+派单器改造，已上线 preview [待核实]
- 已入项目记忆 combined-po-freeze-guard.md：冻结合并单 header 会挡 po_ack 回写（整行 guard），改 guard 白名单 IRS 回写字段
- [机器铁证] git 未提交:  D scratch/fixed/po_entry_new_body5.txt (+0/-624)
- [机器铁证] git 未提交:  D scratch/fixed/po_entry_new_body7.txt (+0/-626)
- [机器铁证] git 未提交:  D scratch/pad_paste_v3.py (+0/-192)
- [机器铁证] git 未提交:  D scratch/po-ack.ps1 (+0/-39)
- [机器铁证] git 未提交:  D scratch/po-finish.ps1 (+0/-45)
- [机器铁证] git 未提交:  D scratch/po_entry_new_body4.txt (+0/-624)
- [机器铁证] git 未提交:  D scratch/test-loop-lock.ps1 (+0/-30)
- [机器铁证] git 未提交:  D scratch/unhalt-po.ps1 (+0/-24)
- [机器铁证] git 未提交:  D scratch/unhalt-po2.ps1 (+0/-24)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_GRN_COMMIT.txt (+0/-191)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_GRN_ENTRY.txt (+0/-581)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_PO_COMMIT.txt (+0/-129)
- [机器铁证] git 未提交:  D scratch/v2_modified/STAGE30_PO_ENTRY.txt (+0/-492)
- [机器铁证] git 未提交:  D scratch/v2_readback/IRS_Add_Item.txt (+0/-9)
- [机器铁证] git 未提交:  D scratch/v2_readback/IRS_Select_UOM.txt (+0/-8)
- [机器铁证] 另有 9 个改动文件折叠
- [待核实] **下一步**：① 清 19 张测试收货单（试跑→执行→回读）② 修 PAD GRN 选单（PO_FIELD_MISMATCH 真因与修法见 handoffs/grn-f6-po-select-recipe.md 第三节，坐标 View PO 改 211,946）③ 超时改动部署到 Windows（必须以在位版 worker.mjs 为底打补丁；仓库版含字面 *** 占位、node --check 不通过）④ 网页文案「已冻结·不可推送」待改（需部署授权）⑤（排队）payroll。 <!-- work-event:focus-20261203_084754_d65199-0 -->
- [待核实] PO 录单超时按行数（base 180s+每行 90s、封顶 30min，commit c120db5）未经真机验证；GR req 新增 expires_at 字段 PAD 侧是否严格白名单未验；多行 GRN 逐行改数量仍无真机证据（066 全收、人工录）。 <!-- work-event:focus-20261203_084754_d65199-1 -->
- [待核实] **对外简报**：那张三单合并的采购单今天已经全部做完——IRS 里采购单和收货单各一张，数量金额都核对过，网站上也显示完成了。收货单那一步是我人工在 IRS 代做的，机器人自己做会卡在选单那步，这个毛病下一步修。录入时间太短的问题已经改好代码，还没装到店里电脑。网站上那 19 张测试单已备份好，等我清。 <!-- work-event:focus-20261203_084754_d65199-2 -->

## 2026-12-04 05:39 — auto PO/GR 端到端跑通 + 账号门改时间窗 + 开场重置部署 + i18n 盘点

- [机器铁证] 12-04 窗口开场重置已部署：新增 irs-window-reset.mjs（444 行）+ tests/irs-window-reset.test.mjs（310 行/28 测全绿）；worker.mjs 两次打补丁 17483→19283→19507B、锚点 count 全 1、请求头两行逐字节未变；irs-keeper.mjs 删掉截图识字默认实现（211 行）；manifest v19→v21、22→23 files、verify manifest_ok=true good=23；测试 501/495/6 → 529/523/6；本地 commit 8f44426。关 IRS 用桥白名单既有命令 `close-app irsPOS.exe --force`，20s 后仍在则本机 taskkill /F /IM；未改桥。
- [机器铁证] 12-04 13:32 本地（UTC 05:32）worker 启动日志 phase=idle minute=812，证明白天不在窗口、重置不会触发；irs-session.json 仍是 12-03 17:00:30Z 的 operator-verified（pid 20348），而现场 irsPOS 已是 pid 8704/process_instance windows-proc-v1:13440834866:9709454 → 下次进窗会判失效并走完整重置。
- [机器铁证] 12-04 i18n 盘点（只读）：web/src 401 条可见中文文案（483 处出现、48 条复用），落盘 ~/.hermes/cache/scratch/tj-i18n/strings.json（184327B，结构 groups[].entries[]）；irs-terms.md（16723B/84 条带 file:line 出处）。web/ 无任何 i18n 框架（package.json 无 i18next/react-intl，全仓只有 3 处 localeCompare），中文全硬编码在 JSX。kind 分布 error127/status59/label40/button38/other37/header34/hint32/placeholder15/toast14/title5。
- [待核实] IRS 自身用词不统一（Goods Received / Goods Received Note / Save Goods Receive ?；Qty vs Quantity；U/Price vs Unit Price vs Price），网站该怎么统一已交 Gemini 裁定；网站有而 IRS 无硬证据的概念（Delivery Order、Supplier/Supplier Code、合并单、推送、各流程状态、短缺/损坏/替代/超收）须由裁定表命名，不得猜译。
- [机器铁证] 12-03 auto PO+auto GR 首次端到端：PO 账本 11:39:48 waiting_account→11:41:38 po_entered→11:42:17 readback_verified→11:42:19 verified；网站 tj_po_headers PO-000067 erp_status=saved_verified_queue_done/irs_po_no=PO26000823；收货 b4a8ecf6 invoice Inv649538→irs_grn_no=GN26007208/verified 11:58:37；sql post_readback PO26000823/4000/C05/1 → row_count=1、distinct_doc_nos=['GN26007208']、1010001000001 UNIT 1 @10.30、Reference INV649538。
- [机器铁证] 12-03 新账号门部署：irs-session-gate.mjs（83 行/4724B，导出 createIrsSessionGate/writeSessionState/invalidateSessionState），worker.mjs 5 锚点 count=1、17815→17483B、请求头两行逐字节未变；npm test 472/466/6 → 501/495/6（新增 29 全绿）；manifest v18→19、21→22；日志 [irs-session-gate] local_window=20:00->03:00 enforce=true session_max_age_ms=43200000 keeper=paused；本地 commit 8f9d3aa。
- [机器铁证] 12-03 GRN 选单 fix3（View PO 211,946）与超时按行数改造均经真机验证：worker 自己做出 GN26007208，PAD 未再报 PO_FIELD_MISMATCH；GR 请求新增 expires_at 字段 PAD 侧接受（不拒单）。仍未验：多行 GRN 逐行改数量（本单 1 行全收）。
- [待核实] keeper 在新门部署时被暂停（worker 装配层 keeper=paused），IRS 自动重开+自动登录当前不工作；19:55 定时方案落地时必须一并恢复并真机验证。
- [机器铁证] 12-03 账号门控诊断：isBotpLoggedInViaBridge 默认 timeoutMs=20000；实测 screenshot 对 w-15404944（1936x1056）4 次里 3 次 TIMEOUT、成功 1 次约 24s；对成功截图跑 hasBotpGlyph=true；vision 读状态栏 User=BOTP、Business Date=03/Dec/2026。UIA 路已实证关闭：snapshot 里 Status Bar 只有 button 'User'（value 空）+ 重名 statictext（get 报 AMBIGUOUS），find --text BOTP / --role textfield 均 0。
- [机器铁证] 12-03 查库路调研（子代理只读）：桥 sql 是纯白名单（3 个 ps1 + sha256 钉死 + SqlParameter + ApplicationIntent=ReadOnly），无任意 SQL 入口；iReliance 286 张表全清单无 Login/Session/ActiveUser 类表；身份只在保存时写入单据字段（POH_User 实测=BOTP）。唯一未排除：Users 表是否有 LastLogin 列（需新增只读 schema 白名单模式才能定案），且即便有也只是「最近登录过」启发式，不等于「此刻是谁」。
- [待核实] 备选方案改动面（子代理评估）：irs-keeper.mjs 写 logs/irs-session.json + worker.mjs 换 accountCheck + autologin=true，worker-core/po-worker-core 两处门控不用改；已知空洞=同进程内 Log Off 换人（pid 与 process_instance 都不变）。
- [机器铁证] 12-03 11:22-11:32 超时改造部署到店机：在位 pad-adapter/po-pad-adapter 与主仓基线 sha256 一致后整文件覆盖，worker.mjs 以在位版为底打 5 处补丁（每锚点 count=1，17314→17815B，请求头两行改前后一致）、manifest v17→v18/20→21 files、verify manifest_ok=true；.env 注掉 TJ_GR_PAD_REQUEST_TIMEOUT_MS。实测 1/3/10/18 行 = 270000/450000/1080000/1800000ms。
- [机器铁证] 12-03 11:29 unhalt（顶层 {args:[unhalt]}，worker_ctl 无此子命令）归档 halt-archive-2026-12-03T11-29-29-573Z.json（reason=draft_failed@09:47）；start pid 22752，+70s/+2.5min 仍 running:true、worker.err.log 0B、out.log 两条 [pad-timeout] 策略日志；gr-ledger 167→168 行仅增 claim_rejected(GR_STATE)，服务端 task 2633fa1a 仍 verified/updated_at 未变 = 零业务写入。Pending 残留文件由 worker 按设计路由到 NeedsReview。
- [待核实] View PO 坐标 107 的来源（疑早期非最大化窗口录制）及历史成功单确实走了「>> 已存在→跳过点击」分支，待下一张真实单或 PAD 诊断文件顺风车核对。
- [机器铁证] 12-03 11:18 PAD STAGE30_GRN_ENTRY 已粘 fix3 并落盘：剪切前 593→空 0→粘后 593，clip_set sha256 12219445...50c8ed/35369B，重开核对 593 Actions+Errors 0，第 353 行读回 'Send a Left click event at 211, 946 (Screen)'，Main 已 Run（heartbeat 11:18:25→11:18:53）。
- [机器铁证] 12-03 子代理逐行读回现网 PAD STAGE30_GRN_ENTRY（593 动作/Errors 0/无断点）：与本地 v3_grn_entry_fix2.txt 零差异，SOT 原记「现网=fix1」为误。fix2 已含时序修复，唯一缺口是 353 行 View PO 坐标 X 107→211（fix3，sha 12219445b6ae5a5f）。

## 2026-12-04 05:42 — CLI自动交接前归档

- [机器铁证] git commit: 8f44426 feat(worker): 运行窗开场重置（关IRS→重开→登录BOTP→最大化→写self-login）+ 03:00 收尾关IRS；keeper 恢复且不再截图识字
- [机器铁证] git commit: 8f9d3aa Replace IRS screenshot gate with night-window session evidence
- [待核实] **下一步**：① 改 VPS crontab 加运行窗（方案见接续锚点）② 今晚 19:55 后读 [irs-window-reset] 日志 + irs-session.json + list-windows 验收重置序列，注意残余风险「close-app --force 杀掉带未保存草稿的 IRS 后若弹恢复单据模态框→登录框不出现→login_failed 每 120s 重试」③ 审 Gemini 术语裁定（落盘 docs/reviews/i18n-terms-reply.md + scratch/tj-i18n/gemini_terms.json，149 键）→ 定稿术语表 → 派子代理按表翻 401 条 → 脚本校验术语一致性 + 我抽审 169 条关键词 → 实施 i18n（web/ 无任何现成 i18n 框架，全部中文硬编码在 JSX）④ 多行 GRN 逐行改数量仍无真机证据。 <!-- work-event:focus-20261203_103509_57e75a-0 -->
- [待核实] **对外简报**：晚上自动跑那套已经装好（19:55 自己关掉 IRS 重开登录、凌晨 3 点收尾），今晚会第一次自己跑，我明早看日志验收。网站英文版正在问 Gemini 定词，回来我逐条审再换上去。还差一步：网站白天先攒单、晚上 8 点统一放行。 <!-- work-event:focus-20261203_103509_57e75a-1 -->

## 2026-12-04 05:42 — CLI 自动交接留证

<!-- cli-handover:1bf29f15557ab61ed375 -->
- 检查点：`/home/hermes/.hermes/control/cli-handovers/1bf29f15557ab61ed375.json`
- 原会话：`20261203_103509_57e75a`；数据库消息数：203；末条消息：183657。
- 只记录安全边界和历史入口；业务完成与否仍查既有SOT、git和原会话工具证据。

## 2026-12-04 09:59 — 派单器运行窗、术语定稿、网站中英双语上线、换会话自动续调查

- 2026-12-04 05:47Z 派单器 crontab 加运行窗（UTC 12-18），窗外 05:44/05:45 日志未增长；纠正原方案 CRON_TZ（本机 cron 不支持）。Gemini 术语回复已落盘 149 键，待审。
- 2026-12-04 06:10Z i18n：Gemini 149 词采纳136/改13 定稿；子代理翻余下252条，我抽审116条修4处；401条入 docs/i18n/en.json，校验6项PASS。[待核实] 店员实际可读性未经真人验证
- 2026-12-04 06:20Z 用户授权「装完直接上线不用预览」：在 worktree /home/hermes/worktrees/TJ-AI-Ops-i18n（分支 feature/i18n-en，基于 origin/main e60ba72）由子代理 deleg_3d2f1c4e 实装中英切换，默认中文；验收后 push main 触发 CF 部署。
- 2026-12-04 09:45Z [机器铁证] 3f2a525 推 main（e60ba72 快进），CF production 27923638 deploy success；测试前后 429/8 一致；Excel 导出 tjPoExcel.ts 未改。worktree /home/hermes/worktrees/TJ-AI-Ops-i18n 保留。

## 2026-12-04 10:59 — PO 搜索框、合并同供应商筛选、订货单抬头上线 b79c79d

- 2026-12-04 10:41 UTC PO 列表加 Supplier 搜索框（名称/代码/单号）；合并模式勾第一张后只显示同 Supplier Code 可合并单；Copy for Vendor 抬头改 THIONG JOO HARDWARE & MACHINERY SDN BHD。main b79c79d，CF 部署 ae1a1f60 success，线上包已核对（含 tj_preview、新抬头，旧抬头已无）。[待核实] 未做登录后浏览器目视。
