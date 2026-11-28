# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 15:06 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：看门狗代码已部署Windows——worker.mjs心跳+watchdog.ps1已上线，worker重启(pid19800)心跳持续刷新；剩建计划任务+清理残留+答网站。
- **当前焦点**：worker假死看门狗——代码已部署+重启验证通过，剩建计划任务(每2分钟触发)与收尾。
- **下一步**：①建计划任务(每2分钟跑watchdog-worker.ps1，需扩展受控通道) ②清理残留(PO26000797 ready/needs_review、PO-000033 receipt waiting_mapping、GR_Queue旧task) ③答用户网站流程+合并问题。
- [机器铁证] 3张PO已闭环：irs_po_no=PO26000809/810/811，erp_status=saved_verified_queue_done。
- [机器铁证] 3张GRN已闭环：irs_grn_no=GN26007148/149/147，tj_gr_tasks全部verified，receipt_events全部verified。
- [机器铁证] 零救火已确认：用户未开IRS窗口、未手动干预，PO+GRN全自动闭环，缺口1修复(硬件Alt+F4)验证通过。
- [机器铁证] 看门狗代码已部署Windows：worker.mjs心跳版manifest v13 verify 18/18，worker重启pid19800，心跳文件持续刷新(ts每轮更新)；watchdog-worker.ps1已部署C:\TJ_STAGE29\worker\。
- [待核实] 卡点根因=worker假死(pid24072不动重启24708恢复)，代码无死循环无超时缺失，疑长时间空转偶发，待看门狗兜底观察。
- **已排除/勿重试**：勿重跑建单脚本、勿盲目 unhalt、勿误点 V2 Run、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复。
- **对外简报**：3PO+3GRN零救火闭环；worker假死看门狗代码已部署并重启验证，剩建计划任务和收尾。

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

- [PROGRESS] 看门狗代码已部署Windows：worker.mjs心跳版部署+manifest v13+verify 18/18，worker重启(pid24708→19800)心跳文件持续刷新；watchdog-worker.ps1已部署C:\TJ_STAGE29\worker\。均经bridge write+worker_ctl通道实机验证。
- [PROGRESS] 建计划任务未做(卡点)：现有bridge worker_ctl action白名单(verify/deploy/start/stop/restart/status/logs/autostart/rollback)无「建schtasks计划任务」通道，需扩展受控通道才能建「每2分钟跑watchdog-worker.ps1」的计划任务。
- [PROGRESS] 清理残留未做：tj_gr_tasks PO26000797两条非终态(ready+needs_review,irs_grn_no=null)、tj_gr_receipt_events PO-000033 waiting_mapping、GR_Queue NeedsReview/Failed旧task文件；用户已授权「还没save gr的都可以清掉」。
- [PROGRESS] 答用户网站问题未做：网址https://491aaf2e.tj-ai-ops.pages.dev、登录tohgl@tj-preview.internal/thiongjoo888、生产main仍旧版未合并(preview分支feature/stage28-employee-auth)。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:5acd9e8b0e32bc37d4d3 -->
## CLI 自动交接状态

- 时间：2026-11-28T15:06:53+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5acd9e8b0e32bc37d4d3.json`
- 原会话：`20261128_134656_834402`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
