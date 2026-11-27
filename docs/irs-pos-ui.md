# IRS POS 界面地图（逐步补全）

> 供未来「入货自动化」skill 使用；只记录界面事实，业务口径另行确认。

## 应用身份
- 公司：THIONG JOO HARDWARE & MACHINERY S/B（五金／机械）
- 版本：POS Standard v26.05-1（状态栏）
- 技术栈：.NET WinForms + DevExpress（Ribbon／NavBar 控件）
- 进程：irsPOS.exe；主窗口 automation_id = frmMain
- 数据库：本机 SQL（状态栏 "SERVER IP: 127.0.0.1"）
- 会计桥接：Link_to_SQL.exe「Transfer IRS Pos Data To SQL Account v26.07」（到期 2026-12-31）
- e-Invoice：Ribbon 有 e-Invoice tab（内置集成；是否用它还是 MyInvois 查价，待业务确认）

## 主窗口 frmMain 结构（2026-11-06 skeleton snapshot）
- NavBarControl1（左侧导航）：My Favourite Menu / My Screen Colour / My Language
- 内容区：frmGoodsReceive「Goods Received Note」收货单窗口 → SplitContainerControl1 + PanelControl2
- RibbonControl_Main（The Ribbon）：
  - Quick Access Toolbar
  - Ribbon Tabs（tablist）：Home（选中）／General Setup／Item／Customer／Vendor／Branch／Staff／Message／Utility／e-Invoice
  - Lower Ribbon（Home 下有 15 个子控件，待展开）
- RibbonStatusBar：SERVER IP 127.0.0.1、POS Standard 26.05-1、SQL File Size、IES Sync Done 等
- TitleBar：frmMain

## 自动化可读性
- agent-desktop 可完整读 UIA tree，控件带 automation_id（frmGoodsReceive、SplitContainerControl1、PanelControl2、RibbonControl_Main、RibbonStatusBar 等），字段可读可驱动。
- 待办：完整 snapshot 收货表单字段（供应商／货品／数量／网格列），映射缺价→MyInvois 查询→录入的字段对应。

## 收货单 frmGoodsReceive 字段映射（2026-11-06 full snapshot，ref 131 项）

### 表单字段（PanelControl1 内）
- txtCode：供应商/货品代码输入（可写）；btnCodeList(F11) 打开代码列表
- txtCompany：公司名（只读，随 code 自动带出）
- txtInvoiceNo：发票号（可写）
- gbReceiveInformation 收货信息组：ceSelfBill(Self-Billed 勾选)、meRemark(备注 memo)
- gridcInvoiceDTL：明细表（table，18 列；F7 sbBarcode 条码录入、sbMoveNext/Prev 翻记录）
- txtBarcode：条码录入（F7）
- beDiscount：折扣(0.00)；txtPurchaseTax：进项税(只读 0.00)；txtSubTotal：小计(只读)；txtRounding：舍入(只读)
- cbViewPO：View PO 按钮；sbMoreInformation：More Info；ceTotalRounding：Activate Total Rounding 勾选
- PanelControl2（右侧）：Navigator 组 = Print Barcode / Import-Text / Import-Excel / Validate e-Invoice + View Grid Option

### 明细表 gridcInvoiceDTL 的 18 列（左→右）
No · Item No. · Description · Qty · UOM · Price · Discount · G/R Price · G/R Price(EX) · Amount · Base Cost · New Base Cost · Remark · PO · Min. Price · Amt(Tax) · Taxable Amt · eInv Tax Class
- 关键列：Price（单价）、Qty、UOM、Item No.、Description、Discount、eInv Tax Class（e-Invoice 税类）
- 「缺价」＝Price／成本列空，须从 MyInvois e-Invoice 查单价回填。

### Home 顶栏快捷键（Lower Ribbon）
- Ctrl+I Item · Ctrl+U Customer Master · Ctrl+F2 · F1 Clear · F8 Save · F12 Delete(禁用) · F4 Exit · Re-Order(BASIC) · Ctrl+F10 Subtotal · Print/Preview · Ctrl+L · F9 · Ctrl+Z · F3 Report · Ctrl+O Log Off

### 关键推论
- 入货录入流程：选供应商(txtCode→txtCompany 自动带出) → 填发票号(txtInvoiceNo) → 明细表加货品(gridcInvoiceDTL，条码 txtBarcode 或逐行) → 折扣/税/舍入 → 保存(F8)。
- 「缺价」：DO 只有货品+数量无价，需查 MyInvois e-Invoice 单价后填入明细表成本列（列名待确认）。

## Item Master frmItemMaster 字段映射（2026-11-06 实测）

