# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-21 20:35

## 1 当前焦点与下一步
- **接续锚点**：Windows 真机只读 SQL 已 PASS、机器身份确认 WIN-5298T0DF8HM、Downloads 桥只读已验；下一阶段 = ① 待用户确认 commit 隔离 worktree（不 push）② price-pattern + 审批门接进 29F workbook 生成器 ③ 实机捕获 Vendor 自动选择 + row1+ Qty + 真正 GR Date selector ④ 之后才 G-Commit 单笔受控 Save + 独立 readback + Website GR ACK。
- **当前焦点**：[机器铁证] 2026-11-21 Windows 真机只读 SQL 诊断 PASS——6 查询全 ok（server_clock / GR+POHdr+PODtl 列元数据 140 列 / po_header / po_details_remaining / 历史 GR 明细+抬头均 0 行）；PO26000784 两行剩余 1+3=4（全未收货）、历史 GRN 0 行即无重复收货证据；目标机 WIN-5298T0DF8HM（.\IRS / iReliance）；Downloads 桥 list/read 实测通（zip SHA 1e0926de… 与 SOT 一致，未改桥）。
- **下一步**：① 待确认 commit 隔离 worktree（不 push）② price-pattern + 审批门接进 stage29f-native-workbook.mjs 生成器 ③ 实机捕获 Vendor 自动选择 + row1+ Qty + 真正 GR Date selector ④ 之后才 G-Commit 单笔受控 Save + 独立 readback + Website GR ACK。
- **已排除/勿重试**：不重测 29A–E / 29F binding / Qty V4；不建 VM/测试账套；不删 CHECK 当真准入；不用 PO26000780/GN26006923；不把 QA PO-000029 映射到 784；不跑 PAD Main 静态候选（DO_NOT_RUN，safe_to_run=false）；不投递 mock_only=false 假任务；真 Save 前必须现场查 GoodReceiveDTL 当日剩余。
- **对外简报**：真机只读 SQL 已跑通——PO26000784 还剩 4 件没收货、历史没有重复收货记录；目标机身份确认无误，你电脑下载目录里的交付包 Hermes 现在能直接读了，以后不用再手动传文件。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/stage29g-prep.md（29G 保存前准备，13 测试，未接入 worker.mjs）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（Telegram 收到，SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/；整合落点 worktree 29g-prep 未提交）

## 3 未归档缓冲池

- [PROGRESS] 2026-11-21 Windows 真机只读 SQL PASS（WIN-5298T0DF8HM / .\IRS iReliance；PO26000784 剩余 1+3、历史 GR 0 行、无重复收货证据）；Downloads 桥 list/read 实测通、zip SHA 与 SOT 一致、未改桥。诊断 JSON：C:\TJ_STAGE29\GR_SQL_READONLY_PO26000784_20261121T205017Z.json（VPS 副本 scratch/ 同名）。
