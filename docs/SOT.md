# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 12:51 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：缺口1已修已部署(PO_COMMIT 146→148、GRN_COMMIT 189→191，硬件Alt+F4)，V3 Main已重启Running，3新单(PO-000042/043/044)已建已派单(Excel投PO_Worker_Queue\Pending)。但worker运行中未入账(irs_po_no=None)，卡点待排查。
- **当前焦点**：连续闭环零救火验证——缺口1已修已部署，现卡在worker未处理3张新PO。
- **下一步**：① 排查worker卡点（能力门控 po_pad/po_ack/po_mapping_ack/po_readback/preflight 其一未就绪，或 halt文件 .tj-worker.lock.halt.json 存在，或 PO 队列目录不匹配）→ ② 修卡点 → ③ 盯3张PO入账→auto GR→回传网站零救火。
- [待核实] 缺口1修复已部署验证(148/191动作无Errors)；worker运行中但3新单PO未入账，疑似卡在能力门控或halt文件。最后探测 post_readback_po 返回 ok=False code=4（PO-000000不存在属预期，需核对 probe 判 sql_result 非空才算通道就绪，br.ad 拿到的 inner=None 需与 fetch body.sql_result 区分）。
- **已排除/勿重试**：勿重跑建单脚本(已有PO-000042/043/044)、勿盲目 unhalt(需先确认 halt 文件是否真的存在)、勿误点 V2 Run(应跑 V3)、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复。
- **对外简报**：缺口1修好了也部署了，V3也重启了，3张新单也建好派下去了，但worker一直没把单录入IRS，正在查卡在哪。
- [机器铁证] 缺口1修复已部署：PO_COMMIT 146→148、GRN_COMMIT 189→191，clip sha256一致、Save已点、重开核对148/191无Errors、未碰V2/IRS。
- [机器铁证] 3新单已建已派单：PO-000042/043/044(confirmed/waiting_mapping)，PO Excel已投 PO_Worker_Queue\Pending，push_intent均delivered。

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

- [PROGRESS] 缺口1修复body部署前校验通过：本地=Outbox sha256一致、PO_COMMIT=129/GRN_COMMIT=191动作、IF/END平衡、两处Alt+F4均改硬件True。部署子代理deleg_88bf22ef已派出（停V3 Main→粘贴PO_COMMIT+GRN_COMMIT→Save→重开核对，不重启）。
- [PROGRESS] 读回真实body完成：PO_COMMIT=CCommit\*146动作(IF33/END33)、GRN_COMMIT=G_\*189动作(IF37/END37)。按真实版重制修复：PO_COMMIT_fix2=148动作(Yes后WAIT2插硬件Alt+F4)、GRN_COMMIT_fix2=191动作(Return+WAIT5后插硬件Alt+F4)，IF/END平衡、已写Outbox(v3_po_commit_fix2.txt=6876B/v3_grn_commit_fix2.txt=10223B)且sha256一致。
- [PROGRESS] 部署成功(铁证)：PO_COMMIT 146→148、GRN_COMMIT 189→191，clip sha256一致、Save已点、重开核对148/191无Errors、未重启、V2/IRS未碰。V3 Main仍Stop(Status Ready)，下一步=重启V3 Main→建3新单→推送→盯零救火连跑。
- [PROGRESS] V3 Main 已重启(切Main tab点Run，Status Running 43秒递增稳定，Main=入口循环 Loop 1..1e9 含 If G_PoAction='po_enter' 分支)。队列干净无pending(po_push 9条/gr_task 11条均dispatched)。下一步=建3新单(PO-000042+)→tj-po-dispatch派单→盯零救火连跑。
- [PROGRESS] 建3新单+派单完成：create-test-order.mjs x3 建 PO-000042/043/044(confirmed，receipt approved，release后waiting_mapping)；tj-po-dispatch.mjs --once 投 PO-000042/043/044.xlsx 到 PO_Worker_Queue\Pending(3 pushed 0 fail)；tj_po_push_intents 均 delivered。
- [PROGRESS] 连跑卡住待排查：worker running(pid24072，心跳13:37新鲜)但3新单 irs_po_no=None 未入账。排查到：worker .env 全 flag true(TJ_PO/GR_ALLOW_REAL=true、PAD_CONNECTED=true)；PO_QUEUE_DIR=PO_Worker_Queue 与派单目录一致；bridge 读/list 白名单只含 C:\TJ_STAGE29\worker + Outbox，不含 operation 目录(PO_Worker_Queue/GR_Queue 的 ledger/halt 文件不可读)。Supabase 有 2 条残留 GR task(PO26000797：1条ready+1条needs_review)来自上几会话，与本3新单无关。最后探测 post_readback_po 返回 ok=False code=4（PO-000000不存在）。疑似卡在 PO 能力门控之一未就绪或 halt 文件存在，未定位完。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:4d782e714b289a27e550 -->
## CLI 自动交接状态

- 时间：2026-11-28T12:51:18+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/4d782e714b289a27e550.json`
- 原会话：`20261128_114658_0d3b6b`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
