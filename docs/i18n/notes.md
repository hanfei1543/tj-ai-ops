# 英文 JSON 回填注意事项（不改网站）

- `po.form.price` — 「单价」→ `Unit Price`。清单把一个金额输入框和三个表头（CombinePoPage、ReceiptFormPage、ReceiptDetailPage）共用同一 ID。现按清单标记的输入框语境用 `Unit Price`；回填时应拆槽位，三个表头用锁定写法 `Price (RM)`。不新增 JSON ID，以保持原清单 401 键。
- `gr.detail.notice.mapping_saved` — 「进货系统采购单号已登记（含可核查证据）。请重新点『发任务给电脑』生成任务。」→ `IRS PO No. saved with evidence that can be checked. Select Release to IRS again to create the task.` 中文提示引号内的旧按钮名和当前页面按钮「提交处理」不同；英文按该按钮已定稿的 `Release to IRS` 对齐。这里不核定补号后的实际工作流，也不改中文。
- `gr.form.second_batch_badge` — 「已有收货记录 · 本批不预填」→ `Repeat · Blank`。短徽章和同处 `gr.form.second_batch_hint` 配套使用，后者保留完整含义。
- `combine.do_label`、`gr.form.do_no`、`gr.form.err.doc_before_release`、`gr.form.doc_rule`、`gr.val.doc_numbers`：原文中的 `Delivery Order No.` 使用定稿表指定的 `DO No.`；不是另立译法。

## 建议补充的术语或槽位约定（不改定稿表）

- 收货日期 → `Received Date`（149 条定稿已有实际用例，建议补入总表）。
- 来源分配 → `Source PO Allocation`；复核说明 → `Review Note`（与 `Variance Note` 分开）。
- 建议明确 `收货事件` 在普通提示中简称 `receipt` / `receipt record`，只在技术语境使用 `receipt event`；`GRN No.` 指实际单据编号，不把网站草稿也叫 GRN。
- 先按出现位置核实表头与字段是否混用同一 ID，再校验专业术语；遇固定合集不私增 ID。给跨片段拼接的译文保留必要边界空格（例如恢复草稿提示前缀）。
