# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-26 20:48 UTC（本会话：PO 派单链离线接线完成——helper caps=true + Main po_commit→STAGE30_PO_COMMIT，测试 433/72 全绿；下会话真机 draft_id 采集 + 部署 + 真 Run）

## 1 当前焦点与下一步
- **接续锚点（新会话第一动作）**：离线接线已完成并验证（helper caps po_enter/po_commit=true + Main po_commit→CALL STAGE30_PO_COMMIT，npm 433/433 + run_all 72/72 全绿，产物 sha256 已录）。真机第一动作 = 修 STAGE30_PO_ENTRY 的 draft_id 采集缺口（当前恒写 draft_id=""，commit 门禁 intent 空必拒），再部署 helper + 重导入 PAD + 真 Run。
- **本轮完成（离线，2026-11-26 子代理 + 主脑验收）**：① helper CHANNELS.po.caps 改 {po_enter:true,po_commit:true,po_ipc_expiry:true,dispatcher_claim:true} → worker isReady() 由 false 变 true（新增 tests/po-helper-readiness.test.mjs 端到端锁定）；② Main 生成器 po_commit 分支从 fail-closed 接上 STAGE30_PO_COMMIT（第 4 函数，CCommitAllowed 固定 DENY，不伪造 saved），repository 三源合并 GR16+PO8+save3=27 控件；③ 产物：STAGE31_UNIFIED_MAIN_NATIVE_CANDIDATE.txt 71012B / STAGE30_UNIFIED_IMPORT_CANDIDATE.txt 1046888B / STAGE30_PO_COMMIT_SUBFLOW_CANDIDATE.txt 6682B / helper 39301B。
- **下一步（按序，第一条=接续锚点）**：① 修 STAGE30_PO_ENTRY 的 draft_id 采集（IRS 录入后回读草稿号，非空才写 result.json——这是 commit 门禁能开的前提）；② 部署改后 helper 到 IRS 机 GR_Queue\IPC\_tj_ipc\helper；③ 用户重导入 STAGE30_UNIFIED_IMPORT_CANDIDATE.txt；④ 真机 Run：PO_ENTER 拿 draft_id → PO_COMMIT → 单次 Save → SQL 回查 POH_DocNo（PO_COMMIT 是否真按 Save 仍 UNKNOWN，同 GR 款 Save 坑）。
- **现场铁律（接 PO 仍要用）**：① IRS 账号 BOTP/BOTP 登录，跑前先重启 IRS+登录再跑 PAD；② 日期语义：Invoice Date(红左上)=网站 receive_date、Due Date(蓝右)不填、Post Date(青下)写死；③ F6 弹窗物理点 OK(568,822) 才关、View PO 是 toggle 展开时禁点(107,946)；④ 清网格 F1 前先点 Account(242,199) 移焦；⑤ 网格行数靠 UIA `find --name 'Qty row N'`，剪贴板 Ctrl+A/Ctrl+C 抓不到；⑥ commit 契约：result.json 写 kind=commit_submitted、confirmation_clicked=true、无 saved（写 true 被拒）。
- **数据清理（上轮）**：预览库 tj_preview PO 25→3（留 PO-000030/000031/000033），PO-000031 真 GRN GN26007114 完好，无孤儿数据。
- **已排除/勿重试**：只改 helper caps 已解决但 draft_id 缺口独立存在（PO_ENTRY 恒写空，非 caps 问题）；GRN_ENTRY 的 F6/View PO/网格排障已通勿重试；不碰业务单 PO26000787/PO15000367。
- **对外简报**：采购派单（auto PO）离线已经接通——心跳声明就绪、Main 流程补上了采购保存那一步，测试 433+72 全绿；但采购录入现在还拿不到草稿号，得先修这个才能真机上真正保存拿单号，再自动转收货。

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
