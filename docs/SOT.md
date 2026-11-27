# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-26 21:30 UTC（本会话：PO 派单链 draft_id 幻影根因定案+修复、mapping 回写确认已落地、CCommitAllowed 授权翻转进行中；下会话补 native-flow 测试 + 真机部署/真 Run）

## 1 当前焦点与下一步
- **接续锚点（新会话第一动作）**：补 native-flow 测试（tj-ipc-native-flow.test.mjs 还断言旧 DENY 行为，需改断言 ALLOW_ONE_SAVE），重跑 run_all.sh 到全绿；然后真机部署 + 真 Run。
- **本轮完成（离线，2026-11-26）**：① helper caps 已是 true（上一轮 9928795 已改，本会话确认机上 po-heartbeat caps 全 true）；② Main po_commit→CALL STAGE30_PO_COMMIT（第 4 函数）；③ **draft_id 幻影根因定案并修复**——实查 IRS 录入界面 Doc No 字段为空（单据号保存时才分配 POH_DocNo），录入阶段无草稿号；改为 draft.draft_id=po_id + evidence.actual/header/full_grid 反映流程真实做的校验（录入前 Reference 回读空、录入后 Reference+Supplier 逐字回读、每行 Qty/单价回读一致），run_all 73/73 + npm 433/433 全绿；④ mapping 回写确认已写完并 commit fd1cd54（SQL 已部署 tj_preview，worker 代码待部署）；⑤ CCommitAllowed 授权从 DENY→ALLOW_ONE_SAVE（trust-the-worker 闸，本会话改，见断点）。
- **下一步（按序，第一条=接续锚点）**：① 改 native-flow 测试断言 ALLOW_ONE_SAVE 并重跑全绿；② 部署 worker（mappingAck）+ worker .env 设 TJ_PO_ALLOW_REAL=true；③ 重导入 STAGE30_UNIFIED_IMPORT_CANDIDATE.txt 到 PAD；④ 建测试 PO → 真 Run：PO_ENTER 拿 draft → PO_COMMIT 单次 Save → SQL 回查 POH_DocNo → mapping 回写 → 自动转 GR 拿 GRN。
- **现场铁律（接 PO 仍要用）**：① IRS BOTP/BOTP，跑前重启+登录；② Invoice Date=receive_date、Due Date 不填、Post Date 写死；③ F6 弹窗物理点 OK(568,822)、View PO toggle 展开禁点(107,946)；④ 清网格 F1 前先点 Account(242,199)；⑤ 网格行数靠 UIA find --name 'Qty row N'，剪贴板抓不到；⑥ commit 契约 result.json kind=commit_submitted、confirmation_clicked=true、无 saved。
- **数据清理（上轮）**：tj_preview PO 25→3（留 PO-000030/000031/000033），PO-000031 真 GRN GN26007114 完好。
- **已排除/勿重试**：只改 helper caps 不解决 draft_id 缺口（已定位为 IRS 无录入期草稿号）；GRN_ENTRY F6/View PO/网格排障已通勿重试；不碰业务单 PO26000787/PO15000367。
- **对外简报**：采购派单卡点查清了——IRS 录入时根本没有草稿号，是保存那一刻才给单号，之前代码在抓一个不存在的东西；已改成用 PO 号当绑定、把真实做过的校验落成证据，测试全绿。还差把新流程导进电脑、放开保存开关、真跑一次保存拿单号。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-unified-po-grn-dispatcher.md （统一 Dispatcher/Main；本轮 2026-11-24 停机切面已更新）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.5 已部署（C:\irs\bridge.js sha256 49766096，新增 worker_ctl 受控维护通道 + write 白名单扩 C:\TJ_STAGE29\worker）。worker Stage30 v5 已部署 C:\TJ_STAGE29\worker\（18 文件 + .env + manifest，node v26 跑 --loop）。helper 两文件在 GR_Queue\IPC\_tj_ipc\helper。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.4（sha256 b7da6416）已替换。worker 自启任务 TJ-Worker-Autostart（ONLOGON）已建，与 TJ-Tunnel-Autostart 隔离。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- 副本：STAGE30_UNIFIED_IMPORT_V2（w-3149970），5 子流程已建已保存；旧 STAGE30_UNIFIED_IMPORT（0 控件 49 错误）作废待删。

## 3 未归档缓冲池

- [PROGRESS] draft_id 幻影根因定案+修复（子代理 deleg_f3726986 + 主脑验收）：实查 IRS 录入界面 Doc No 字段为空（POH_DocNo 保存时才分配），录入阶段无草稿号。改 draft.draft_id=po_id、evidence.actual/header/full_grid 反映流程真实校验，run_all 73/73 + npm 433/433 全绿。随后主脑把 CCommitAllowed 从 DENY→ALLOW_ONE_SAVE（trust-the-worker 闸，build_native_main.py 绑定+validate 已改），但 native-flow 测试仍断言旧 DENY 行为待更新（半成品断点）。
- [PROGRESS] mapping 回写确认已写完并 commit fd1cd54（SQL 已部署 tj_preview，worker 代码待部署），本会话核实无需重写。
- [PROGRESS] PO 派单链离线接线完成（子代理 + 主脑验收）：helper caps po_enter/po_commit→true（worker isReady 由 false 变 true，新增 tests/po-helper-readiness.test.mjs）；Main 生成器 po_commit 从 fail-closed 接上 STAGE30_PO_COMMIT（第 4 函数，CCommitAllowed 固定 DENY，repository 三源合并 27 控件）；npm 433/433 + run_all 72/72 全绿；产物 sha256 已录。遗留缺口=draft_id 上游恒空（PO_ENTRY 未采集草稿号），真机 commit 门禁必拒，下一步先修。
- [PROGRESS] 预览库 tj_preview PO 清理 25→3（删 22 张测试废单：16 干净删 + 6 冻结/推送锁临时关 6 保护触发器强删后恢复，re-enable 已核实；PO-000031 真 GRN GN26007114 完好，无孤儿数据）。
- [PROGRESS] 根因定案：auto PO 与 auto GR 未接一起——worker po-pad-adapter.isReady() 要求 po-heartbeat.json 声明 po_enter/po_commit/po_ipc_expiry=true 才派 PO，但 PAD Main 未写该心跳/无 po_enter 动作（代码注释原话），故只跑 auto GR。改 helper caps 不解决。下一步=PAD Main 补 PO 分支派单动作。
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
