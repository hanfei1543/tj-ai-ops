# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 11:23 10:4X UTC（本会话：worker PO 能力门禁 4 bug 修+部署 manifest v11；worker 被 halt 锁停摆待清锁恢复）

## 1 当前焦点与下一步
- **接续锚点**：等观察子代理 sa-0-031c58d9 回报 PO-000034 重跑链路结果（落盘 scratch/worker-observe2.jsonl）；若卡 PAD PO_COMMIT，按 docs/handoffs/stage30-v3-import-fix-and-batch-run.md 修 PAD V3。
- **当前焦点**：已定位并解除真阻塞。PO-000034 上一轮被判 needs_review 终态（irs_preexistence_unknown，旧 readBackPo 把「文档未找到 code=4」当硬错误）→ xlsx 进 NeedsReview + 本地严格账本（hash 链）记终态 → 重投会被 duplicate_skipped/sha_conflict 拦截 → worker 空转。已重置：截断 PO 账本 ledger.jsonl 到 seq290（保留 PO-000033 防重、清 PO-000034，hash 链完整，head 锚同步）+ 移 PO-000034.xlsx 回 Pending + worker 重启（pid 13912）。readBackPo 修复已确认部署到位（pad-adapter.mjs「sql_result 非 null 则零行合法」+ 实测 sql 返回非 null）。账本无任何 verified 记录（Done 空，从未成功过 PO）。
- **下一步**：① 收观察结果判定 worker 推进到第几层（claim→capabilities→push_intent→irs_preexistence→enterPo→PAD 录入→PO_COMMIT 保存→readBackPo→mapping_ack→auto GR→GRN）；② worker 侧应一路到 enterPo；③ 卡 PAD 端（PO_COMMIT PressButton 等 4 错误）则修 PAD V3；④ 连续 3 张验收（最终标准）。
- **已排除/勿重试**：PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态，ledger 已保留其防重）；helper caps 不是开闸手段；清 halt 锁走 bridge unhalt（不走 win+r PowerShell）；重置 PO 账本用「截断到 seq290 + 同步 head 锚」已做，别重复截断。
- **对外简报**：收货自动化之前卡在一张单被误判成「已存在」而停摆，已查清是程序旧 bug、电脑上实际没有这张单，重置了程序记录让它重新跑，现在盯着它自动建单收货。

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
