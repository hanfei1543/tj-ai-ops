# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 16:34 UTC（本会话：3 PO+3 GRN 闭环靠手动救火；缺口1 根因=Alt+F4 软件模拟关不掉预览窗，修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：PO-000056已整单跑通(IRS单号PO26000813)，下一步=用户网站试跑1张(盯打印预览窗)→稳定后部署「存完自动关打印页」修复→接auto GR。
- **当前焦点**：PO_COMMIT修复真机验证通过(PO-000056走完全链路，IRS保存PO26000813/164.00/1行全对)；打印预览窗已手动关(focus-window+alt+f4 --force)；缺口1(存单后自动关打印页)修复body仍待部署V3；worker恢复5步已沉淀进pad-designer-body-repaste技能。
- **下一步**：①用户网站试跑1张(我盯跑+负责关打印页) ②部署缺口1修复(Alt+F4→SendTextAsHardwareKeys:True) ③连续多单验收(3张) ④auto GR继续GRN闭环。
- [待核实] PO_COMMIT修复已验证生效；重跑PO前必须先清IRS残留草稿(否则entry追加重复行，且IRS_Select_UOM的ordinal selector失效)。
- **已排除/勿重试**：勿重跑建单脚本、勿盲目 unhalt、勿误点 V2 Run、勿碰 V2 Designer、勿把软件模拟 Alt+F4 当修复；勿再给普通单前端加「采购日期」输入框(已撤销)；勿在IRS表单未清空时重跑PO entry(会追加重复行)。
- **对外简报**：测试单PO-000056整单跑通了(IRS单号PO26000813、金额164一行正确)。你现在可以在网站试录1张采购单，系统会自动跑；唯一要注意的是每存一单会弹一个打印预览窗，我会帮你关(或稍后把自动关窗的修复也部署上)。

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

- [PROGRESS] PO-000056跑通后收尾：打印预览窗(缺口1残留)已手动关(focus-window+alt+f4 --force)；worker恢复5步(reset账本+移xlsx+unhalt+先PAD Run再restart)已沉淀进pad-designer-body-repaste技能；动作数核对改用screenshot+vision(find --role option虚拟化不可靠)。缺口1自动关窗修复body仍待部署V3。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:970967d42b57da8183a7 -->
## CLI 自动交接状态

- 时间：2026-11-29T16:34:26+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/970967d42b57da8183a7.json`
- 原会话：`20261129_155421_2fef8f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
