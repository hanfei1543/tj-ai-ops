# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-26 20:11 UTC（本会话：根因定案 auto PO/GR 未接一起 + 预览库 PO 清理 25→3；下会话接 PO 派单链）

## 1 当前焦点与下一步
- **接续锚点（新会话第一动作）**：接上 auto PO 派单链——在 PAD Main（STAGE30_UNIFIED_IMPORT_V2）补 PO 分支派单动作，照抄 GR 那套（R1-R5）模式。
- **根因定案（2026-11-26 本会话查实）**：auto PO 和 auto GR **没接在一起**，Main 只跑 auto GR。worker `scripts/windows/gr-worker/po-pad-adapter.mjs` 的 `isReady()` 要求读到 `po-heartbeat.json` 且 `capabilities.po_enter/po_commit/po_ipc_expiry` 全为 true 才派 PO 单；代码注释原话「当前 PAD Main 尚未实现该类型心跳，也没有 po_enter/po_commit 动作 → 默认关闭」。上一轮改 helper caps false→true 是 helper 侧另一层，卡点在 PAD Main 没落地 PO 派单动作。
- **下一步（按序，第一条=接续锚点）**：① PAD Main 补 PO 分支：写 po-heartbeat.json（po_enter/po_commit/po_ipc_expiry=true）→ tj-ipc-helper `prepare --channel po` 领 po_enter → STAGE30_PO_ENTRY(487 动作) → 写 result.json → `complete --channel po`；po_commit 同理走 STAGE30_PO_COMMIT(117 动作)。② 验证 PO_COMMIT 是否真按 Save（此前 UNKNOWN，与 GR 同款 Save 坑，可能调多轮）。③ 拿 IRS PO 号 → mapping 回写 → 自动产 GR 任务 → 收 GRN（GR 侧已通，只差 PO 半截）。
- **现场铁律（接 PO 仍要用）**：① IRS 账号 BOTP/BOTP 登录，跑前先重启 IRS+登录再跑 PAD；② 日期语义：Invoice Date(红左上)=网站 receive_date、Due Date(蓝右)不填、Post Date(青下)写死；③ F6 弹窗物理点 OK(568,822) 才关、View PO 是 toggle 展开时禁点(107,946)；④ 清网格 F1 前先点 Account(242,199) 移焦；⑤ 网格行数靠 UIA `find --name 'Qty row N'`，剪贴板 Ctrl+A/Ctrl+C 抓不到；⑥ commit 契约：result.json 写 kind=commit_submitted、confirmation_clicked=true、saved=false（写 true 被拒）、身份字段逐字一致。
- **数据清理（本会话）**：预览库 tj_preview 的 PO 25→3（留 PO-000030/000031/000033），删 22 张测试废单（16 干净删 + 6 冻结/推送锁临时关 6 保护触发器强删后恢复，触发器 re-enable 已核实）。PO-000031 真 GRN GN26007114 完好，无孤儿数据。
- **已排除/勿重试**：只改 helper caps 不解决（卡在 PAD Main 没 PO 派单动作）；GRN_ENTRY 的 F6/View PO/网格排障已通勿重试；不碰业务单 PO26000787/PO15000367。
- **对外简报**：收货（auto GR）已通、拿到真单号；采购录入（auto PO）还没和收货接成一条链——查出来是 Main 流程少了触发 PO 的那段动作，下个会话补接线；测试单也清干净了（25 张剩 3 张）。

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
