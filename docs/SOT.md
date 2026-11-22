# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-22（本会话：F6 选单根因修正 + agent-desktop 驱动 PAD 改动作通道打通）

## 1 当前焦点与下一步
- **接续锚点**：flow `STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED`（w-6557772，166 动作）已完成两处修改并保存：① #73「Click POH_DOCNO row 0」Click type 改 DoubleClick；② #72 体内、#73 之前插入 GetElementDetails(Own Text→变量 AttributeValue) + If AttributeValue<>F_IRSPO→Stop flow 负向核对（row0≠PO 即停）。下一步：NO SAVE 回归（跑前先按 F6 开 PO 列表）。
- **当前焦点**：[机器铁证·本会话] ① #73 DoubleClick 已保存；② OwnText 前置核对已插入并保存（变量名用 PAD 默认 AttributeValue，自定义名打不进但功能等价）；③ 搜索框 selector 稳定勿动；④ flow 起点不含 F6，跑前先按 F6；⑤ #74 Click OK 仍在（双击后是否自动选单、OK 是否多余，待回归实测）。
- **下一步**：① NO SAVE 回归（先按 F6 开 PO 列表→跑 flow→观察：搜索过滤是否让 row0==PO26000784、双击是否自动选单、#74 OK 是否多余）② 按结果定 #74 去留 ③ 续 Invoice/Grid/Qty ④ SQL pre_save→单次 Save→post_readback 拿 GRN。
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
