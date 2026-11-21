# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 20:35

## 1 当前焦点与下一步
- **接续锚点**：29F/29G 代码接线已完成（worktree 29g-prep，290/290 测试过，未 commit）、真机 UIA 只读探针已核（Vendor 走 txtCode、grid 全行可读、row1+ 编辑仍 BLOCKED、GR Date=GRH_PostDate 无表单字段）；下一阶段 = ① 待用户确认 commit 隔离 worktree（不 push）② 用户确认单笔受控 Save 的具体单据与库存影响 ③ 之后才 G-Commit 单笔 Save + post-save-readback + Website GR ACK。
- **当前焦点**：[机器铁证] 2026-11-21 29F/29G 接线完成——price-pattern 转义正则 + requireFrozenReceiptAuthorization 冻结闸接入 stage29f-native-workbook.mjs；worker.mjs 接 createIntentStore/preSaveDedupeAudit/createPreSaveGuard 保存前闸（commitSave 前 dedup）；qty-plan 增 auditObservedRows 全行只读核对；post-save-readback.ps1 用真实 schema GoodReceiveHDR/DTL；离线测试 290/290（父独立复跑）。真机 UIA：Vendor=txtCode(4000/C17)自动带出 txtCompany、grid 18 列全行可读、row1+ 编辑 BLOCKED、无独立 GR Date 控件（GR Date=GRH_PostDate，GRH_UpdDate 只是更新时间戳）；Qty 编辑=独立弹窗 frmNumpad→txtNumber1（非 in-place），V4 路径保留。
- **下一步**：① 待用户确认 commit 隔离 worktree（不 push）② 用户确认单笔受控 Save 的具体单据/库存影响 ③ G-Commit 单笔受控 Save + 独立 SQL readback（核 GRH_PostDate 等）+ 认证身份匹配后才 Website GR ACK。
- **已排除/勿重试**：不重测 29A–E / 29F binding / Qty V4；不建 VM/测试账套；不删 CHECK 当真准入；不用 PO26000780/GN26006923；不把 QA PO-000029 映射到 784；不跑 PAD Main 静态候选（DO_NOT_RUN，safe_to_run=false）；不投递 mock_only=false 假任务；真 Save 前必须现场查 GoodReceiveDTL 当日剩余；row1+ Qty 编辑无已验证 selector，仍 BLOCKED 不猜。
- **对外简报**：代码接线做完了（价格正则、冻结回执闸、保存前去重、保存后独立 SQL 核对），290 项测试全过；真机界面也核过——供应商自动带出、明细表全行能读，但第二行数量编辑还没验证、收货日期系统自动记。现在只差你确认具体单子和库存影响，才做那一次受控保存。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）

## 3 未归档缓冲池

- [PROGRESS] 2026-11-21 29F/29G 代码接线完成（worktree 29g-prep 未提交，290/290 测试，父独立复跑通过）：price-pattern 转义正则 + requireFrozenReceiptAuthorization 冻结闸入 workbook 生成器；worker.mjs 接保存前闸（intent-store + preSaveDedupeAudit + createPreSaveGuard）；qty-plan 增 auditObservedRows 全行只读；post-save-readback.ps1（真实 schema GoodReceiveHDR/DTL，父已修关联列 GRD_DocNo）。真机 UIA 只读：Vendor=txtCode 自动带出、grid 18 列全行可读、row1+ 编辑 BLOCKED、GR Date=GRH_PostDate（无表单字段）。
- [待核实] 2026-11-21 numpad 纠正：Qty 编辑是独立弹窗 frmNumpad→txtNumber1（非网格 in-place 编辑），V4 成功路径保留；已改 docs/irs-pos-ui.md + windows-tunnel-bridge 技能。
