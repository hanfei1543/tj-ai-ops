# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 23:38 UTC（PO-000061 全链跑通：采购 PO26000815 + 收货 GN26007150 均已入 IRS 并 verified；GR 真因=发票号大小写敏感已修；GRN fix5 已落盘 V3、Main Running）

## 1 当前焦点与下一步
- **接续锚点**：已上生产——https://tj-ai-ops.pages.dev/tj-po-system/ （commit 3bac5b4，生产部署 821fe76f 成功）；生产环境已加 VITE_SUPABASE_SCHEMA=tj_preview 与预览同源。下一步＝用户用生产网址点一遍，确认列表显示 GN 号。
- **当前焦点**：用户端到端验收通过——新建单收货事件 GR-20261129-356bdcfd → 任务 0433830e verified → IRS 收货单 **GN26007152**（供应商 4000/A09，发票 inv888546）；加上 GN26007151/50，自动收货链已连续 3 单成功。按用户反馈清理网站术语：去掉「权限由服务器强制…任务发布不等于 IRS 成功」「未推送 IRS」「本机」「UUID」「版本 v」等，状态徽章改成人话（收货完成/正在录入/需要人工核对），审批人显示姓名（approved_by_name），事件号不再当标题（列表主标题改为 供应商·发票，第二行 采购单号·IRS 收货单号）。
- **下一步**：①用户用生产网址登录验收（收货列表第二行显示 GN 号、标题「供应商·发票」、徽章人话）②通过后再跑 1-2 单确认异常路径（超收/重复发票）③勿删生产 env VITE_SUPABASE_SCHEMA。
- [待核实] 迁移与部署只做了接口/产物级验证（函数返回 GN 号、前端 chunk 含新字段），未在真浏览器点击登录后页面。
- [待核实] 成功证据是 DB verified + ledger verified；IRS 端只做过 readback 与单号回填，未再手工翻单据页复核。
- [待核实] 发票号大小写修好后，下一次 GR 是否还会出现别的 evidence 比对差异（如 DO/日期格式）未验证。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。
- **对外简报**：收货自动化修好了。今天卡住的那张单（PO-000062）刚才全自动跑完：程序自己在 IRS 里选对采购单、录好收货单（GN26007151）、查回核对、网站也已确认，中间没有人手动干预。请你再新建一张采购单走一遍，确认整条链都能自动完成。

