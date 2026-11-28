# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-28 09:03 UTC（本会话：V3 Main 已 Run；worker 处理 PO-000036 触发 WORKER_HALTED——SQL 铁证 36 已入账 PO26000802，防重复保护正确触发非故障；账本误重置待纠正）

## 1 当前焦点与下一步
- **接续锚点**：worker deploy 处理 .env 不一致——mf.json（scratch/mf.json）的 .env sha256 记录为 cebb86d1，Windows 现状为 45e4cd31，deploy 被保护机制 abort（防覆盖凭据）。确认 Windows .env 为权威后更新 mf.json 再 worker_ctl deploy。
- **当前焦点**：护栏改造进行中。缺口1/2 body 已部署到 V2 Designer（动作数 129/492/191/581 核对通过、Save 落盘、重开无 Errors）；缺口3 worker deploy 被 .env 保护机制阻断（.env hash 不一致，deploy aborted）。
- **下一步**：① 处理 .env 不一致（更新 mf.json 的 .env sha256 → worker_ctl deploy 部署缺口3 skip_safe 代码）→ ② 关残留 GOODS RECEIVED NOTE 预览窗 → ③ 真机连续 3 张模拟订单验证一次过。
- [机器铁证] 全部 5 张闭环：PO 34→799/35→800/36→802/37→801/38→803；GRN 34→GN26007131/35→142/36→141/37→140/38→143。
- **已排除/勿重试**：勿重跑账本重置脚本（38 已 verified）；5 张已收勿重收；agent-desktop 对 IRS 字段 click/type POLICY_DENIED；勿 double-click V3 row；PO-000033/34 历史终态勿动；勿碰 V3 Designer（w-11471606）；残留 GOODS RECEIVED NOTE 预览窗（w-6099300）真机验证前先关；worker deploy 的 .env 不一致是保护机制，勿强行覆盖 .env 文件。
- **对外简报**：你要的「点一次跑到底」三块代码都改好了——失败自动跳过、关打印窗口、每张复位，改好的东西也贴进电脑了。剩最后一步：电脑上 worker 的部署被一个凭据文件的保护机制拦住（防误覆盖），处理掉就能真机连跑 3 张验证。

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

- [PROGRESS] 缺口1/2 body 已部署到 V2 Designer：4 个 body（PO_COMMIT/PO_ENTRY/GRN_COMMIT/GRN_ENTRY）加关打印预览(alt+f4)+复位(Escape+Vendor Tab)，粘贴动作数核对 129/492/191/581、Save 落盘、重开 Errors 0。缺口3 worker deploy 被 .env 保护机制阻断：mf.json .env sha256 记录 cebb86d1 vs Windows 现状 45e4cd31，deploy aborted（防覆盖凭据）；未部署缺口3、未真机验证。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:7661517c266ddbc44bea -->
## CLI 自动交接状态

- 时间：2026-11-28T09:03:43+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/7661517c266ddbc44bea.json`
- 原会话：`20261128_075233_e59cab`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
