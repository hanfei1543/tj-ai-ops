# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：在 PAD Designer 画布精确滚动定位「Click POH_DOCNO row 0」动作 option（双击画布动作卡片即打开动作属性面板），把 Click type 从 LeftClick 改 DoubleClick，点 Save，再跑 flow 验证选单带入 PO。
- **当前焦点**：[机器铁证·本会话] 重大修正——① 搜索框 selector **稳定**（匹配文本 `pane[Id="txtSearch"] > edit`，非 value 依赖，之前判断错、勿改）；② searchFound=False 根因是 **flow 起点不含 F6**（注释假设「PO 列表已开」），跑前按 F6 即 searchFound=True；③ 真正根因：选行用「单击」应改「双击」（历史源码 private/stage29f-mapping/20261117T073835Z/IRS_PO_REFERENCE- half way.txt 用 DoubleClick + GetElementDetails 读回 OwnText）。单击只聚焦单元格、双击才选中行 → 点 OK 后 beDocNo 空（没带入）、txtPO（PO Information 面板）不出现=poFieldFound=False。已打通 agent-desktop 驱动 PAD：focus-window --window-id、--headed double-click（物理，打开 Selector Builder 和动作属性面板）、PAD Designer 搜索框 set-value（搜 flow 动作）、画布动作 option name 可读、scroll listbox(ProgramItemsListBoxActions)。动作属性面板已确认：Click type 下拉框 aid=EnumArgumentTemplateLabelValueComboBox，Save=ActionDialogButtonSaveButton。
- **下一步**：① 精确滚动定位「Click POH_DOCNO row 0」→双击→Click type 改 DoubleClick→Save ② 跑 flow（先按 F6 开 PO 列表）验证双击选单带入 PO ③ 续 >>/Invoice/Grid/Qty ④ SQL pre_save→单次 Save→post_readback 拿 GRN。
- **已排除/勿重试**：改搜索框 selector（已稳定勿动）；agent-desktop 往 IRS 搜索框输入（type POLICY_DENIED / set-value 不响应 / press 只支持键，三路死路）；物理双击 irsPOS row 0（前台 lost focus 失败，须走 PAD UIA DoubleClick）；结果行跳转（AMBIGUOUS_TARGET，name 全 'Main' 不唯一）；剪贴板 paste 注入 PAD（死路）；语义 click/select 画布动作（DevExpress 不支持）。
- **对外简报**：查清真正的坑了——搜索框其实没坏，坏在选采购单那一步是「单击」得改成「双击」，而且流程自己不会先按 F6 打开列表、得先按一下。已经在 PAD 设计器里摸到了改法（双击动作卡片、改点击类型下拉框），就差定位到那一行改掉、再跑一遍验证。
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
