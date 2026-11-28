# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 21:54 21:5X UTC（本会话：V3 GR 移植完成+保存持久化；切 V3 运行；推 PO-000035 测试单；卡在 PAD PO_ENTRY 导航 bug 切错表单）

## 1 当前焦点与下一步
- **接续锚点**：PO_ENTRY 导航 bug 已修复并真机验证通过——PO-000035 全链路跑通拿 PO26000800；下一步连续 3 张验收（推 3 张新测试单，会真实入账，需用户确认）。
- **当前焦点**：PO_ENTRY 导航 bug 已修复并真机验证通过（PO-000035→PO26000800、PO-000037→PO26000801 均已入账，SQL 铁证 item 1050006000757 qty10 @16.40=164、GR 表 0 行）。连续跑的真正障碍**不是预览窗口**，而是「一张跑完后 IRS PO 表单状态残留」：PO-000036/38 的 PO_ENTRY 填 Reference 后读回对不上（PAD 回执 REFERENCE_READBACK_NOT_EXACT、lines=[]），表单没真填进去 → entry_uncertain halt。第 1 张（PO-000037）通、后续张失败，正说明缺「每张跑完清 IRS 表单回干净状态」的闭环。
- **下一步**：① 诊断 REFERENCE_READBACK_NOT_EXACT 根因（PO 表单残留导致 Reference 填/读错，需真机查失败时 PO 表单 Account/Reference 实际值）；② 修「每张跑完清 irsPOS 表单」的闭环（改 PAD 流程或 worker）；③ 剩余 PO-000036/38 重跑需移 xlsx 回 Pending + PO 账本对账（越界，需用户授权后按 po-reset 同类流程做）。
- **已排除/勿重试**：勿再重启 worker 观察 V2（V2 无完整 PO 流程，注定 entry failclosed）；V3 断点已派子代理移除勿重复；PO_COMMIT 第 15 行已删、PO_ENTRY 第 479 行已改 G_PPoId 勿重做；PO26000795 已全收（GN26007122）；GN26007074 属历史 PO26000776；7f141006→GN26007113 禁重投；PO-000033 勿重推（sha_conflict 终态）；清 halt 走 bridge unhalt（不是 stop/restart）。
- **GR_Queue 残留隔离（2026-11-27）**：任务 `8ea8d42c`（PO-000030/PO26000797）经 `sql post_readback` 核实**未入账**（rows=0）后隔离：原始字节存 `Outbox\QUARANTINE-task-8ea8d42c-PO-000030-20261127.json`，Pending 里改写成无效信封 → worker 已将其移入 `Failed`，本轮不会误建第二张 GRN（复核 PO26000797 仍 rows=0）。
- **对外简报**：采购单自动化的「填单位切错界面」问题已修好并真机验证通过——第一张测试单全链路跑通，机器自动建采购单拿到单号 PO26000800，回查供应商/货品/数量/单价全对，收货单没被动过。下一步连续 3 张验收，等你确认再推（会真实入账 3 张新采购单）。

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
<!-- cli-handover:5e8c56d0864ee0102607 -->
## CLI 自动交接状态

- 时间：2026-11-27T21:54:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5e8c56d0864ee0102607.json`
- 原会话：`20261127_203148_148044`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
