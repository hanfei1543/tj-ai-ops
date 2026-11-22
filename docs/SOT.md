# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED`（w-6557772，**165 动作**）已修好：删掉多余「Click POH_DOCNO row 0」选行动作，保留 OwnText 前置核对（GetElementDetails Own Text→AttributeValue + If AttributeValue<>F_IRSPO→Stop flow）→ Click OK(btnOK 关列表 arm PO) → 校验 txtPO(pane[Id="txtPO"]>edit，selector 正确) → Click >>(sbAddAll)。正跑 NO SAVE 回归验证（子代理 deleg_b24eb11d，结果查 tmp/pad-rerun2-raw.json）。**接续第一动作：先看该回归结果（po_armed? lines_brought_in?）再定下一步。**
- **当前焦点**：[机器铁证·本会话] ① **正确流程**：先关 PO 列表（btnOK，arm → txtPO 字段 pane[Id="txtPO"]=PO26000784 + 左侧 gridcPO 2 行），再点左下「>>」（sbAddAll）→ 2 行搬进明细 gridcInvoiceDTL。实测点 >> 后明细 2 行（VSL500-B Qty3 + A01 Qty1）。② flow 老 bug=多了「click row0」选行（用户实际不点行，搜索过滤后直接关列表即 arm），**已删除该动作**。③ frmSearch 网格无 UIA selected 状态，选中行=focused 行（蓝底+三角+Record N of 26 计数）。④ 搜索过滤生效、SQL 已核 PO26000784 正常（状态空/2 行/剩 3+1/历史 GRN 0/供应商 4000-C17）。⑤ flow 起点不含 F6，跑前须先 F6 开 PO 列表。⑥ 当前 IRS 已手动带入过 PO（未保存）。
- **下一步**：① 看回归结果（deleg_b24eb11d）：po_armed/lines_brought_in 是否 True ② 通过→续 Invoice(TEST-INV-784)/Qty(3/1)/Grid 完整核对 ③ SQL pre_save→单次 Save→post_readback 拿真实 GRN ④ 仍不带入→查 btnOK 是否真 arm（vs 用户关窗方式）或加 Wait。
- **已排除/勿重试**：改搜索框 selector（稳定勿动）；纠结单击/双击点击类型（真因是 frmSearch 无 UIA selected、focused=选中，且带入走「关列表→点>>」，点格只 focus）；agent-desktop 往 IRS 搜索框输入（三路死路）；物理双击 irsPOS row0（前台 lost focus）；结果行跳转（AMBIGUOUS_TARGET）；剪贴板 paste 注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）；「改双击」方向（已证误、已回退）。
- **对外简报**：正确流程摸清了——关掉 PO 列表再点左下角 >>，PO 那两行就进来了（实测成功、没保存）。flow 里多余的「点那一行」动作已删掉，正跑最后一次不保存回归验证能不能自动走通。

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
- [PROGRESS] 档二续：读回 flow #55~#115 结构——OK=button[Id=btnOK]、>>=button[Id=sbAddAll]、txtPO=pane[Id=txtPO]>edit（selector 其实正确，非错 selector）；>> 被 F_POFieldExact 门拦住；根因是多余「Click POH_DOCNO row 0」选行动作（用户不点行）。已删除该动作 166→165 并保存读回确认。正跑 NO SAVE 回归（deleg_b24eb11d）验证「搜索→关列表→点>>」自动走通。