### SOP 九字段 ↔ 界面字段（General tab）
| SOP 字段 | 界面标签 | automation_id | 输入框 aid |
|---|---|---|---|
| Item Code | Item No. | txtCode | 55970740 |
| Unit Cost | Unit Cost | txtUnitCost | 27921008 |
| Min. Price | Min. Price | txtMinPrice | 8783720 |
| Color Code | Colour | beColour | 1313010 |
| List Price | LIST PRICE | txtPrice1 | 789874 |
| SP1 | SP 1 | txtPrice2 | 855398 |
| SP2 | SP 2 | txtPrice3 | 13043354 |
| SP3 | SP 3 | txtPrice4 | 2493428 |
| INV Price 1 | INV PRICE 1 | txtPrice5 | 16189612 |
| INV Price 2 | INV PRICE 2 | txtPrice6 | 32246844 |

### 售价字段视觉顺序（上→下）
LIST PRICE(txtPrice1) → SP1(txtPrice2) → SP2(txtPrice3) → SP3(txtPrice4) → INV PRICE1(txtPrice5) → INV PRICE2(txtPrice6) → Min.Price(txtMinPrice)
注意：UIA tree 里这些字段按倒序出现（txtMinPrice→txtPrice6→…→txtPrice1），程序按 automation_id 定位、不依赖顺序。

### 其他关键字段
- 货品编号 Item No. = txtCode（F7 btnCodeList 打开列表）；描述 txtDescription1/2；尺寸 txtSize
- Item Type cboItemType（STOCK ITEM）；Discontinue ceDiscontinue；保修 seWarrantyDays
- 导航 btnMoveFirst/Previous/Next/Last
- XtraTabControl1 有 15 个 tab（General/UOM/Sales Volume/Vendor/…/e-Invoice）

## 变更记录
- 2026-11-06 skeleton snapshot 确认顶层结构；full snapshot 确认收货单字段映射。
- 2026-11-06 实测 Item Master 字段映射（九字段 + Item No. 的 automation_id）。

## 2026-11-21 真机 UI 只读探针（agent-desktop 1.2.0，经 9000 桥）

### GR 窗口当前状态（未保存测试画面，只读确认，未改动）
- 窗口标题：Goods Received Note #4000/C17（frmGoodsReceive）
- txtCode = 4000/C17（供应商代码，aid=3542810）；txtCompany = CHIN LAI HARDWARE SDN.BHD（只读，自动带出，aid=2559568）
- txtInvoiceNo = TEST-NO-SAVE-784（aid=6819154）
- deInvoiceDate = Invoice Date 日期编辑器（aid=deInvoiceDate）
- txtSubTotal = 44.96（= 1×19.76 + 2×12.60）
- 按钮：F6(sbPOList) / F7(sbBarcode) / F11(btnCodeList) / Edit(sbEdit) / Delete(sbDelete) / View PO(cbViewPO) / Add To Favourite(sbAddToFavourite)
- Save 按钮在 Ribbon（e160）；Delete 按钮 disabled

### gridcInvoiceDTL 实际列序（2026-11-21 实测，与旧文档列序略有出入，以本行为准）
1 No · 2 Item No. · 3 Description · 4 UOM · 5 Qty · 6 Price · 7 Discount · 8 G/R Price · 9 Amount · 10 Base Cost · 11 New Base Cost · 12 Remark · 13 PO · 14 Min. Price · 15 eInv Tax Classification(offscreen) · 16 G/R Price(EX) · 17 Amt (Tax) · 18 Taxable Amt(offscreen)

### 网格单元格可复用 UIA 路径（关键：单元格 role=row，name=<列名> row <N>）
- 每行是 [unknown name='Row N'] 容器，内含 [row name='<列> row <N>'] 单元格
- 单元格值在 value 字段；绝大多数 cells states=readonly（DevExpress 网格显示态）
- 可复用定位：gridcInvoiceDTL → Data Panel → Row N → 按 name='<列> row <N>' 找单元格
- 实读（row 0 = 第一数据行）：
  - Item No. row 0 = 1010001000004；UOM row 0 = UNIT；Qty row 0 = 2（states=focused,readonly）；Price row 0 = 12.60000；PO row 0 = PO26000784；Amount row 0 = 25.20
  - Item No. row 1 = 1010001000002；UOM row 1 = UNIT；Qty row 1 = 1（readonly）；Price row 1 = 19.76000；PO row 1 = PO26000784；Amount row 1 = 19.76
- 与 V4 成功结果严格一致：1010001000004=UNIT/Qty2/12.60；1010001000002=UNIT/Qty1/19.76 ✓

