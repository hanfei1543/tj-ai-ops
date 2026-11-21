# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 23:53

## 1 当前焦点与下一步
- **接续锚点**：等用户 AI 回复 PAD 文件（含缺的 3 个 selector：txtCode 供应商框 / txtCompany / F8 Save 确认弹窗）。收到即整合进 Flow 副本（复用 V4 已验证的 F6/`>>`/Invoice/Grid 读回，不重录不重测）+ 接已建好的 MANUAL_AUTHORIZED_TEST 输入 XLSX + Durable Save Intent + SQL 双查，然后实机跑 PO26000784 拿真实 GRN。IRS 机已装好开机自启+隧道自动重连（完全隐藏）。
- **当前焦点**：[机器铁证] PO26000784 仍未 Save、无真实 GRN（SQL pre_save：历史 0、A01 剩 1 / VSL500-B 剩 3、Business Date=22/Nov）。已交付 MANUAL_AUTHORIZED_TEST 输入 XLSX + Durable Save Intent（payload_sha256 cb59b289…，单次 token，scratch/tj-manual-test/）。已读穿 V4 源码 + 16 ControlRepository：缺 txtCode/txtCompany/Save 确认 3 个 selector。IRS 机开机自启+隧道自动重连已装（C:\irs\autostart-tunnel.ps1 + start-hidden.vbs，任务 TJ-Tunnel-Autostart Ready，隐藏，autostart.log 已确认 START）。
- **下一步**：① 收到用户 AI 的 PAD 文件 ② 整合 Supplier txtCode 自动键入（FocusAndSendKeys + 校验 txtCompany=CHIN LAI HARDWARE）+ F8 Save 接线（受控单次）③ 实机跑 → SQL post_readback 独立核验 GRN/Supplier/Reference/PostDate/两行 Qty·Price ④ 全通过才报真实 GRN；Website 无真实 Receipt Event 不发 verified ACK。
- **已排除/勿重试**：Agent Desktop 逐格手点 GRN（set-value 对 DevExpress 不生效，只有物理键盘 type --headed 能写入）；重测 V4 Qty；新增 Stage/Mock；重录 Selector；伪造 Website 冻结审批；把 mock_only 简单改 False 绕过审批闸；保存结果不明禁第二次 Save。
- **对外简报**：收货录入改用固定机器人（PAD）跑，不再靠 AI 手点。已把电脑设成开机自动连接、隧道断线自动重连（全程隐藏窗口），人不在场也能连。当前还没保存、没 GRN 号（查库确认无重复）。下一步把机器人缺的三个界面识别点补齐，跑第一张真实单。
- **[待核实]** V4 实测范围 = F6 选 PO + `>>` 带明细 + Invoice 输入 + frmNumpad→txtNumber1 Qty + Grid 读回；Save/Yes/Post、动态 Supplier、row1+ Qty、SQL 回查均未接。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）
- 部署记录：bridge 受控 SQL 入口已部署 DEPLOY_OK（部署脚本 scripts/windows/deploy-sql-bridge.ps1 + 回执 C:\TJ_STAGE29\bridge_deploy_receipt_sql.json，备份 bridge.js.bak-sql-20261122T070221）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：MANUAL_AUTHORIZED_TEST 输入 XLSX + Save Intent 在 scratch/tj-manual-test/（APPROVED_GR_NATIVE_INPUT.xlsx + save-intents.jsonl）。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 构建脚本有 base64 展开 bug（4.6MB 异常），需按 V4 原文件重做，勿直接使用该副本。

## 3 未归档缓冲池

- (空)
