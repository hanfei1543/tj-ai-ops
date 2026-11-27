# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 11:23 10:4X UTC（本会话：worker PO 能力门禁 4 bug 修+部署 manifest v11；worker 被 halt 锁停摆待清锁恢复）

## 1 当前焦点与下一步
- **接续锚点**：修 PAD STAGE30_PO_ENTRY 子流程的「录入后网格验证 + draft_id 读回」占位 + 字段契约对齐，重粘 PAD V3 后真机重跑。真机 body.txt 在 Outbox `STAGE30_PO_ENTRY.body.txt`（29413B）；修法参考本交接单 ## 阻塞与避坑 + skills windows-tunnel-bridge 的 PAD 编辑避坑。
- **当前焦点**：worker 侧 1~5 层已全通（claim→capabilities 全过→push_intent sha 匹配→irs_preexistence 零行→enterPo 授权下发），4 bug 修复 + 账本截断重置 + readBackPo 修复全部验证正确。卡在第 6 层 PAD 录入：STAGE30_PO_ENTRY 录入后验证是占位——G_PDraftId 只初始化不赋值（恒空）、G_PEvFullGridJson 只设 false 从不设 true、grid_verified 硬编码 false，导致 helper 判 PO_ENTER_EVIDENCE_MISSING_FAILCLOSED（draft_id/full_grid/actual 三项不达标）。另有字段契约错配：PAD lines 用 qty_expected/qty_readback_actual/unit_price_expected，worker reconcilePoDraft 读 qty/unit_price。worker 因 needs_review 又写 halt 退出（running=false），PO-000034 再次进 NeedsReview、账本又记一条 needs_review（修好 PAD 前别再重置，否则反复 halt）。
- **下一步**：① 真机侦察 IRS PO 录入后网格/draft_id 怎么读回（DevExpress 网格 UIA 读回）→ ② 修 STAGE30_PO_ENTRY body.txt：真正读回网格设 full_grid 证据 + 读回 draft_id 设 G_PDraftId + grid_verified 按实际结果 → ③ 对齐 lines 字段契约（qty/unit_price）→ ④ 分段重粘 PO_ENTRY 到 V3 + 保存 → ⑤ 重置 PO-000034（截断账本到最新 needs_review 前一条 + 移 xlsx 回 Pending）→ ⑥ unhalt + 重启 worker → ⑦ 观察重跑 → ⑧ 连续 3 张验收。
- **已排除/勿重试**：PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态）；helper caps 不是开闸手段；清 halt 走 bridge unhalt；截断账本重置 PO-000034 已做过一次（本轮别重复，等 PAD 修好再重置第二次）。
- **对外简报**：收货自动化电脑程序这一侧已经全跑通了（领单、验货、查重复都过），现在卡在最后一道自动录单——录入程序里「录完核对网格和草稿号」那几行还是空壳没实现，导致它不敢确认保存。下一步把这段核对补上，就能真正自动入账。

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

- (空)
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:7a6f79e26e41108a2226 -->
## CLI 自动交接状态

- 时间：2026-11-26T19:26:29+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/7a6f79e26e41108a2226.json`
- 原会话：`20261126_180843_7159d0`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
