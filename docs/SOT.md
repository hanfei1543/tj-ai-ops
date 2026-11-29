# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 18:44 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：验收子代理deleg_d633194c(Stop解锁编辑器→粘body7到STAGE30_PO_ENTRY→Save→重Run Main)。V3 Designer被Main循环运行锁死(Status Running 2412s)需先Stop才能编辑。完成后重置PO-000057重跑。
- **当前焦点**：已定位PO-000057 entry真因=REFERENCE_READBACK_NOT_EXACT(读回Reference聚焦毛躁：FILL那步有Click+WAIT3+Click但READBACK只单Click→抄不到值)。修复body7已改好(626动作/IF=8 END=8)写Outbox(sha256 b6d92fa6...)，部署派子代理粘进V3(未验收、可能被换会话打断)。F4已关掉残留PO(实测F4=IRS退出关单)。
- **下一步**：①验收body7粘贴(动作数626+Save落盘) ②重置PO-000057(账本reset+移xlsx回Pending+unhalt+PAD Run+worker restart) ③重跑验证拿IRS单号 ④缺口1(关打印预览Alt+F4硬件键)+缺口2(F4关单)写进commit流程(连续跑必需)。
- [待核实] PO-000057真因=REFERENCE_READBACK_NOT_EXACT(读回缺第二Click聚焦)，修复body7已改待部署验证。
- **已排除/勿重试**：勿重跑建单脚本、勿盲目 unhalt、勿误点 V2 Run、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复(打印预览要硬件键)；F4(不是Ctrl+F4)=IRS退出关单；勿在IRS表单未清空时重跑PO entry(会追加重复行)。
- **对外简报**：PO-000057卡在"读回单号"这步——程序聚焦没做足、抄不到单号值，安全机制就停了。修复已做好、正在部署，部署完就能重跑这单。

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

- [PROGRESS] 定位PO-000057真因=REFERENCE_READBACK_NOT_EXACT(读回Reference聚焦毛躁：FILL有Click+WAIT3+Click但READBACK只单Click)。修复body7=给读回补WAIT3+第二Click(626动作,IF=8 END=8)，写Outbox sha256 b6d92fa6...，派子代理deleg_e7ab4c9f粘进V3未验收。F4关残留PO实测有效(F4=IRS退出关单)。缺口1(关打印预览)+缺口2(F4关单)待写commit流程。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:e5e28e6bb2783f607265 -->
## CLI 自动交接状态

- 时间：2026-11-29T18:44:02+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/e5e28e6bb2783f607265.json`
- 原会话：`20261129_163426_e3bb58`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