## 2 交接上下文
- REQUIRED（当前任务）: docs/handoffs/grn-f6-po-select-recipe.md —— GRN 选 PO 的真机验证序列、PAD 坐标核对表、修复要点与避坑（2026-11-30 实测）
- REQUIRED: docs/handoffs/po-form-cleanup-20261128.md
- （说明：本会话子代理清表单改动全记录——诊断机制＋73 行清表单段＋26 行供应商早校验段＋未验证卡点）
- REQUIRED: docs/handoffs/stage31-po-capability-fix-recovery.md
- 参考: docs/handoffs/stage30-v3-import-fix-and-batch-run.md（PAD V3 的 4 错误修法，若 PAD 侧仍卡）
- 参考: docs/handoffs/stage30-unified-po-grn-dispatcher.md（统一 Dispatcher 构建全史）
- 参考: docs/handoffs/stage30-pad-ipc-protocol.md（Worker↔PAD 双向 IPC 协议）
- 参考: docs/handoffs/stage30-manual-main-build.md（FREE_MANUAL PAD Main 构建，含批准边界/避坑）
- 已完成归档: docs/handoffs/stage29f-real-irs-unsaved.md、stage30-pad-auto-wiring.md
- 输入参数声明入口 + scope 探索结论（External name 需单独填；Scope combobox offscreen 死路）：scratch/STAGE30_input_params_report.md + scratch/pad_evidence/
- 部署记录：桥 v3.5 已部署（C:\irs\bridge.js sha256 49766096，新增 worker_ctl 受控维护通道 + write 白名单扩 C:\TJ_STAGE29\worker）。worker Stage30 v5 已部署 C:\TJ_STAGE29\worker\（18 文件 + .env + manifest，node v26 跑 --loop）。helper 两文件在 GR_Queue\IPC\_tj_ipc\helper。SQL pre_save/post_readback/post_readback_po LIVE。旧 bridge v3.4（sha256 b7da6416）已替换。worker 自启任务 TJ-Worker-Autostart（ONLOGON）已建，与 TJ-Tunnel-Autostart 隔离。
- 网站最新版（有登录+合并PO+统一收货）= 预览分支 feature/stage28-employee-auth，网址 https://491aaf2e.tj-ai-ops.pages.dev；登录凭据见项目记忆 preview-site-login.md（不入 Git）。生产 main 仍旧版无登录。
- 动作体 Outbox（剥包裹版）：STAGE30_MAIN.body.txt 6994B / STAGE30_GRN_ENTRY.body.txt 27086B / STAGE30_PO_ENTRY.body.txt 27857B / IRS_Add_Item.body.txt 1087B / IRS_Select_UOM.body.txt 1222B。
- V3 实例（STAGE30_UNIFIED_IMPORT_V3，w-79892576）7 子流程：Main/STAGE30_GRN_ENTRY/STAGE30_PO_ENTRY/STAGE30_PO_COMMIT/IRS_Add_Item/IRS_Select_UOM/STAGE30_GRN_COMMIT。body7（626 动作，readback 双 Click）已粘进 V3 的 STAGE30_PO_ENTRY 并保存落盘、Main 重 Run。V2 实例已关闭。缺口1 修复 body：scratch/v3_po_commit_fix2.txt（首行 CCommitVersion=PO_COMMITSAVE_STAGE30_V1，第138行 Alt+F4 硬件键 True）+ scratch/v3_grn_commit_fix2.txt（首行 G_Version=STAGE30_GRN_COMMIT_20261125，第161行 Alt+F4 True）。
- 401 根治改动：scripts/windows/gr-worker/worker.mjs（git 仓库为脱敏版 apikey:***，非可运行；Windows 部署版为真实版）。已加 tokenExpiresAt + parseJwtExp + ensureToken 过期检查 + rpcCall 401 自动重登重试一次。

## 3 未归档缓冲池

- [机器铁证] 2026-11-30 23:42 迁移 20261130_gr_summary_irs_grn_no.sql 经 Management API 应用成功；验证查询返回最近 3 条事件均带 irs_grn_no＝GN26007152 / GN26007151 / GN26007150，approved_by_name＝TohGL。
- [机器铁证] 2026-11-30 23:43 push feature/stage28-gr-dispatch 至 6ba37b8，CF Pages preview 部署 abfaba51 build→deploy success；产物 index-DSaS0FAG.js 含 收货完成/正在录入/需要人工核对，ReceiptListPage 含 irs_grn_no，ReceiptDetailPage 含 IRS 收货单号/approved_by_name/处理记录，主包 tj_preview 内联；未推送/服务器强制 等旧术语已消失。
- [待核实] 页面实际渲染（登录后点开收货列表看 GN 号）未做，待用户目视验收。
- [机器铁证] 2026-11-30 23:49 生产环境 env 加 VITE_SUPABASE_SCHEMA=tj_preview（PATCH 成功，preview 不受影响）；main 由 5dab554 快进到 3bac5b4（309 提交，无冲突）；生产部署 821fe76f build→deploy success，产物 index-DSaS0FAG.js 内联 tj_preview，三个收货页 chunk 与预览一致。
- [待核实] 生产默认读 public 会缺 tj_gr_* 表（public 只有 6 张 tj_ 表、7 张采购单；业务数据全在 tj_preview：32 事件/16 任务/33 采购单），故生产必须保留该 env 变量，勿删。
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:48d9f23b8c64cf4101a1 -->
## CLI 自动交接状态

- 时间：2026-11-29T23:38:31+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/48d9f23b8c64cf4101a1.json`
- 原会话：`20261129_223934_a9827c`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
