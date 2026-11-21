# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 20:35

## 1 当前焦点与下一步
- **接续锚点**：用户已授权方案 A（修 bridge 增受控 SQL 只读入口 + 一次性 UltraViewer 脚本解除部署死锁 + 继续 PO26000784 首笔真实 GRN Save）；当前阻塞 = 生产 bridge 禁 launch 致 SQL 只读通道断。
- **当前焦点**：上一会话推进——用户选 B 保持生产 bridge 不 rollback，并授权首笔受控 GRN（PO26000784 / 4000-C17 / A01×1 + VSL500-B×3 共 57.56 / TEST-INV-784 / 22-Nov）；业务日期经重启 IRS POS + BOTP 登录已 16→22/Nov；确认 SQL 只读通道断（禁 launch + agent-desktop 无 SQL + SQLACC 未跑）；用户选方案 A。
- **下一步**：① 修 bridge 增受控 SQL 只读入口（PRE_SAVE_CHECK / POST_SAVE_READBACK，固定参数化 SELECT-only）② 一次性部署脚本（UltraViewer 执行 + SHA256 审查 + 自动回滚）解除部署死锁 ③ 回归验证 ④ 重录 GR + PRE_SAVE_CHECK + 单次受控 Save/Yes/Post + POST_SAVE_READBACK 拿真实 GRN。
- **已排除/勿重试**：保持生产 bridge 不 rollback（用户选 B）；不新增 Stage/Mock；不重测 Qty V4；不把 QA 合成 Receipt Event 映射成真实单；无真实 Approved Receipt Event 不发 verified ACK；保存结果不明禁第二次 Save。
- **对外简报**：日期问题已解决（业务日期自动对到 22 号），现在卡在「查库存/防重复的只读通道被安全收紧误伤断掉」，正在补一个受控的只读查询入口，补完就能做第一笔真实收货保存、拿回真实 GRN 号。
- **[待核实]** 业务日期已 22/Nov；生产 bridge 禁 launch 断 SQL 只读通道，待增受控 SQL 入口恢复。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）
- 注意: bridge-security-narrowing-deploy.md 状态过期（写「未部署」但收窄版实际已上线禁 launch），当前任务交接以本 SOT ## 1 为准，修复前刷新该交接单。

## 3 未归档缓冲池

- [PROGRESS] 2026-11-21 29F/29G 代码接线完成（worktree 29g-prep 未提交，290/290 测试，父独立复跑通过）：price-pattern 转义正则 + requireFrozenReceiptAuthorization 冻结闸入 workbook 生成器；worker.mjs 接保存前闸（intent-store + preSaveDedupeAudit + createPreSaveGuard）；qty-plan 增 auditObservedRows 全行只读；post-save-readback.ps1（真实 schema GoodReceiveHDR/DTL，父已修关联列 GRD_DocNo）。真机 UIA 只读：Vendor=txtCode 自动带出、grid 18 列全行可读、row1+ 编辑 BLOCKED、GR Date=GRH_PostDate（无表单字段）。
- [待核实] 2026-11-21 numpad 纠正：Qty 编辑是独立弹窗 frmNumpad→txtNumber1（非网格 in-place 编辑），V4 成功路径保留；已改 docs/irs-pos-ui.md + windows-tunnel-bridge 技能。
- [PROGRESS] 2026-11-21 首笔真实 GRN 授权推进：用户选 B（保持生产 bridge）+ 授权单笔受控 Save（PO26000784/4000-C17/A01×1+VSL500-B×3=57.56/TEST-INV-784/22-Nov）；业务日期重启登录后 16→22/Nov；发现 SQL 只读通道断（bridge 禁 launch）；用户选方案 A（修 bridge 增受控 SQL 入口 + 一次性部署）。未 Save、未部署修复版。
