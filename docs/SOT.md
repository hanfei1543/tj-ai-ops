# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 11:23 10:4X UTC（本会话：worker PO 能力门禁 4 bug 修+部署 manifest v11；worker 被 halt 锁停摆待清锁恢复）

## 1 当前焦点与下一步
- **接续锚点**：重置 PO-000034（截断账本到 seq290 前 + 移 xlsx 回 Pending）→ unhalt → 重启 worker → 观察重跑是否过 enterPo/reconcile/commitPo。PAD PO_ENTRY 已修好重粘（489 动作 0 错误）。
- **当前焦点**：PAD STAGE30_PO_ENTRY 录入后验证占位已修复并重粘进 V3（clip_set→Ctrl+X 剪切 464 动作→粘贴 489 动作→保存，Save 变 disabled 干净态）。4 处修改：①row fragment 加 `"qty":"%G_PQtyRaw%","unit_price":"%G_PPriceRaw%"`（对齐 worker reconcilePoDraft 契约）+ grid_verified 改 true ②draft_id=G_PRequestId（IRS 未保存无单号，用请求标识绑定 enter/commit）③actual=true ④full_grid=IF G_PChainComplete。版本疑点已查清：PAD 里跑的是 orig 版（489 动作，有 authorization 校验但验证占位；观察子代理报告 draft_id 空/grid_verified false 即此版），NOPARAM 版（464 动作，有验证但缺 authorization、business gate 恒 CLOSED）——fixed 版 = orig+验证修复，方向正确。helper/worker 无需改。
- **下一步**：① 收账本侦察结果定截断点 → ② 截断账本（保留 PO-000033 防重、清 PO-000034 第二次 needs_review）+ 移 xlsx 回 Pending → ③ unhalt + 重启 worker → ④ 观察重跑：PO_ENTRY 应回 entry_draft+完整证据（draft_id 非空/full_grid true）→ reconcile 过 → commitPo（PO_COMMIT F8 保存）→ readBackPo 回读 POH_DocNo → mapping_ack → auto GR → GRN；⑤ 若卡 PO_COMMIT 段再修；⑥ 连续 3 张验收。
- **已排除/勿重试**：PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态）；helper caps 不是开闸手段；清 halt 走 bridge unhalt；不用 NOPARAM 版替换（它缺 authorization 校验）。
- **对外简报**：收货自动化的自动录单「核对段」空壳已经补好并装回电脑（录完会真正核对网格和草稿号了），接下来重置那张单重跑，看能不能一路自动入账拿到单号。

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

- [PROGRESS] 本会话：清 halt 锁(bridge unhalt 通道)→重启 worker→定位 PO-000034 needs_review 真因(旧 readBackPo 误判 code=4)→截断账本重置(seq290)→worker 重跑 1~5 层全通→定位 PAD PO_ENTRY 录入后验证占位(draft_id 恒空/grid_verified 硬编码 false/full_grid 恒 false + 字段契约 qty_expected vs qty)→修 4 处并重粘 V3(489 动作 0 错误)。断点：待账本侦察结果(子代理 deleg_17de3c8b 查 PO-000034 第二次 needs_review 后的 seq)后第二次截断重置+重启+观察重跑。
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
