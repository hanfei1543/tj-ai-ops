# GRN「选 PO」真机验证序列（2026-11-30 实测）

> 目标：给 PAD 的 GRN_ENTRY 提供一份已在真机走通过的「把 PO 带进收货单」人机步骤。
> 本文件只记录已验证的人机动作与坐标，不代表 PAD 已改好或已重跑。

## 一、验证通过的完整序列（agent-desktop 直连 IRS 实测）

1. IRS 主窗 → Vendor 标签 → `Goods Received` 按钮 → 打开**空白** GRN 表单。
   - 此时表单里**没有** PO Information 面板，只有 Item Information。
2. Account 字段（`txtCode`，屏幕坐标中心 **242,199**）输入供应商编码 `4000/A03` → Tab。
   - 生效标志：表单标题变 `Goods Received Note #4000/A03`，供应商名带出 `STARWILL INDUSTRIES SDN. BHD.`。
3. **物理坐标**点击 `View PO` 按钮（`cbViewPO`，中心 **107,946**）→ PO Information 面板出现。
   - ★ UIA 语义 click 调 cbViewPO **不生效**（返回 ok 但界面无变化），必须物理点击。
   - 面板出现后：`PO #`（`txtPO`）为空、`gridcPO` 无行 —— 这是干净的起点。
4. 按 F6 → 弹出 `Purchase Order List`（模态，按当前供应商自动列出其 PO，加载要 2–3 秒）。
   - 实测该供应商有 2 张：PO17000052、PO26000816（第三列 POH_REFERENCE 是 TJ 的 PO 号，如 `PO-000062`）。
5. 弹窗搜索框（`txtSearch`，中心 **930,272**）：Ctrl+A → Delete → 输入 `PO26000816` → 列表过滤成 **1 行**。
6. 点 `OK`（`btnOK`，中心 **568,822**）→ 弹窗关闭，`PO #` 自动填 `PO26000816`，
   `gridcPO` 出现明细行（Item No. `1010001000002`、Description `A01 (CLEAR) 600CC BOSNY ANTI SLIP COATING`）。
7. 点 `>>`（`sbAddAll`）→ 明细进入 Item Information（`gridcInvoiceDTL`），Qty=1。
8. 之后才是填 Invoice No / Invoice Date、F8 保存、读回 GRN 号。
   （本会话**刻意没有**执行第 8 步，避免和 PAD 重跑重复入账。）

## 二、结论：PAD 现有坐标全对，坏在时序与校验

现网 GRN_ENTRY（`scratch/v3_grn_entry_fix1.txt`，593 动作）里用的坐标逐一核对：

| 动作 | 坐标 | 实测对应控件 | 结论 |
|---|---|---|---|
| 点 Account 后 F6 | 242,199 | `txtCode`（Account） | 正确 |
| View PO | 107,946 | `cbViewPO` | 正确 |
| 点搜索框 | 930,272 | `txtSearch` | 正确 |
| 点 OK | 568,822 | `btnOK` | 正确 |
| 点第一行 | 210,397 | `txtPO`（PO # 字段）—— 不是列表行 | 位置不对，但这一步本可省 |
| 读回 PO # | appmask `Edit ... 15` | 指向 PO # 区域附近 | 需复核 |

失败的最可能真因（按可能性排序，均未单独证实）：
1. **F6 后只 WAIT 1 就去点搜索框输入**；弹窗数据还没加载完，过滤打在空网格上 → 网格空 → OK 返回空 → PO # 空 → `PO_FIELD_MISMATCH`。
2. 没有「选单成功」判定：代码无条件 `SET G_F6Verified TO True`，后续读回空才报错，掩盖真因。
3. 上一轮遗留的 `Purchase Order List` 弹窗/空 GRN 表单会占住 MDI，导致新建表单拿不到焦点。

## 三、修复要点（给改 body 的人）

- F6 之后 `WAIT 3`；输入 PO 号后 `WAIT 3` 再点行/OK。
- 输入后先点列表第一行区域（**594,316**）确认选中，再点 OK(568,822)。
- 读回改用：点 PO # 字段(**210,397**) → Ctrl+A/C → `Clipboard.GetText` → 正则 `^\s*<irs_po_no>\s*$`。
- 读回不匹配 → 重开一次 F6 序列重试；仍不匹配 → fail-closed，reason 用 `PO_SELECT_FAILED`（不要沿用 `PO_FIELD_MISMATCH`）。
- 进 ENTRY 前若已存在 `Purchase Order List` 弹窗，先 Cancel 关闭。

## 四、通用避坑（本轮踩到，已复现）

- **键盘输入前必须确认 IRS 是前台窗口**：bridge `focus-window --window-id w-16911140`。
  本轮多次键入打到了别的窗口（IRS 未聚焦时 `press` 仍返回 delivered）。
- **F4 能关表单**：之前"F4 关不掉残留 GRN"的真因是 IRS 不在前台。
- **UIA `set-value` 对 IRS 文本框无效**：返回 `succeeded` 但值不变（Account 字段实测），只能物理键盘输入。
- bridge `press` 没有 `/` 键名（slash/oem_2/divide 都不认）；需要 `/` 时走剪贴板：写 Outbox 文件 →
  `clip_set <路径>` → Ctrl+V。
- 表单里那些数字 automation_id（如 19665040）**每次打开都会变**；稳定的是分组 id：
  `txtCode` / `txtCompany` / `txtPO` / `gridcPO` / `sbAddAll` / `sbPOList` / `gridcInvoiceDTL` / `cbViewPO`。
