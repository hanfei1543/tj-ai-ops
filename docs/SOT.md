# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 10:58 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：PO-000040 在 IRS 重复（PO26000806 有 2 行相同明细，期望1行）——第一次 V2 超时残留1行 grid 草稿 + 这次 V3 录入1行叠加。删 PO26000806→清 grid+关预览窗→清 ledger+移回→重新录入 PO-000040/41。
- **当前焦点**：三层根因已定位：①正确 PO_ENTRY 在 V3（FORM_CLEAN+DRAFT_ID读回），已切 V3 跑；②V3 缺缺口1（PO_COMMIT 关预览），保存后预览窗残留；③FORM_CLEAN 只清表头 Reference 不清 grid 行，超时残留的 1 行草稿致第二次录入 2 行重复。PO-000039 成功(PO26000805)；PO-000040=PO26000806 2行重复 readback 失败 halt；PO-000041 在 Pending。
- **下一步**：① 删 IRS 的 PO26000806（PODtl 2行+POHdr 1行，PowerShell 直连 .\IRS iReliance）→ ② 关预览窗 w-14881206+清 grid → ③ 截 ledger+移回 PO-000040/41 到 Pending+重启 worker → ④ V3 重新录入 2 张 → ⑤ 跑 scripts/rerel-case-receipts.mjs 重新 release 3 收货单 → ⑥ 录 3 GRN。
- [待核实] PO-000040 重复真因=第一次 V2 超时残留 1 行 grid 草稿，FORM_CLEAN 未清 grid，第二次 V3 录入叠加成 2 行；待删除重录验证。
- **已排除/勿重试**：勿重跑建单脚本(3 张已建)、5张已收勿重收、勿再 unhalt、agent-desktop 对IRS字段 click/type POLICY_DENIED、勿double-click V3 row、PO-000033/34 终态勿动、勿误点 V2 Run(应跑 V3)、勿碰 V2 Designer。
- **对外简报**：找到根因了——正确录入流程在 V3，之前改错了 V2 旧版。现在 PO-000039 已成功，PO-000040 因第一次卡住留了半截、第二次录入变成重复两行，正删掉重录，然后跑完 3 张拿单号。
- [机器铁证] 缺口3 已部署：manifest v12、verify 18/18、backup 20261128T183207。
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

- [PROGRESS] 真机诊断：worker 实为 WORKER_HALTED(entry_uncertain)，非 waiting_capability。已 unhalt；关预览窗、确认 IRS 无草稿。
- [PROGRESS] 深层根因：PO-000041 EVIDENCE_MISSING = 用了 V2 旧 PO_ENTRY(20261123 无 `SET G_PDraftId TO G_PPoId`)；正确版 FORM_CLEAN(20261128)在 V3，PO-000039 用它成功。上会话误改 V2，本会话误点 V2 Run。切 V3 子代理(deleg_58b9eec6)派出。
- [MEM-CANDIDATE] 缺口1 修复经验：PAD body 的 SendKeys(SendTextAsHardwareKeys:False) 软件模拟关不掉 DevExpress 预览窗，需硬件按键或 agent-desktop focus+alt+f4 --force。
- [PROGRESS] 已备未执行：scratch/ledger-cut.ps1(截账到 seq931+移回 PO-000040/41)、scripts/rerel-case-receipts.mjs(3 收货单重新 release)。
- [PROGRESS] V3 切换完成(deleg_58b9eec6：V2 停 V3 Running)。已执行 ledger-cut(截到 seq931)+重启 worker+移回，PO-000040 用 V3 FORM_CLEAN 录入成功(DRAFT_ID=PO-000040)但 readback 发现 IRS PO26000806 有 2 行相同明细(期望1行)——第一次 V2 超时残留 1 行 grid 草稿未清 + 这次录入 1 行叠加。worker 防重复 halt(readback_failed)。预览窗 w-14881206 又残留。PO-000041 在 Pending。
- [PROGRESS] 待做：删 PO26000806(PODtl 2行+POHdr 1行，PowerShell 直连 .\IRS iReliance)→关预览窗+清 grid→截 ledger+移回+重启 worker→V3 重录 2 张→re-release 3 收货单→录 3 GRN。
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
