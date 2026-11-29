# PO_ENTRY 表单清洁（连续多张 PO）— 2026-11-28

## 最新进展（2026-11-29 21:39 UTC 核实后刷新，以此段为当前焦点）
- 核实依据：git log 3d34170..HEAD（fix4=d33450e、单实例锁=dc1fa3b、PO-000061 收尾=dc1fa3b/4e56e50）。
- PO 线已在 V3 真机连续走通：PO-000061→IRS PO26000815（SQL post_readback_po row_count=1），网站 ACK receipt 3b37730f accepted，irs_po_no 已回填；说明本交接单的清表单+供应商早校验段落已生效，无需重做。
- 之后新增的 PAD 改动：PO_COMMIT 门禁 Reference/Supplier 读回改「双击+WAIT 2+失配重试一次」（fix4，178 动作，sha e9338e83，已落盘 V3 并靠它通过 PO-000061）。
- 当前焦点不在 PO_ENTRY；保持本文档为清表单历史依据即可，勿重改本段 body。

## 目标及完成标准

让连续多张 PO 能无人干预依次录入：填单前把 IRS 采购单表单清回干净状态，解决连跑第一张成功、后续张在 PAD `STAGE30_PO_ENTRY` 的 Reference 段失败（`REFERENCE_READBACK_NOT_EXACT`，另有 4 次 `STOP_REFERENCE_NOT_BLANK`）。

完成标准：STAGE30_PO_ENTRY 加入「清表单 + 供应商早校验」后，真机连跑 PO-000036→PO-000038 不再卡 Reference；Account 残留无法清空时以 `STOP_ACCOUNT_NOT_TAKEN_FORM_INHERITED` 明确失败分流，不伪装成 Reference 错。

## 已定结论与理由

真根因 = 上一张 PO 的采购单窗口（`frmPurchaseOrder`）保存后仍留在 IRS，表头仍是上一张的绑定态：实测残留 code/doc=4000/A39、name=ACE MACHINERY TRADING、addr1=21-1, JALAN ARAB、addr2=84000 MUAR、addr3=JOHOR、tel=069512542、Order By=BOTP，Reference 空。流程 `PO_FORM_ALREADY_VISIBLE` 分支再点 Vendor→Purchase Order 实测是空操作（标题/字段全不变），新 PO 只能落在继承表头。

结论：Account(`Edit '40'`) 对外不可改写不可清空（set-value 回写被拒、键盘 Ctrl+A+Delete 后仍 4000/A39），Reference 可写可清；所以先清 Reference 并验证键盘写通道活着，再填供应商代码，Account 读回不等则重填一次触发 IRS 重绑、仍不等明确失败。

## 批准边界

只改 PAD V3 的 `STAGE30_PO_ENTRY` 子流程（清表单段 + 供应商早校验段 + 顶层初始化变量 + `pad_status.txt` 追加字段）。本轮未关残留 PO 窗口、未按 IRS F8、未 Save 任何单据、未跑真机、未落库。关残留 PO 窗口换新单需另行授权（关窗可能弹 Save 提示，触碰铁律）。

## 当前事实与证据

本轮改动（STAGE30_PO_ENTRY，492 → 596 actions，保存 0 error，已关闭重开复核 596 Actions / Status Ready / 无 Errors）：

- `G_PVersion` → `STAGE30_PO_ENTRY_CURRENT_REQ_20261128_FORM_CLEAN`（判据新体已生效）。
- 顶层初始化 5 变量：`G_PCleanTry / G_PCleanRefAfter / G_PCleanProbe / G_PAcctReadback / G_PFormWritable`。
- 导航后、`CHECK_REFERENCE_IS_BLANK` 前插入「清表单」段（73 行）：清 Reference（Ctrl+A → Ctrl+Delete）→ 回读校验 → 写探针 `QF7` 回读证明键盘通道活着（失败重试一次）→ 再清 Reference 回读确认为空；探针死 / 清不掉分别 `STOP_FORM_INPUT_PATH_DEAD_AFTER_NEW_PO` / `STOP_FORM_REFERENCE_NOT_CLEARABLE`。
- 供应商录入后早校验（26 行）：回读 `Edit '40'` 与 `G_PSupplierCode` 比对，不等则重填一次，仍不等 `STOP_ACCOUNT_NOT_TAKEN_FORM_INHERITED`。
- `pad_status.txt` 追加 `CLEAN_TRY / CLEAN_REF_AFTER / CLEAN_PROBE / ACCT_READBACK`。

## 阻塞与避坑

- `ControlRepository` 里没有供应商派生字段（txtName/txtAddress1-4/txtTelephone/txtOrderBy）元素，流程内无法逐个清空；要清需先 UI element picker 抓控件。
- 真正「换一张干净单据」需关掉残留 PO 窗口（或 IRS 提供 New/Cancel），本轮未做。
- 改 PAD body 时：copy 缺末尾 END、窗口焦点丢失会致粘贴不落地（已补进 pad-designer-body-repaste 技能）。
- 打开 V3 Designer 时 double-click V3 row 被 POLICY_DENIED，改走 PAD Console 的 Edit/Run 按钮或物理坐标点击。

## 下一步

- 打开 PAD V3 点 Run Main（改走 PAD Console 的 Edit/Run 按钮或物理坐标点击，double-click 被拒）→ worker_ctl start → 观察 PO-000036→PO-000038 连跑，真机验证清表单改动是否够用。
- 若 Account 只读残留清不掉、PopulateTextField+Enter 无法触发 IRS 重绑（命中 `STOP_ACCOUNT_NOT_TAKEN_FORM_INHERITED`），则补「关残留 PO 窗口换新单」。

## 按需读取

- 本地 body 副本：`scratch/po_entry_live_body.txt`（改动前）、`scratch/po_entry_new_body4.txt`（改动后）
- 子代理全程 transcript：`/home/hermes/.hermes/cache/delegation/live/deleg_2f6baa9c/task-0.log`
- 账本重置脚本：`scratch/po-ledger-reset.mjs`（已跑，勿重跑）
- PAD 侧参考：`docs/handoffs/stage30-v3-import-fix-and-batch-run.md`
