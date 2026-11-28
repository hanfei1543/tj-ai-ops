# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 10:58 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：worker 已 WORKER_HALTED（entry_uncertain，PO-000040 po_enter 超时）——根因是 PO-000039 处理后的「PURCHASE ORDER」预览窗残留挡住录入，非 waiting_capability。等子代理关预览窗/查草稿返回后，清理草稿→移回 PO-000040→重启 worker→跑 3 张。
- **当前焦点**：护栏三缺口已部署但真机暴露缺口1 bug——PO_COMMIT 的 alt+f4（SendTextAsHardwareKeys:False 软件模拟）关不掉 DevExpress 预览窗，残留挡下一张录入。PO-000039 已录(PO26000805)+mapping verified；PO-000040 超时在 NeedsReview；PO-000041 在 Pending；3 收货单 waiting_mapping。
- **下一步**：① 关预览窗+查 IRS 草稿(子代理中) → ② 清理草稿+移回 PO-000040 → ③ 重启 worker 跑 PO-000040/41 → ④ 3 PO 映射后重新 receipt_release 3 收货单 → ⑤ worker 录 3 GRN。
- [待核实] worker halt 真因=预览窗残留(缺口1 alt+f4 软件模拟无效)，非上会话 waiting_capability 诊断；待关窗重启跑通验证。
- **已排除/勿重试**：勿重跑账本重置脚本、5张已收勿重收、勿重跑建单脚本（3 张已建）、agent-desktop 对IRS字段 click/type POLICY_DENIED、勿double-click V3 row、PO-000033/34 终态勿动、勿碰 V3 Designer、halt 已 unhalt 勿再 unhalt。
- **对外简报**：三块代码部署后真机跑，发现关打印预览那步没生效——预览窗没关掉，挡住第二张单录入，worker 停下来等人工核对。已定位根因，正在清理界面并重启，接着把 3 张单跑完拿单号。
- [机器铁证] 缺口3 已部署：manifest v12、verify 18/18、worker pid 14600 running、backup 20261128T183207。
- [机器铁证] 全部 5 张闭环：PO 34→799/35→800/36→802/37→801/38→803；GRN 34→GN26007131/35→142/36→141/37→140/38→143。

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

- [PROGRESS] 真机诊断：worker 实为 WORKER_HALTED(entry_uncertain)，非 waiting_capability。根因=PO-000039 处理后的「PURCHASE ORDER」预览窗残留(缺口1 alt+f4 软件模拟关不掉 DevExpress 预览窗)，挡 PO-000040 po_enter 致 IPC 超时(claimed_possibly=true)。已 unhalt；子代理关预览窗+查草稿中。
- [MEM-CANDIDATE] 缺口1 修复经验：PAD body 的 SendKeys(SendTextAsHardwareKeys:False) 软件模拟关不掉 DevExpress 预览窗，需硬件按键或 agent-desktop focus+alt+f4 --force。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:ac511cf839f235063f02 -->
## CLI 自动交接状态

- 时间：2026-11-28T10:58:44+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/ac511cf839f235063f02.json`
- 原会话：`20261128_101527_997f98`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
