# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 14:03 10:4X UTC（本会话：worker PO 能力门禁 4 bug 修+部署 manifest v11；worker 被 halt 锁停摆待清锁恢复）

## 1 当前焦点与下一步
- **接续锚点**：V3 断点已移除（PO_ENTRY line 3，剩 0），但 V3 仍 Paused（调试器撞断点后保持暂停、心跳 15:52:46 冻结）。先恢复 V3 运行（点 Run 继续，或停 V3 重 Run）→ 第五次截断回 seq290 + 移 PO-000034.xlsx 回 Pending → unhalt + worker_ctl start → 观察 V3 Main 领 po_enter 跑 entry→commit→readBack→GRN。
- **当前焦点**：方向性纠正——真正在跑的是 **V2（稳定版，只有 GR 收货流程，PO 是半成品）**，而 PO 完整流程在 **V3（ChatGPT 写的合并 PO 版，STAGE30_UNIFIED_IMPORT_V3，从未 Run）**。之前几会话改 V3 对象对（PO 在 V3）但 V3 一直没启用，反复重启 worker 观察 V2 failclosed 是空转。本会话已完成：改 V3 PO_ENTRY 第 479 行 `SET G_PDraftId TO %G_PRequestId%→%G_PPoId%`（draft_id 应=PO 号跨阶段绑定草稿，entry/commit 是两次独立请求 request_id 不同）；核实 V3 设计器 0 错误、PO_ENTRY 489 动作、PO_COMMIT 146 动作已换 F8+Yes（无 PressButton）；清 IRS 残留 PO-000034 草稿（点 Clear）；关 11 个无用 PAD flow；停 V2 + Run V3（切换成功、心跳刷新）；第四次截断+unhalt+重启 worker。新卡点：V3 PO_ENTRY line 3 残留 **breakpoint** 阻塞 po_enter（请求超时 req 进 expired → worker WORKER_HALTED），已派子代理移除。
- **下一步**：① 恢复 V3 运行（V3 现 Paused：断点已删但调试器保持暂停态，点 Run 按钮继续执行；注意 click 用 find --role button --name Run 拿唯一 ref，snapshot 里的 saved ref 可能 AMBIGUOUS_TARGET）→ ② 第五次截断回 seq290 + 移 PO-000034.xlsx 回 Pending → ③ unhalt + worker_ctl start（先 unhalt 清 .tj-worker.lock.halt.json，否则 worker 秒 HALTED）→ ④ 观察 V3 Main 领 po_enter → entry→commit→readBack→GRN（拿 GN 号）→ ⑤ 连续 3 张验收。
- **已排除/勿重试**：勿再重启 worker 观察 V2（V2 无完整 PO 流程，注定 entry failclosed）；V3 断点已派子代理移除勿重复；PO_COMMIT 第 15 行已删、PO_ENTRY 第 479 行已改 G_PPoId 勿重做；PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态）；清 halt 走 bridge unhalt（不是 stop/restart）。
- **对外简报**：采购单自动录入之前几轮一直改错了版本——真正在跑的是只有收货功能的旧版，采购单流程在另一个还没启用的新版里。这轮已经切到新版，但新版里一个调试断点卡住了录入，正在清掉它；清完就能真正验证采购单能不能一路自动入账拿单号。

## 2 交接上下文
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

- [PROGRESS] V2→V3 切换完成（停 V2、Run V3），PO_ENTRY 第 479 行 draft_id 已改 G_PPoId，断点已移除；V3 现 Paused 待恢复，worker HALTED 待 unhalt+重启。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:c36437c0cabc2db24f29 -->
## CLI 自动交接状态

- 时间：2026-11-27T14:03:29+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/c36437c0cabc2db24f29.json`
- 原会话：`20261127_124506_6beaab`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
