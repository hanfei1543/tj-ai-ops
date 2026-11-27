# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-27 05:53 UTC（本会话：真机侦察定案一条龙未通 + candidate 导入 V3 完成 + 定案 4 错误 + 连续批量验收标准；下会话修 4 错误 + 单张真 Run + 连续 3 张验收）

## 1 当前焦点与下一步
- **接续锚点**：只读核对 IRS 界面与 SQL 是否同库、核查 PO26000795／GN26007074 与现有审批任务；同时完成 V3 自动收货接线候选。
- **当前焦点**：店方明确指定现有正式 IRS `iReliance` 为受控 TEST 验收目标并接受实际库存变化；不另建测试库或 VM。项目方案与本会话执行权限分开：当前仅做只读核对与离线准备，不部署、恢复 worker 或过账。
- **下一步**：① 交叉核验同库及已有任务状态，完成 V3 收货接线；② 在具备生产写入执行权限的环境先做单笔 SQL 回查及回写，再一次推三张，核对三个不同 GRN；③ 日常备份后员工手点一次 PAD Run，整批自动处理，不依赖 Hermes。
- **已排除/勿重试**：7f141006 已在 IRS 过账为 GN26007113，剩余 0，归档副本不在扫描路径；保留账本和证据，禁止重投。helper caps 仅用于心跳展示，未部署，不是开闸手段。
- **对外简报**：验收目标是现有正式账套，不另建测试库；当前核对历史单据并补齐收货流程，未入账。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage30-v3-import-fix-and-batch-run.md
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

- [PROGRESS] 店方明确以现有正式账套作受控 TEST 验收，不要求另建数据库或 VM；先核同库与旧任务，禁止重复创建、重投旧单或直接改 SQL 业务数据。
- [PROGRESS] IRS 窗口只读核对显示公司名和本机服务器地址，未暴露数据库标识；部署回查仍指向历史识别的生产库。没有修改界面、投递或过账。
- [PROGRESS] V3 的 PO_COMMIT 和 PO_ENTRY 已在目标机保存、重开核验设计器零错误；旧任务已独立 SQL 核实，未动归档、未改 caps、未新过账。运行接线差异详见 REQUIRED 交接单。
- [PROGRESS] 单行回执已用目标机读回的 helper 离线验证；独立复跑超时及审计修复用例与相关回归，候选未合并、未部署、未过账。
- [PROGRESS] 独立复跑三张 PO 的离线验证，两轮均 20/20，通过顺序、数量与来源匹配、回写及重放防重检查。复跑入口为 `~/.hermes/cache/scratch/stage30-po-grn-sim/run.sh`；PAD、IRS、SQL 和网站回执为模拟，未触及正式库存。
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
