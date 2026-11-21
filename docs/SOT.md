# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 20:35

## 1 当前焦点与下一步
- **接续锚点**：SQL 只读通道已修复并部署（DEPLOY_OK），下一步 = 重录 GR（PO26000784）+ 单次受控 Save + POST_SAVE_READBACK 拿真实 GRN。
- **当前焦点**：[待核实] 2026-11-22 方案 A 部署完成——bridge 增受控 SQL 入口（pre_save/post_readback，固定脚本+SHA256+参数校验）已部署 DEPLOY_OK；.ps1 改纯 ASCII 消除 PowerShell5.1 编码乱码；SQL pre_save 已查回 PO26000784 真实数据（supplier 4000/C17、A01 剩 1、VSL500-B 剩 3、历史 GRN 0）；回归全过（post_readback 入口正常、Downloads Outbox 写恢复、PO/GR Queue 保留、launch 仍拒）。
- **下一步**：① 确认 Business Date 仍 22-Nov + IRS POS 状态 ② 重录 GR（F6 流：PO26000784 / 4000-C17 / A01×1 + VSL500-B×3 / TEST-INV-784）③ Durable Save Intent + 完整 Grid 核对 ④ 单次受控 Save/Yes/Post ⑤ POST_SAVE_READBACK 独立回查真实 GRN。
- **已排除/勿重试**：保持生产 bridge 不 rollback；不新增 Stage/Mock；不重测 Qty V4；不把 QA 合成 Receipt Event 映射成真实单；无真实 Approved Receipt Event 不发 verified ACK；保存结果不明禁第二次 Save；.ps1 用中文注释会触发 PowerShell5.1 编码乱码（改纯 ASCII）。
- **对外简报**：卡住的那道「查库存/防重复」的只读通道已经修好并部署上线，还顺便恢复了文件传输。现在能查回真实库存了（A01 剩 1、VSL500-B 剩 3、无重复），接下来就是把收货单录进去、做那一次真实保存、拿回真实 GRN 号。
- **[待核实]** bridge 增 SQL 入口已部署 DEPLOY_OK；SQL pre_save 查回 PO26000784 真实剩余 1+3、历史 0。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）
- 部署记录：bridge 受控 SQL 入口已部署 DEPLOY_OK（部署脚本 scripts/windows/deploy-sql-bridge.ps1 + 回执 C:\TJ_STAGE29\bridge_deploy_receipt_sql.json，备份 bridge.js.bak-sql-20261122T070221）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。

## 3 未归档缓冲池

- [PROGRESS] 2026-11-21 29F/29G 代码接线完成（worktree 29g-prep 未提交，290/290 测试，父独立复跑通过）：price-pattern 转义正则 + requireFrozenReceiptAuthorization 冻结闸入 workbook 生成器；worker.mjs 接保存前闸（intent-store + preSaveDedupeAudit + createPreSaveGuard）；qty-plan 增 auditObservedRows 全行只读；post-save-readback.ps1（真实 schema GoodReceiveHDR/DTL，父已修关联列 GRD_DocNo）。真机 UIA 只读：Vendor=txtCode 自动带出、grid 18 列全行可读、row1+ 编辑 BLOCKED、GR Date=GRH_PostDate（无表单字段）。
- [待核实] 2026-11-21 numpad 纠正：Qty 编辑是独立弹窗 frmNumpad→txtNumber1（非网格 in-place 编辑），V4 成功路径保留；已改 docs/irs-pos-ui.md + windows-tunnel-bridge 技能。
- [PROGRESS] 2026-11-21 首笔真实 GRN 授权推进：用户选 B（保持生产 bridge）+ 授权单笔受控 Save（PO26000784/4000-C17/A01×1+VSL500-B×3=57.56/TEST-INV-784/22-Nov）；业务日期重启登录后 16→22/Nov；发现 SQL 只读通道断（bridge 禁 launch）；用户选方案 A（修 bridge 增受控 SQL 入口 + 一次性部署）。未 Save、未部署修复版。
- [PROGRESS] 2026-11-22 方案 A 部署完成：bridge 受控 SQL 入口（pre_save/post_readback）已部署 DEPLOY_OK；.ps1 改纯 ASCII 消除 PowerShell5.1 编码乱码（首次部署发现中文注释被 ANSI 拆坏致解析错误）；SQL pre_save 查回 PO26000784（supplier 4000/C17、A01 剩1、VSL500-B 剩3、历史 GRN 0）；回归全过（post_readback 入口、Downloads Outbox 写恢复、PO/GR Queue 保留、launch 仍拒）。经 Agent Desktop 驱动 Run 对话框（press win+r --force + set-value + return）执行自包含部署脚本（SHA256 校验 + 备份 + 自动回滚）。
