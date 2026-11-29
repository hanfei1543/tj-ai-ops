# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 15:54 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：继续重贴STAGE30_PO_COMMIT修复body到V3 Designer——先解决切tab卡点。
- **当前焦点**：修复body已生成写到Outbox(148行加聚焦)，但重贴卡在切STAGE30_PO_COMMIT tab(语义click/focus/物理mouse-click都切不到，Main始终selected)。
- **下一步**：①解决切tab(试SubFlowDropDown下拉点选或重核tab坐标物理点击) ②focus Actions listbox(ProgramItemsListBoxActions)后ctrl+a→ctrl+x→clip_set→ctrl+v重贴 ③核对148动作+Save+重开 ④unhalt worker+重跑PO-000056 ⑤通过后继续GR。
- [待核实] 保存失败根因=STAGE30_PO_COMMIT读回Reference(Edit'...r8_ad1'8)在录入明细后焦点丢失读错框；修复=读回前加Click+WAIT3+Click聚焦(仿body6成功模式)，body已生成未部署。
- **已排除/勿重试**：勿重跑建单脚本、勿盲目 unhalt、勿误点 V2 Run、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复；勿再给普通单前端加「采购日期」输入框(已撤销)。
- **对外简报**：测试单PO-000056录入全对，卡在最后「保存」时程序核对编号读错框、为防重复入账主动停住没存（IRS确认没存进去）。根因已定位、修复方案已备好，只差把修复贴回PAD那一步（卡在切标签页），下次继续。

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

- [PROGRESS] PO-000056保存失败根因定位+修复body生成：commit fail-closed(reason=REFERENCE_READBACK_MISMATCH_NO_SAVE)，IRS界面确认录入正确(Reference=PO-000056/4000-C17/164.00全对)+post_readback_po row_count=0确认没存(不重复入账)；根因=保存动作体读回Reference时焦点丢失读错框，修复body(读回前加Click+WAIT3+Click聚焦)已生成148行写到Outbox，重贴卡在切STAGE30_PO_COMMIT tab。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:49a5cec16801000bcf03 -->
## CLI 自动交接状态

- 时间：2026-11-29T15:54:21+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/49a5cec16801000bcf03.json`
- 原会话：`20261129_145014_dc1f30`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
