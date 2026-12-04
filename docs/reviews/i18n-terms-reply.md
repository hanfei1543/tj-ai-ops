第一部分：术语裁定表
中文概念	建议英文	依据（IRS 原文 / 马来西亚惯例 / 裁定逻辑）	备注
收货（模块/单据/动作）	

模块/记录：Goods Received




单据：Goods Received Note (GRN)




动作按钮：Receive Goods

	IRS 原文 + 语法修正：IRS 入口按钮为 Goods Received，窗口标题为 Goods Received Note。但弹窗 Save Goods Receive ? 是本地软件常见的漏掉 -d 拼写错误，网页绝不能照抄。	按钮用动词短语 Receive Goods；列表与导航沿用 IRS 入口名 Goods Received；正式单据编号旁可简称 GRN。
数量	

表格列头：Qty




表单字段：Quantity

	IRS 原文：IRS 网格列名为 Qty，弹窗表单字段为 Quantity。	表格空间窄用缩写 Qty，表单空间宽用全称 Quantity，与 IRS 视觉习惯完全一致。
单价	

表格列头：Price 或 Price (RM)




表单字段：Unit Price

	IRS 原文 + 局部统一：IRS 采购网格写 U/Price、收货网格写 Price、弹窗写 Unit Price。网页表格建议统一用 Price（或带币种的 Price (RM)），比斜杠写法 U/Price 更易读；表单用 Unit Price。	马来西亚零售五金一律用 RM（不用 MYR）。
供应商 / 供应商编号	

供应商：Vendor




编号：Account

	IRS 原文（强制对齐）：IRS Ribbon 标签页叫 Vendor，编号叫 Account（如 4000/C05）。虽然马来西亚五金店员口语常讲 "supplier"，但网页若用 Supplier Code，店员去 IRS 核对时会找不到对应栏位。	建议全站统一为 Vendor 和 Account（含「复制给供应商」按钮改用 Copy for Vendor），彻底消除双系统切换的认知摩擦。
送货单号	DO No.	马来西亚商业惯例：马来西亚五金建材业收货必看供应商的 Delivery Order，全马上下（包括罗里司机和仓管）口头和书面一律简称 DO，编号写 DO No.。	后端写入 IRS 的 Reference 栏位，但网页前端展示给店员看必须写 DO No.。
合并采购单 / 来源单 / 取消合并	

合并动作：Combine POs




单据名：Combined PO




来源单：Source PO




取消：Cancel Combine

	商业通俗度：批发采购语境下 Combine 比 IT 词 Merge 更生活化，马来西亚普通员工一眼看懂，且与你现有的代码键名 combine.* 一致。	避免用 Consolidated PO（太书面，普通店员看不懂）。
推送（同步到 IRS）	Send to IRS / Post to IRS	去技术化：店员不懂什么是 "Push" 或 "Sync"，他们只知道把单据「发进 IRS 系统」。IRS 内部过账用 Post Date，动作按钮用 Send to IRS 最直白。	按钮用 Send PO to IRS，状态用 Posting to IRS（录入中）。
收货中心 / 收货记录	

收货中心：Goods Received




收货记录：Goods Received List

	IRS 原文对齐：参照 IRS 的 Goods Received 和 Purchase Order List 命名结构，形成对称。	详情页用 Goods Received Details。
流程状态（全链路）	

草稿：Draft




待审批：Pending Approval




审批人：Approver




已放行：Released




排队中：Queued




正在录入：Posting to IRS




已录入待核对：Entered · Unverified




已完成：Completed

	短促状态词：状态徽章控制在 1–2 个词。用 Entered · Unverified 代替技术化的 Saved (Unverified)，店员一看就知道「电脑录进去了，但人还没对账」。	Approved 指批准备案，Released 指允许自动程序开始往 IRS 录入。
收货差异（短缺/损坏/替代/超收/额外行）	

短缺：Short / Shortage




损坏：Damaged




替代：Substitute




超收：Over-delivered




额外行：Extra Item

	马来西亚五金实务：仓库点货常用 Short（少货）、Damaged（烂货/损坏）、Substitute（代用货）、Extra Item（单外多出来的货）。	避免用 Discrepancy、Substitution、Overage 这类高阶商业词汇。
第二部分：界面英文风格规则（补充与修正）
1. 修正你原有的 1 条规则

反驳「英文长度不超过中文的 1.6 倍」：这条规则在短词上完全不可行，强行执行会导致灾难性缩写。中文信息密度极高，2 个字的按钮和表头（如 登录、退出、取消、数量、实收）在英文里对应 Login (5字母)、Logout (6字母)、Cancel (6字母)、Qty (3字母)、Accepted (8字母)，长度普遍是中文字符数的 2.5 到 4 倍。

修正方案（改用 UI 槽位字符上限）：