### 数量单元格 / 弹窗 / Vendor / 日期
- Qty 单元格显示态 states=readonly；进入编辑需 Click 单元格触发 in-place editor（V4 已验证 Qty 3→2 改通未保存）。Qty row 0 当前 focused（V4 最后编辑的单元格）。
- Vendor 自动选择：供应商由 txtCode 输入触发 txtCompany 自动带出（只读）；无独立 Vendor 下拉弹窗，走 txtCode + F11(btnCodeList) 代码列表。
- 数量编辑：**不是网格 in-place 编辑**。V4 已验证路径 = 点击 Qty 单元格 → 弹出**独立 Quantity 数字键盘弹窗 `frmNumpad`** → 输入框 `txtNumber1` 录入数字。这是 V4 PASS 的成功路径，必须保留。row1+ 的「点 row1 Qty 单元格 → 同一 frmNumpad」尚未实机验证（只读识别已放行，编辑仍 BLOCKED），不得把只读成功冒充编辑成功。具体 selector 在 Downloads 的 STAGE29F_QTY_GRID_VERIFIED_V4 / STAGE29F_QTY_NUMPAD_PREFILL_GUARD_V3 包内，保留不覆盖。
- GR Date 控件：**表单上没有独立 GR Date/Post Date/Receipt Date 字段**。仅见 Invoice Date(deInvoiceDate)、Due Date、Business Date 按钮。收货日期非手动录入，由系统保存时自动写入（对应 SQL 的 GRH_PostDate/GRH_UpdDate），把 Invoice Date 当 GR Date 是错的。

### GR Date 规则（2026-11-21 只读 SQL，25 笔历史 GRN 确认）
- **GRH_PostDate = 收货过账日期 = 真正 GR Date**，保存时系统按 Business Date 自动写入，无表单手动字段。
- GRH_UpdDate = 最后更新时间戳（通常比 PostDate 晚，≠收货日期）。
- GRH_InvoiceDate = 供应商发票日期（常=PostDate 但语义不同）；GRH_PaymentDueDate 恒 null。
- 供应商发票/DO 号在 GRH_Reference（如 INV022306 / PDO-013795 / 2611-09569）。
- 保存后 readback 应核 GRH_PostDate，不能拿 GRH_UpdDate 或 GRH_InvoiceDate 当收货日期。

## 2026-11-24 实测：新建 Purchase Order 全流程（建出 PO26000795）

- 入口：Vendor tab → Purchase Order；标题栏显示 `Purchase Order #<Account>`，`frmPurchaseOrder`。
- **供应商 Account 格式 = `4000/Axx`**（如 `4000/A25` = AX MARKETING SDN BHD）。只写 `4000` 或只写 `A25` 都弹警告框 "Vendor Not Found."；填对后 txtName 自动带出公司名。F11(btnCodeList) 可打开 Vendor List（frmSearch，列 VEN_COMPANY / VEN_ACCTCODE / VEN_TELEPHONE）。
- Doc No 字段 = beDocNo（aid 8587978），新建时为空；**在空表单里填已存在的单号 + tab 可把该单载入回读**（保存后表单会复位为空，这是回读的唯一 UI 路径）。
- 加货品：条码框 txtBarcode(aid 13174582) 输 Item No + Enter。若该货品已存在于别的 PO，弹 "Purchase Order" 警告：`Item Code : <code> / Existed In PO No. : <PO> / Dated : <date>` + Yes/No（仅提示重复，不影响历史单；Yes = 继续加行）。
- 网格 Qty / U/Price **不能 in-place 编辑**：双击单元格弹 `frmNumpad`（标题分别 `Quantity` / `Unit Price`），输入框 txtNumber1。`type` 打进该弹窗会 "lost focus" 失败，**用数字按钮 sb0-sb9 / sbDot / sbClear / sbEnter 点击最稳**。
- Save = **F8**（Quick Access 第二个图标为软盘）→ Confirm "Save Purchase Order ?" → Yes → 保存成功后自动弹打印预览窗口（标题 PURCHASE ORDER，页内打印 `PO #: PO26000795`）。**保存后主表单清空为新单，不要误判为未保存而重复 Save。**
- 实测单据：PO26000795 / 4000/A25 / 1050006000757 5861AC CZ CYLINRICAL LOCK 'FD' / UNIT / Qty 10 / U/Price 16.40 / Amount 164.00 / Base Qty Received 0。

## 变更记录（追加）
- 2026-11-21 agent-desktop 1.2.0 只读探针：完整展开 gridcInvoiceDTL 18 列 + 2 行，V4 Qty/Price/UOM/ItemNo/PO 全部核对一致；确认无独立 GR Date 控件；Vendor 走 txtCode 自动带出。
