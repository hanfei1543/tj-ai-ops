# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED`（w-6557772，166 动作），#73 已改回单击 + OwnText 前置核对（AttributeValue<>F_IRSPO→Stop flow）均已保存。**正确流程已确认**：关 PO 列表（arm PO）→ 点「>>」（sbAddAll）带入明细。当前在跑一个只读子代理枚举 flow #55~#115 结构（拿 OK/>>/txtPO 的精确 selector 和 >> 被谁挡住），回报后据此修 flow。
- **当前焦点**：[机器铁证·本会话] ① **正确流程**：先关 PO 列表（OK，arm → txtPO 字段=PO26000784 + 左侧 gridcPO 2 行），再点左下「>>」（sbAddAll）→ 2 行搬进明细 gridcInvoiceDTL。实测点 >> 后明细 2 行（VSL500-B Qty3 + A01 Qty1）。② flow 老 bug：click row0+OK 没 arm PO（回归后全文无 PO26000784），且 >> 被 txtPO 校验（错 selector Edit '...ad1 11'）挡住。③ 搜索过滤生效、SQL 已核 PO26000784 正常（未收/2 行/供应商 4000-C17）。④ 当前 IRS=PO 已进明细未保存。
- **下一步**：① 修 flow：arm（关列表 OK）→ 点 >> 的正确顺序 + 修/删 txtPO 校验（用对的 PO# 字段 selector 或直接去掉）② NO SAVE 回归验证 PO 进明细 ③ 续 Invoice/Qty ④ SQL pre_save→单次 Save→post_readback。
- **已排除/勿重试**：改搜索框 selector（稳定勿动）；纠结单击/双击点击类型（真因是 frmSearch 网格无 UIA selected、focused=选中，且带入走「关列表→点>>」，点格只 focus）；agent-desktop 往 IRS 搜索框输入（三路死路）；物理双击 irsPOS row 0（前台 lost focus）；结果行跳转（AMBIGUOUS_TARGET）；剪贴板 paste 注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）。
- **对外简报**：查明白了——选单流程是「先关掉 PO 列表，再点左下角 >>」，这两步做对，PO 的两行就进到收货明细了（已经实测成功、没保存）。软件里那行其实点一下就算选中了，没有单独的「选中」状态，之前卡在这上面绕了弯路。现在去把自动流程改成这个正确顺序。
- **[待核实]** flow 的「click row0+OK」为何没 arm PO（用户手动关列表能 arm，flow 点 OK 不能——待子代理读回 #55~#115 结构后定位是 selector 错还是顺序错）。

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
- [PROGRESS] 本会话档二：目标 flow 实为 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED（非 V4 Copy）；#73 Click type 改双击又改回单击（双击把 frmSearch 关掉但不带入 PO）；插入 OwnText 前置核对（GetElementDetails Own Text→AttributeValue + If AttributeValue<>F_IRSPO→Stop flow）并保存；搜索过滤实测生效、SQL pre_save 已核 PO26000784 正常；最终确认正确流程=「关 PO 列表(arm)→点>>(sbAddAll)带入明细」，已实测点 >> 后明细 2 行。flow 剩余 bug：click row0+OK 没 arm PO + >> 被 txtPO 校验(错 selector Edit '...ad1 11')挡住。