表格列头（Header）：建议不超过 12 个字符（允许折行，优先用 Qty、UOM、Price 等 IRS 短词）。

按钮（Button）：主操作按钮建议不超过 18 个字符；行内小按钮不超过 12 个字符。

状态徽章（Badge）：建议不超过 16 个字符（最多 2 个单词，可用中圆点 · 分隔复合状态，如 Combined · Pending）。

2. 补充遗漏的本地化规则

大小写规范（Casing）：

Title Case（首字母大写）：用于所有按钮、页面大标题、表单字段标签、表格列头、状态徽章（如 Save Draft、Goods Received、Invoice Date）。介词/冠词（to、for、by、in、on）超过 3 个字母才大写（如 Send PO to IRS、Checked By）。

Sentence case（句首大写）：仅用于完整提示语、错误说明和加载提示（如 Loading purchase orders...）。

符号与数字格式（Malaysian SME Standard）：

编号缩写统一加点：严格对齐 IRS 的 Item No.，所有编号一律写 No.（DO No.、Invoice No.、PO No.），不要写成 Num 或 #（除非作为动态单号前缀，如 Edit #PO-001）。

货币符号：马来西亚标准写法为 RM 放数字前（RM 150.00），表头注明单位写 Price (RM)。

省略号：加载态统一用三个英文句点 ...（不加空格，如 Loading...），比全角 … 在英文字体下更整齐。

专有词锁定（Do-Not-Translate / Do-Not-Paraphrase）：

IRS、PO、DO、UOM、SST、RM 一律保持全大写缩写，不要展开成全称（店员日常直接念字母，展开成 Unit of Measurement 或 Sales and Service Tax 反而反应不过来）。

马来西亚五金店「前台/柜台开单员」统一译为 Counter，不要译成 Front Desk（那是酒店前台）或 Reception。

