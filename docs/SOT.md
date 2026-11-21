# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 23:13

## 1 当前焦点与下一步
- **接续锚点**：SQL 只读通道已部署 DEPLOY_OK。IRS POS 现停在 Purchase Order 空页（非 GR），第一动作 = 导航到 frmGoodsReceive（Goods Received Note）窗口 → 重录 PO26000784 → 单次受控 Save → POST_SAVE_READBACK 拿真实 GRN。GR 录入路径：txtCode=4000/C17（自动带出 txtCompany CHIN LAI HARDWARE）→ txtInvoiceNo=TEST-INV-784 → F6(sbPOList) 选 PO26000784 载入明细 → gridcInvoiceDTL 核对 → F8 Save。
- **当前焦点**：[待核实] 2026-11-22 方案 A 部署完成——bridge 增受控 SQL 入口（pre_save/post_readback，固定脚本+SHA256+参数校验）已部署 DEPLOY_OK；.ps1 改纯 ASCII 消除 PowerShell5.1 编码乱码；SQL pre_save 已查回 PO26000784 真实数据（supplier 4000/C17、A01 剩 1、VSL500-B 剩 3、历史 GRN 0）；回归全过（post_readback 入口正常、Downloads Outbox 写恢复、PO/GR Queue 保留、launch 仍拒）。
- **下一步**：① 确认 Business Date 仍 22-Nov + IRS POS 状态 ② 导航 frmGoodsReceive + 重录 GR（txtCode=4000/C17 / txtInvoiceNo=TEST-INV-784 / F6 选 PO26000784 / A01×1 + VSL500-B×3；Qty 编辑走 frmNumpad→txtNumber1 弹窗，非网格 in-place）③ 建立并持久化 Durable Save Intent（检查有无相同/冲突 Intent）+ 完整 Grid 核对（按 Item Code 逐行，总额 57.56）④ 单次受控 Save/Yes/Post（结果不明禁第二次 Save）⑤ POST_SAVE_READBACK 独立回查真实 GRN（核 GRH_PostDate=22-Nov + GRH_Reference=TEST-INV-784 + 2 行 Qty/Price）。
- **已排除/勿重试**：保持生产 bridge 不 rollback；不新增 Stage/Mock；不重测 Qty V4；不把 QA 合成 Receipt Event 映射成真实单；无真实 Approved Receipt Event 不发 verified ACK；保存结果不明禁第二次 Save；.ps1 用中文注释会触发 PowerShell5.1 编码乱码（改纯 ASCII）。
- **对外简报**：卡住的那道「查库存/防重复」的只读通道已经修好并部署上线，还顺便恢复了文件传输。现在能查回真实库存了（A01 剩 1、VSL500-B 剩 3、无重复），接下来就是把收货单录进去、做那一次真实保存、拿回真实 GRN 号。
- **[待核实]** bridge 增 SQL 入口已部署 DEPLOY_OK；SQL pre_save 查回 PO26000784 真实剩余 1+3、历史 0。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）
- 部署记录：bridge 受控 SQL 入口已部署 DEPLOY_OK（部署脚本 scripts/windows/deploy-sql-bridge.ps1 + 回执 C:\TJ_STAGE29\bridge_deploy_receipt_sql.json，备份 bridge.js.bak-sql-20261122T070221）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。

## 3 未归档缓冲池

- (空)
