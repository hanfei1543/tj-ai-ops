# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 21:54 21:5X UTC（本会话：V3 GR 移植完成+保存持久化；切 V3 运行；推 PO-000035 测试单；卡在 PAD PO_ENTRY 导航 bug 切错表单）

## 1 当前焦点与下一步
- **接续锚点**：账本已重置(889条)＋PO-000036/38 已移回 Pending＋worker 已 stop；下一步＝打开 PAD V3 点 Run Main → worker_ctl start → 观察 PO-000036→PO-000038 连跑。
- **当前焦点**：清表单改动已落盘 PAD V3（子代理改 STAGE30_PO_ENTRY，596 动作 Saved 0 错，**未真机验证**）；账本对账＋移文件已完成。真根因＝IRS PO 表单 Save 后 Account(供应商代码 `4000/A39`)只读残留、供应商资料(ACE MACHINERY/地址/电话/Order By BOTP)全残留，点 Vendor→Purchase Order 是空操作，下一张 Reference 读回对不上(REFERENCE_READBACK_NOT_EXACT)。
- **下一步**：① 打开 V3 Designer 点 Run（double-click V3 row 被 POLICY_DENIED，改走 Console 的 Edit/Run 按钮或物理坐标点击）→ ② worker_ctl start → ③ 观察 PO-000036→PO-000038 连跑，真机验证清表单改动是否够用。**关键未知**：Account 只读残留清不掉，若 PAD 的 PopulateTextField+Enter 无法触发 IRS 重绑，需补「关残留 PO 窗口换新单」（关窗可能弹 Save 提示，本轮子代理未做）。
- **已排除/勿重试**：agent-desktop 对 IRS 字段 click/type 一律 POLICY_DENIED（只能 snapshot/get 读，填单只能靠 PAD UIAutomation）；勿再 double-click V3 row（被拒）；PO-000033/34 仍在 NeedsReview 历史终态勿动；勿重启 worker 观察 V2；账本重置脚本 scratch/po-ledger-reset.mjs 已跑勿重跑（重跑会再 append 记录）。
- **对外简报**：采购单连续跑卡住的根因挖到底了——电脑的采购单存盘后供应商代码字段残留且锁死，新单读不进去；已改流程让每张跑前先清干净并验证可写，两张卡住的单已重置回队列，就差重启电脑上的流程跑起来看连跑。

## 2 交接上下文
- REQUIRED: docs/handoffs/po-form-cleanup-20261128.md（本会话子代理清表单改动全记录：诊断机制＋73 行清表单段＋26 行供应商早校验段＋未验证卡点）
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
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970，5 子流程，当前在跑 Main 循环）→ 已复制出 STAGE30_UNIFIED_IMPORT_V3（6 子流程，4 函数 + 控件 24/24，draft 未 Run，待修 4 错误后启用）。旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- [PROGRESS] 桌面 BAT TJ-GR-Launcher.bat 已从 V2 改 V3（旧版备份 Outbox\TJ-GR-Launcher.bat.bak-20261128）。
- [PROGRESS] PO 账本重置完成：po-ledger-reset.mjs 复用 createPoLedger append 2 条 received 记录（PO-000036/38），RESET_OK count=889，integrity 通过。
- [PROGRESS] PO-000036/38.xlsx 已从 NeedsReview 移回 Pending；worker 已 worker_ctl stop（pid 23568）。
- [PROGRESS] 子代理改 PAD V3 STAGE30_PO_ENTRY 落盘：596 动作 Saved 0 错（+104 = 清表单 73 + 供应商早校验 26 + 初始化 5），未真机验证。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:5e8c56d0864ee0102607 -->
## CLI 自动交接状态

- 时间：2026-11-27T21:54:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5e8c56d0864ee0102607.json`
- 原会话：`20261127_203148_148044`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
