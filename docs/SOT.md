# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED`（w-6557772，166 动作）。已改回 #73 单击（Left click）+ OwnText 前置核对（AttributeValue<>F_IRSPO→Stop flow），均保存。回归两轮复现：搜索过滤**生效**（输入 PO26000784 后 row0 变 PO26000784），但点「POH_DOCNO row 0」格子只 focus（state=focused/readonly）**从不 selected**，OK 关弹窗后 PO 带不进（txtPO 空、grid 0 行）。下一步：查明 frmSearch 列表「怎么选中一行」（行指示器/键盘/别的目标）。
- **当前焦点**：[机器铁证·本会话] ① **正确流程已确认**：先关掉 PO 列表（OK，arm PO → txtPO 字段=PO26000784 + 左侧 gridcPO 出现 2 行），**再点左下角「>>」按钮（sbAddAll）** → 2 行搬进右下明细 gridcInvoiceDTL。实测点 >> 后明细 2 行（VSL500-B Qty3 + A01 Qty1）、Subtotal 对。② flow 的老 bug：它的「click row0 + OK」没 arm PO（回归后全文无 PO26000784），且「>>」被 txtPO 校验（错 selector Edit '...ad1 11'）挡住不执行。③ 搜索过滤生效、PO26000784 数据正常（SQL 已核）。④ #73 已改回单击 + OwnText 核对已保存。⑤ 当前 IRS 状态=PO 已进明细（未保存）。
- **下一步**：① 修 flow：arm（关列表 OK）→ 点 >> 的正确顺序 + 修/删 txtPO 校验（用对的 PO# 字段 selector 或直接去掉）② NO SAVE 回归验证 PO 进明细 ③ 续 Invoice/Qty ④ SQL pre_save→单次 Save→post_readback。
- **已排除/勿重试**：改搜索框 selector（稳定勿动）；单击/双击「POH_DOCNO row 0」单元格（都只 focus 不 select，勿再纠结点击类型）；agent-desktop 往 IRS 搜索框输入（三路死路）；物理双击 irsPOS row 0（前台 lost focus）；结果行跳转（AMBIGUOUS_TARGET）；剪贴板 paste 注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）。
- **对外简报**：搜索过滤是好的，PO 列表里输入号后第 0 行就是目标单。但「点那格」这一步点错了对象——点的是编号那一格、只让格子亮起来，没让整行选中，所以点确定后单子进不来。下一步是查清楚这个列表到底怎么选中一整行。
- **[待核实]** 输入 PO26000784 后列表是否过滤（row 0 是否=PO26000784，G_F6Exact=True 暗示过滤生效）；双击 row 0（PAD UIA DoubleClick）是否选中行带入 PO（区别于 agent-desktop 物理双击失败）。

## 2 交接上下文
- REQUIRED: docs/handoffs/stage29f-real-irs-unsaved.md
- 参考: docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同）
- 参考: 真实源码交接包 STAGE29FG_HERMES_ACTUAL_SOURCE_HANDOFF_20261118.zip（SHA 1e0926de…，解包 scratch/s29f-handoff/actual_extracted/）
- 部署记录：bridge v3.2（收窄）已部署 DEPLOY_OK（args 白名单禁 launch/clipboard-*、SQL pre_save/post_readback 通道、read/list/write 白名单）。bridge-security-narrowing-deploy.md 已过期，以本 SOT 为准。
- 交付产物（本轮）：重建 Flow `STAGE29G_MANUAL_AUTHORIZED_TEST_ENTRY.txt` + 入口动作 `ENTRY_ACTION_CODE.txt`（本地 scratch/tj-manual-test/ + Windows Downloads\TJ-Hermes-Exchange\Outbox\）；输入 XLSX `APPROVED_GR_NATIVE_INPUT.xlsx` + Save Intent `save-intents.jsonl`（state=prepared）；PAD 副本 `STAGE29F_QTY_GRID_VERIFIED_V4 - Copy` 已在 Designer/Console。
- 自启脚本：C:\irs\autostart-tunnel.ps1 + start-hidden.vbs + install-autostart.ps1（本地副本 scratch/tj-autostart/）；任务 TJ-Tunnel-Autostart（ONLOGON）。
- 注：旧 Flow 副本 STAGE29G_MANUAL_TEST_MAIN.txt 有 base64 展开 bug（4.6MB），已按 V4 原件重建，勿再用旧副本。

## 3 未归档缓冲池

- [PROGRESS] F6 选单根因修正：搜索框 selector 稳定(Id=txtSearch)勿改；searchFound=False 是 flow 不含 F6；真正根因是选行单击应改双击；已打通 agent-desktop 驱动 PAD 改动作通道（focus-window/--headed double-click/搜索 set-value/画布 option name 可读/scroll listbox），已打开动作属性面板确认 Click type 下拉框位置。
