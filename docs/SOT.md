# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 15:55 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：改网站 UI 让小白看懂——收货页一堆技术乱字(UUID/英文字段名/审批/放行/员工术语)要改中文；用户填采购单报 website_po_date 必填报错需修。
- **当前焦点**：收货网站 UI 文案整理（去 UUID/英文字段/技术术语，换普通人看得懂的中文）。
- **下一步**：①修普通采购单保存报 website_po_date 必填错(疑误用合并单校验) ②ReceiptListPage/ReceiptDetailPage 去 UUID+术语(来源采购单/放行时间/放行条件/审批/放行/员工/异常数/原始状态) ③Windows 残留4孤儿task文件扩delete通道清掉(用户已授权)。
- [机器铁证] 3张PO已闭环：irs_po_no=PO26000809/810/811，erp_status=saved_verified_queue_done。
- [机器铁证] 3张GRN已闭环：irs_grn_no=GN26007148/149/147，tj_gr_tasks全部verified，receipt_events全部verified。
- [机器铁证] 看门狗已完整闭环：计划任务TJ-Worker-Watchdog(每2分钟)schtasks Ready；bridge升级v3.8(加watchdog action)；worker_ctl autostart确认 TJ-Worker-Autostart Ready(start-worker-hidden.vbs 隐藏启动)。
- [机器铁证] Supabase残留已清：tj_gr_tasks非终态2条+tj_gr_receipt_events非终态4条已删，清理后均剩12条verified。
- [待核实] 卡点根因=worker假死(pid24072不动重启24708恢复)，代码无死循环无超时缺失，疑长时间空转偶发，待看门狗兜底观察。
- [待核实] 看门狗已完整闭环(部署+计划任务+心跳刷新三件齐)，自动重启靠心跳超3分钟触发，需观察几天确认假死能被自动拉起。
- **已排除/勿重试**：勿重跑建单脚本、勿盲目 unhalt、勿误点 V2 Run、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复。
- **对外简报**：看门狗已装好自动重启+测试残留已清；现在改网站收货页面，把一堆看不懂的乱码术语换成中文，让小白能看懂。

## 2 交接上下文
- REQUIRED: docs/handoffs/po-form-cleanup-20261128.md
- （说明：本会话子代理清表单改动全记录——诊断机制＋73 行清表单段＋26 行供应商早校验段＋未验证卡点）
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

- [PROGRESS] 看门狗完整闭环：扩展受控通道(bridge升级v3.8加watchdog action+新SHA e7267eb6)，推送新tj-worker-ctl.ps1，建计划任务TJ-Worker-Watchdog(每2分钟跑watchdog-worker.ps1)，schtasks验证Ready+心跳刷新正常。worker_ctl autostart确认 TJ-Worker-Autostart Ready(start-worker-hidden.vbs 隐藏启动)。
- [PROGRESS] Supabase残留已清：tj_gr_tasks非终态2条(ready+needs_review PO26000797)+tj_gr_receipt_events非终态4条(waiting_mapping/released/submitted/needs_review)已删，清理后tasks/events均剩12条verified，PO header未动。
- [PROGRESS] 新任务(未完成)：用户要改网站 UI 让小白看懂。①填采购单报 website_po_date 必填错不能保存(需查普通单是否误走合并单校验) ②收货页一堆乱字(UUID 867384c8.../来源采购单 UUID/放行时间/放行条件/审批/放行/员工/异常数/原始状态)要改中文 ③Windows GR_Queue NeedsReview/Failed 4孤儿task文件要扩delete通道清掉(用户已授权"清理干净")。已定位文件 ReceiptDetailPage.tsx/ReceiptListPage.tsx/grRpc.ts/tjGrApi.ts + 迁移SQL(website_po_date校验在 combine_create 第3257行)。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:e76bacda85808c6d0cc7 -->
## CLI 自动交接状态

- 时间：2026-11-28T15:55:41+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e76bacda85808c6d0cc7.json`
- 原会话：`20261128_150653_a6d2ae`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
