# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 11:49 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：缺口1 修复 body 已生成并写到 Outbox（v3_po_commit_fix.txt=129动作/v3_grn_commit_fix.txt=191动作，Alt+F4 改硬件按键 True）。下一步=停 V3 Main→粘贴2 body→核对动作数→Save→重开核对→重启 V3→建3新单连跑验证零救火。
- **当前焦点**：修 V3 缺口1（关预览窗），达成「网站推送→auto PO→auto GR→回传网站」连续闭环零救火（用户明确要求，失败就修重测）。
- **下一步**：① 停 V3 Main(Status Running 需先 Stop 才能编辑) → ② 粘贴 PO_COMMIT(129)+GRN_COMMIT(191) 修复 body → ③ 核对动作数+Save+重开核对 → ④ 重启 V3 Main → ⑤ 建3新单+网站推送+dispatcher → ⑥ 盯连续跑，中途预览窗/草稿/超时都算失败需修。
- [待核实] 缺口1 根因=Alt+F4 用 SendTextAsHardwareKeys:False(软件模拟)关不掉 DevExpress 预览窗，改 True(硬件按键)修复；V3 现 PO_COMMIT=117动作/GRN_COMMIT=189动作均无缺口1。
- **已排除/勿重试**：勿重跑建单脚本(3张已建已闭环)、勿再 unhalt、勿误点 V2 Run(应跑 V3)、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复。
- **对外简报**：3 张 PO 和 3 张 GRN 都拿到了单号，但中间靠手动关窗口救了几次火，不是连续自动跑。已定位根因——关预览窗的按键发错了方式，修复文件已备好，下一步部署后建 3 张新单连跑验证。
- [机器铁证] 3 张 PO 闭环：PO-000039→PO26000805/040→PO26000807/041→PO26000808（各 1 行明细 readback 通过）；3 张 GRN 闭环 GN26007145/146/144。
- [机器铁证] 修复 body 已写 Outbox：v3_po_commit_fix.txt(7408B=129动作)、v3_grn_commit_fix.txt(10032B=191动作)。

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

- [PROGRESS] 删重复单完成：PO26000806 已删（PODtl 2行+POHdr 1行，带防护先查 header=1/detail=2 再删），删后独立 SQL 回查 row_count=0/document_found=false。
- [PROGRESS] 3 张 PO 全部闭环：PO-000039→PO26000805/040→PO26000807/041→PO26000808（各 1 行明细 readback 通过），3 张 GRN 闭环 GN26007145/146/144。全程靠手动关预览窗救火，非连续跑。
- [PROGRESS] 缺口1 根因定位：关预览窗 Alt+F4 用 SendTextAsHardwareKeys:False(软件模拟)关不掉 DevExpress 预览窗；V3 flows 源文件确认 PO_COMMIT=117动作/GRN_COMMIT=189动作均无缺口1。生成修复 body：v3_modified/PO_COMMIT(129动作)+GRN_COMMIT(191动作)，Alt+F4 改硬件按键 True，IF/END 平衡验证通过，已写 Outbox(v3_po_commit_fix.txt/v3_grn_commit_fix.txt)。
- [PROGRESS] 待做(用户要求零救火连跑)：停 V3 Main(当前 Status Running)→粘贴2修复 body→核对动作数→Save→重开核对→重启 V3→建3新单网站推送→auto PO→auto GR→回传网站，全程无手动干预才算成功。GRN 残留预览窗 w-23137426 已关。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:1d737738fa1d96836f1a -->
## CLI 自动交接状态

- 时间：2026-11-28T11:46:58+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/1d737738fa1d96836f1a.json`
- 原会话：`20261128_105844_64680c`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
