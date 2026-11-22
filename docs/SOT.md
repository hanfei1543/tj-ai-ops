# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 23:53

## 1 当前焦点与下一步
- **接续锚点**：构建 PAD 整合 Flow 副本（复用 V4 F6/`>>`/Invoice/Grid + frmNumpad，加 txtCode SendKeys 填供应商 4000/C17 + 复用历史 Save/Yes + Qty 改 3/1 + Invoice TEST-INV-784）→ PAD 真机运行 → SQL post_readback 核验。不再用 Agent Desktop 手点输入。
- **当前焦点**：[机器铁证] SQL pre_save 00:20Z 复核通过：PO26000784 未保存、历史 GRN 0、A01 剩 1 / VSL500-B 剩 3、供应商 4000/C17、总额 57.56，与授权一致；press --headed f6 成功弹出 "Purchase Order List"(frmSearch) 窗口。Agent Desktop 往 IRS 文本框输入三路全失败（set-value 对 DevExpress 不响应、type 语义 POLICY_DENIED、type --headed 焦点丢失）——印证 PAD SendKeys 才是正解。[待核实] F6 选 PO 不自动带出供应商，需 txtCode 单独输入（代码→txtCompany 自动带出名称，docs/irs-pos-ui.md 已记 aid 3542810/2559568 但 PAD 原生 selector 未捕获）。当前 IRS 画面残留 txtCode="4000/C17、"（带顿号，上次会话手工填），txtCompany 空、PO 空、Grid 空、未保存。
- **下一步**：① 构建整合 Flow 副本（V4 骨架 + txtCode SendKeys + Save/Yes + Qty 3/1 + Invoice TEST-INV-784）② PAD Designer 导入并运行 ③ SQL post_readback 独立核验 GRN/Supplier/Reference/PostDate/两行 Qty·Price ④ 全通过才报真实 GRN；Website 无真实 Receipt Event 不发 verified ACK。
- **已排除/勿重试**：Agent Desktop set-value/type/type--headed 往 IRS 文本框输入（本轮三轮全失败，焦点丢失，勿再试）；重测 F6 供应商带出（已确认不自动带出）；重测 V4 Qty；新增 Stage/Mock；重录 Selector；伪造 Website 冻结审批；把 mock_only 简单改 False 绕过审批闸；保存结果不明禁第二次 Save。
- **对外简报**：查库确认这张单还没保存、没重复。机器人（PAD）能按 F6 弹出选单，但供应商不会自动跳出来，得机器人自己填供应商代码。AI 直接往 IRS 打字这条路走不通（试了好几种都失败），必须靠机器人 PAD 的按键——这跟之前判断一致。下一步把机器人流程补全，跑第一张真实单。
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