第三部分：完整界面词 JSON 词库（149 条）
JSON
{
  "shell.gate.preview_title": "Goods Received (Preview Only)",
  "shell.role.staff": "Staff",
  "shell.role.executor": "PC Executor",
  "shell.role.admin": "Admin",
  "shell.login.title": "Goods Received Login",
  "shell.login.email": "Email",
  "shell.login.password": "Password",
  "shell.login.submit": "Login",
  "shell.gate.checking": "Checking login...",
  "shell.gate.retry": "Retry",
  "shell.user.no_role": "No Role",
  "shell.user.logout": "Logout",
  "shell.role.approver": "Approver",
  "po.noun": "Purchase Order",
  "po.list.receipt_login": "Goods Received Login",
  "po.list.btn.new": "New Purchase Order",
  "po.list.btn.combine_count": "Combine ({count})",
  "common.loading": "Loading...",
  "po.list.btn.create_first": "Create First PO",
  "po.badge.merged_pending": "Combined · Pending",
  "po.badge.merged_exported": "Combined · Exported",
  "po.badge.merged_pushing": "Combined · Sending",
  "po.badge.merged": "Combined",
  "po.badge.exported": "Exported",
  "po.badge.pushing": "Sending...",
  "po.badge.combining": "Combining",
  "po.badge.combined": "Combined",
  "po.badge.pending_approval": "Pending Approval",
  "po.badge.not_exported": "Not Exported",
  "po.list.frozen_badge": "Frozen · Cannot Send",
  "po.list.btn.register_receipt": "Receive Goods",
  "po.list.btn.push": "Send PO to IRS",
  "common.back": "Back",
  "po.editor.title_edit": "Edit {po_id}",
  "po.editor.locked_link": "View Combined PO",
  "po.editor.confirmed_title_prod": "Goods Received is enabled in Preview only",
  "po.form.supplier": "Vendor",
  "po.form.lines": "Item Lines",
  "po.form.col.item_code": "Item No.",
  "po.form.col.description": "Description",
  "po.form.qty": "Qty",
  "po.form.col.price_rm": "Price (RM)",
  "po.form.uom": "UOM",
  "po.form.add_line": "Add Item",
  "po.form.notes": "Remark (Optional)",
  "po.form.copy": "Copy for Vendor",
  "common.delete": "Delete",
  "common.save": "Save",
  "po.form.picker.title": "Created By",
  "common.cancel": "Cancel",
  "combine.title": "Combine Purchase Orders",
  "combine.source_pos": "Source POs",
  "combine.no_label": "Combined PO No.:",
  "combine.badge.frozen": "Approved & Frozen",
  "combine.add_extra": "Add Line (Sub / Extra)",
  "combine.col.source_po": "Source PO",
  "common.remark": "Remark",
  "common.accepted": "Accepted",
  "common.ordered": "Ordered",
  "combine.checked_by": "Checked By (Counter)",
  "combine.btn.cancel": "Cancel Combine",
  "combine.btn.submit_approval": "Save & Submit",
  "combine.btn.approve": "Approve & Freeze",
  "combine.btn.done": "Done & Back",
  "combine.picker.creator": "Combined By",
  "item.flag.on": "Feature Active",
  "item.btn.new": "New Item Request",
  "item.form.title": "Item Master Details",
  "item.form.uom": "UOM",
  "item.form.sst": "SST Details",
  "item.form.created_by": "Created By",
  "item.btn.submit": "Submit Request",
  "item.status.approved": "Approved",
  "item.status.created": "Created",
  "item.status.needs_review": "Needs Review",
  "item.btn.approve": "Approve",
  "item.btn.reject": "Reject",
  "item.btn.export": "Export",
  "item.btn.mark_created": "Mark as Created",
  "gr.list.title": "Goods Received List",
  "common.refresh": "Refresh",
  "gr.list.warning_count": "Warnings {count}",
  "gr.list.exception_count": "Exceptions {count}",
  "gr.list.view_detail": "View Details →",
  "gr.form.loading_po": "Loading PO...",
  "gr.redo.title": "Manual Check · Cannot Redo",
  "gr.form.invoice_date": "Invoice Date (Optional)",
  "gr.form.checked_by": "Checked By (Auto)",
  "gr.form.note": "Remark (Variance Note)",
  "gr.form.col.uom": "UOM",
  "gr.form.col.diff_note": "Variance Note",
  "gr.form.exceptions_title": "Exceptions Requiring Approval",
  "gr.form.review_note": "Review Note (Approval Log)",
  "gr.form.draft_preparing": "· Preparing draft session...",
  "gr.form.btn.save_draft": "Save Draft",
  "gr.form.btn.submit": "Submit",
  "gr.form.btn.submit_only": "Submit for Approval",
  "gr.form.btn.submit_release": "Submit & Release",
  "gr.form.view_event": "View Event Details",
  "gr.detail.title": "Goods Received Details",
  "gr.detail.exc.over_delivery": "Accepted exceeds ordered qty",
  "gr.detail.exc.extra_line": "Extra item not in PO",
  "gr.detail.exc.no_source": "Missing source PO",
  "gr.detail.exc_fallback": "Exception",
  "gr.detail.loading": "Loading receipt event...",
  "gr.detail.review_badge": "Manual Check",
  "gr.detail.review_title": "Manual Check Required",
  "gr.detail.exceptions_title": "Exceptions ({count})",
  "gr.detail.field.po_numbers": "PO No.",
  "gr.detail.field.receive_date": "Receive Date",
  "gr.detail.field.invoice_no": "Invoice No.",
  "gr.detail.field.do_no": "DO No.",
  "gr.detail.field.invoice_date": "Invoice Date",
  "gr.detail.field.checked_by": "Recorded By",
  "gr.detail.field.approved_at": "Approved At",
  "gr.detail.field.released_at": "Released At",
  "gr.detail.field.exception_count": "Exception Count",
  "gr.detail.tasks_title": "Processing Log",
  "gr.detail.approval_title": "Approval",
  "gr.detail.allow_exceptions": "Allow Exceptions (Over-delivered / Extra)",
  "gr.detail.review_note": "Review Note",
  "gr.detail.release_title": "Send to IRS",
  "gr.detail.btn.release": "Release to IRS",
  "gr.detail.mapping.irs_po": "IRS PO No.",
  "gr.detail.mapping.method": "Match Method",
  "gr.detail.btn.saving": "Saving...",
  "gr.detail.btn.save_mapping": "Save PO No.",
  "gr.detail.btn.edit_draft": "Edit Draft",
  "gr.detail.col.source_qty": "Source (PO / Qty)",
  "gr.status.draft": "Draft",
  "gr.status.saved": "Draft Saved",
  "gr.status.submitted": "Submitted · Pending",
  "gr.status.pending_approval": "Pending Approval",
  "gr.status.approved": "Approved · Queued",
  "gr.status.released": "Released · Queued",
  "gr.status.in_progress": "Posting to IRS",
  "gr.status.saved_unverified": "Entered · Unverified",
  "gr.status.verified": "Completed",
  "gr.status.failed_unsaved": "Failed (Not Saved)",
  "gr.status.rejected": "Rejected",
  "gr.status.cancelled": "Cancelled",
  "gr.status.unknown_prefix": "Status: {raw}",
  "gr.status.unknown": "Unknown Status",
  "gr.task.queued": "Queued",
  "gr.task.running": "Posting to IRS",
  "gr.task.saving": "Saving",
  "gr.task.failed_manual": "Failed · Manual Action",
  "gr.task.failed_review": "Failed · Manual Check",
  "gr.task.unknown_word": "Unknown"
}
