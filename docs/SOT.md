# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 05:53 UTC（本会话：真机侦察定案一条龙未通 + candidate 导入 V3 完成 + 定案 4 错误 + 连续批量验收标准；下会话修 4 错误 + 单张真 Run + 连续 3 张验收）

## 1 当前焦点与下一步
- **接续锚点（新会话第一动作）**：V3 flow（STAGE30_UNIFIED_IMPORT_V3）已导入 PAD 并保存（4 GLOBAL 函数全落地 + 控件解析 24/24）。唯一硬阻塞 = PO_COMMIT 用了真机不存在的 `UIAutomation.PressButton`（PO Save 支路不可执行）。第一动作 = 修 PO_COMMIT 保存动作（press f8→点 Yes）+ 重粘 PO_COMMIT 子流程到 V3。完整修法/步骤/避坑全在 REQUIRED 交接单 docs/handoffs/stage30-v3-import-fix-and-batch-run.md，读它即可开工，勿重新侦察。
- **本轮完成（真机，2026-11-27）**：① 导入 V3 完成（deleg_e3510b9f，57 分钟）：复制 V2 继承控件库，Main 104 / GRN_ENTRY 435 / PO_ENTRY 464 / PO_COMMIT 147，6 子流程，保存 draft 落盘，控件 24/24（含历史缺的 Qty row 0 + Editing control 现在都有）；② 定案 4 错误：PO_COMMIT PressButton 不存在（硬阻塞）+ PO_ENTRY CALL 带参×2 + PO_COMMIT 关打印预览逻辑 CCommitCloseAllowed=False 不执行；③ 用户追加验收标准 = 连续批量（一次推 3 张 PO 依次过账拿 3 GRN，不只 1 张）。
- **下一步（按序，第一条=接续锚点）**：① 修 PO_COMMIT PressButton→press f8+点 Yes（改 candidate 文本→重粘 PO_COMMIT→保存复核）；② 修 PO_ENTRY CALL 带参→全局变量 G_PLineItemText/G_PLineUomText；③ 修 helper GR caps(save_entry/commit_save→true)+清 GR_Queue 残留 task 7f141006（防重复 Save）；④ 建 1 张测试 PO→切 Main 到 V3→单张端到端真 Run 拿 GRN；⑤ 连续验收：一次推 3 张 PO 依次过账拿 3 GRN。
- **现场铁律（接 PO 仍要用）**：① IRS BOTP/BOTP，跑前重启+登录；② Invoice Date=receive_date、Due Date 不填、Post Date 写死；③ F6 弹窗物理点 OK(568,822)、View PO toggle 展开禁点(107,946)；④ 清网格 F1 前先点 Account(242,199)；⑤ 网格行数靠 UIA find --name 'Qty row N'，剪贴板抓不到；⑥ commit 契约 result.json kind=commit_submitted、confirmation_clicked=true、无 saved。
- **数据清理（上轮）**：tj_preview PO 25→3（留 PO-000030/000031/000033），PO-000031 真 GRN GN26007114 完好。
- **已排除/勿重试**：只改 helper caps 不解决 draft_id 缺口（已定位为 IRS 无录入期草稿号）；GRN_ENTRY F6/View PO/网格排障已通勿重试；不碰业务单 PO26000787/PO15000367。
- **对外简报**：收货自动化一条龙还没真正跑通——PO 这边机器一次都没跑过，电脑里也还没导入最新的自动流程。这轮已经把最新流程完整导进了电脑（4 个模块 + 24 个控件全对上），还查出 4 个要修的问题（最关键是保存按钮用了电脑没有的一个动作）。下一步修完这 4 处、先跑通一张，再一次性推 3 张验证能连续自动入账。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-v3-import-fix-and-batch-run.md（V3 导入后修复 + 连续批量验收；自包含：4 错误精确修法 + 5 步 + 避坑 + 工具通道，读它即可开工）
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
