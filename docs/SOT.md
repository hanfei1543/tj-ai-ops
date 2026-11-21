# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 20:35

## 1 当前焦点与下一步
- **接续锚点**：真实源码交接包已收到并完成离线整合（单实例锁 / qty-planner / 价格正则，20/20 测试过）；下一阶段 = ① 待用户确认 commit 隔离 worktree（不 push）② Windows 只读 SQL 诊断（PS1 已在包内）③ price-pattern + 审批门接进 29F workbook 生成器 ④ 实机捕获 Vendor 自动选择 + row1+ Qty + 真正 GR Date selector。
- **当前焦点**：[机器铁证] 收到真实源码包 `STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip`（经 Telegram，SHA 1e0926de…），verify-handoff 19/19 SHA 匹配、两份 PAD TXT 字节一致（99a4a082…）；隔离 worktree 新增 single-instance-lock / qty-plan / price-pattern 三模块并接 worker.mjs 单实例锁；离线测试 20/20。
- **下一步**：① 待确认 commit 隔离 worktree（不 push）② Windows 只读 SQL（`WINDOWS_GR_SQL_READONLY_ONCE.ps1`，PENDING_WINDOWS）③ price-pattern + 审批门接进 stage29f-native-workbook.mjs 生成器 ④ 实机捕获 Vendor 自动选择 + row1+ Qty + 真正 GR Date selector ⑤ 之后才 G-Commit 单笔受控 Save + 独立 readback + Website GR ACK。
- **已排除/勿重试**：不重测 29A–E / 29F binding / Qty V4；不建 VM/测试账套；不删 CHECK 当真准入；不用 PO26000780/GN26006923；不把 QA PO-000029 映射到 784；不跑 PAD Main 静态候选（DO_NOT_RUN，safe_to_run=false）；不投递 mock_only=false 假任务；真 Save 前必须现场查 GoodReceiveDTL 当日剩余。
- **对外简报**：数量自动改（1→2）已测通没保存；真实源码包也拿到了，离线安全模块（单实例锁、数量规划、价格转义）已整合、20 项测试全过。现在只差几处 Windows 界面信息（供应商自动选、第二行数量、真正收货日期）要你实机补一次，之后才能到「保存」那一步。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）

## 3 未归档缓冲池

- (空)
