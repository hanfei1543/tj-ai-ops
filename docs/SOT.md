# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 19:50 UTC（本会话：PO-000058 走通 entry+readback 拿 IRS 单号 PO26000814；readback 修复 body7 验证成功；新卡点=Supabase token 401 杀 mapping_ack；缺口1 修复 body 已备好待部署 V3）

## 1 当前焦点与下一步
- **接续锚点**：部署缺口1（关打印预览）——把 v3_po_commit_fix2.txt（首行 CCommitVersion=PO_COMMITSAVE_STAGE30_V1，第138行 Alt+F4 硬件键 True）粘进 V3 的 STAGE30_PO_COMMIT、v3_grn_commit_fix2.txt（首行 G_Version=STAGE30_GRN_COMMIT_20261125，第161行 Alt+F4 True）粘进 STAGE30_GRN_COMMIT，Save 落盘。401 修复已部署完成。
- **当前焦点**：①401 根治已部署生效——worker.mjs 已换真实版（token 过期自动重登 + 401 自动重试一次），manifest sha256 已更新为 e2611207，worker 已 restart 且 running 正常无报错。②缺口1 关打印预览 body 已备好待粘 V3。readback 修复（body7）已实测生效：PO-000058 走通拿 IRS 单号 PO26000814。
- **下一步**：①粘缺口1 body（PO+GRN commit 的 Alt+F4 硬件键）进 V3 ②再跑一张 PO 验证「401 自动重登 + 自动关打印预览」都修好 ③缺口2（F4 关单）写进 commit 流程 ④PO 段稳定后转接入 auto good receive（自动收货 GR 段）。
- [待核实] PO-000058 走通拿单号 PO26000814（readback 修复验证成功）；401 根因=worker token 缓存无过期检查，已改 worker.mjs 真实版并部署 restart。
- **已排除/勿重试**：勿重跑 PO-000058 entry（单据已保存 PO26000814，重跑会重复入账）；勿重跑建单脚本；勿误点 V2 Run/碰 V2 Designer（V2 已关闭）；勿把软件模拟 Alt+F4 当修复（打印预览要硬件键）；F4(不是Ctrl+F4)=IRS退出关单；勿在 IRS 表单未清空时重跑 PO entry。
- **对外简报**：PO-000058 这张新单跑通了，真实存进系统拿到单号 PO26000814，之前卡住的「读回单号」这关修好了。现在还剩两个小修：登录凭证过期自动重登、保存后自动关打印页，都在做。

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
- V3 实例（STAGE30_UNIFIED_IMPORT_V3，w-79892576）7 子流程：Main/STAGE30_GRN_ENTRY/STAGE30_PO_ENTRY/STAGE30_PO_COMMIT/IRS_Add_Item/IRS_Select_UOM/STAGE30_GRN_COMMIT。body7（626 动作，readback 双 Click）已粘进 V3 的 STAGE30_PO_ENTRY 并保存落盘、Main 重 Run。V2 实例已关闭。缺口1 修复 body：scratch/v3_po_commit_fix2.txt（首行 CCommitVersion=PO_COMMITSAVE_STAGE30_V1，第138行 Alt+F4 硬件键 True）+ scratch/v3_grn_commit_fix2.txt（首行 G_Version=STAGE30_GRN_COMMIT_20261125，第161行 Alt+F4 True）。
- 401 根治改动：scripts/windows/gr-worker/worker.mjs（git 仓库为脱敏版 apikey:***，非可运行；Windows 部署版为真实版）。已加 tokenExpiresAt + parseJwtExp + ensureToken 过期检查 + rpcCall 401 自动重登重试一次。

## 3 未归档缓冲池

- [PROGRESS] 401 根治已部署：worker.mjs 换真实版（token 过期自动重登+401 自动重试），manifest sha256 e2611207，worker restart 正常。缺口1 关打印预览 body（v3_po_commit_fix2/v3_grn_commit_fix2，Alt+F4 硬件键）已备好待粘 V3。readback 修复 body7 实测生效（PO-000058 拿单号 PO26000814）。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:4f26ab987d32cf6893cc -->
## CLI 自动交接状态

- 时间：2026-11-29T19:18:36+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/4f26ab987d32cf6893cc.json`
- 原会话：`20261129_184402_6fa140`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
