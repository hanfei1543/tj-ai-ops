# TJ 网站英文版 · 定稿术语表（2026-12-04）

来源：Gemini 裁定（docs/reviews/i18n-terms-reply.md）+ Hermes 按 IRS 真机证据复核。
149 条界面词定稿：/home/hermes/.hermes/cache/scratch/tj-i18n/terms_final.json

## 一、锁定术语（全站必须一致）
| 中文 | 英文 | 依据 |
|---|---|---|
| 采购单 | Purchase Order（窄处 PO） | IRS 窗口标题 |
| 采购单号 | PO No. | 编号统一 No. |
| 收货（模块/列表入口） | Goods Received | IRS 入口按钮 |
| 收货单（单据） | Goods Received Note / GRN | IRS 窗口标题 |
| 登记收货（动作按钮） | Receive Goods | 动词短语；不抄 IRS 的 "Save Goods Receive ?" 拼写错 |
| 收货记录 / 收货详情 | Goods Received List / Goods Received Details | |
| 供应商 | Vendor | IRS Ribbon 标签页 |
| 供应商编号 | Account（独立出现时 Vendor Account） | IRS 字段 |
| 商品编号 | Item No. | IRS 网格列 |
| 描述 / 单位 / 备注 | Description / UOM / Remark | IRS 网格列 |
| 数量 | 表格列 Qty；表单字段 Quantity | IRS 两处原文 |
| 单价 | 表格列 Price (RM)；表单字段 Unit Price | IRS 原文；网页不用 U/Price |
| 订购 / 实收 | Ordered / Received | 实收按 IRS "Base Qty Received" 用 Received（改 Gemini 的 Accepted） |
| 发票号 / 发票日期 | Invoice No. / Invoice Date | IRS |
| 送货单号 | DO No. | 马来西亚商业惯例（IRS 无此字段，存在 Reference） |
| 合并 / 合并单 / 来源单 / 取消合并 | Combine / Combined PO / Source PO / Cancel Combine | IRS 无此概念，取通俗词 |
| 推送采购单（PO 送进 IRS） | Send PO to IRS；进行中 Sending... | |
| 收货放行（GR 送进 IRS） | Release / Release to IRS；时间 Released At | 与 PO 的 Send 区分 |
| 录入中 / 已录入待核对 / 完成 | Entering into IRS / Entered · Unverified / Completed | 改 Gemini 的 Posting（会计词） |
| 草稿 / 待审批 / 审批人 / 已批准 | Draft / Pending Approval / Approver / Approved | |
| 排队中 | Queued | |
| 需人工核对 | Manual Check | |
| 异常 / 警告 | Exception / Warning | |
| 差异备注 | Variance Note | |
| 复核说明 | Review Note | 与差异备注区分 |
| 确认例外 | Allow Exceptions | 全站统一（勾选框与报错同词） |
| 来源分配 | Source PO Allocation | |
| 本机（IRS 那台电脑） | IRS PC | 不译 this PC |
| 短缺 / 损坏 / 替代 / 超收 / 额外行 | Short / Damaged / Substitute / Over-received / Extra Item | |
| 前台核对人 | Checked By (Counter) | 前台=Counter |
| 退出 / 登录 | Log Off / Log In | IRS 用 Log Off |
| 电脑执行（角色） | Auto Entry PC | 改 Gemini 的 PC Executor |

## 二、风格规则
- Title Case：按钮、标题、字段标签、表头、状态徽章（短介词 to/for/by/in/on 小写）。
- Sentence case：完整提示语、错误说明、加载提示、弹窗提问（如 Who created this PO?）。
- 长度按槽位：表头 ≤12 字符、主按钮 ≤18、行内按钮 ≤12、徽章 ≤16（复合状态用 · 分隔）；提示语不限。废弃「≤中文 1.6 倍」规则。
- 编号一律 No.；货币 RM 放前（RM 150.00），表头 Price (RM)。
- 省略号用 ...；占位符 {count} {po_id} {raw} 等原样保留。
- IRS、PO、DO、GRN、UOM、SST、RM 保持大写缩写，不展开。
- IRS 自身用词不统一时不要替它「统一修正」；IRS 无证据的词按上表，不另造。

## 三、Hermes 对 Gemini 的改动（实改 13 条，其余 136 条原样采纳）
common.accepted Accepted→Received；gr.detail.exc.over_delivery→Received more than ordered；
gr.status.in_progress / gr.task.running Posting to IRS→Entering into IRS；
gr.detail.release_title Send to IRS→Release to IRS（与按钮一致）；shell.role.executor PC Executor→Auto Entry PC；
shell.user.logout Logout→Log Off；shell.login.submit Login→Log In；
po.form.picker.title Created By→Who created this PO?；combine.picker.creator Combined By→Who combined these POs?；
combine.add_extra Add Line (Sub / Extra)→Add Line (Substitute/Extra)；gr.detail.field.receive_date→Received Date；
gr.detail.allow_exceptions Over-delivered→Over-received。
（gr.detail.btn.release 原文已是 Release to IRS，未变，计入核对。）

## 四、全量 401 条
英文成品：docs/i18n/en.json（401 键，校验 6 项全 PASS）；中文源：docs/i18n/zh-source.json；翻译备注：docs/i18n/notes.md。
实施注意：po.form.price 同一 id 既用于输入框（Unit Price）又用于三个表头（应显示 Price (RM)），实装时拆成两个 key。
