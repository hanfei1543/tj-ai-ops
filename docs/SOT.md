# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 23:56 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：payroll 任务——先跑 /home/hermes/.hermes/cache/scratch/payroll/payroll_v6.py 出 Oct2026 结果（若 scratch 被 24h 清理、文件没了，让用户重新 scp Payroll 文件夹）。
- **当前焦点**：payroll_v6.py 已跑通并生成 Oct2026 结果（Payroll_Summary_Oct2026.xlsx，24 员工 + Monthly Summary）。本会话修复一处关键 bug：POLICY_FILE 原指向根目录旧版 Policy（无 New Name 列→列错位→只读到 4 人、全员 SKIPPED），已改为嵌套 Payroll/ 目录的更新版（含 New Name 列，34 行）。
- **下一步**：①向用户报告 Oct2026 结果并核实 3 个边界（sawalia→AINUL 排班映射、AINUL 是否 no-award、10 月 Holiday 无假期是否对）②补 Sep2026.xls 算 10 月结转（当前缺）③修复「单 OUT 打卡日被当 IN→迟到 9.5h」的解析 bug（9 天：Ainul 3 天、Huat 6 天）。
- [待核实] payroll_v6.py 已跑通，Oct2026 结果已生成；发现「单 OUT 打卡日被当 IN→迟到 9.5h」解析 bug（9 天），待修。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。
- **对外简报**：算薪水的脚本改好了，能读你新给的格式（十月文件其实是 XML 表格，不是旧 Excel 格式）。还差最后一步：跑一遍出十月的薪水数。另外还缺九月的文件来算上个月结转，等补齐就能给完整结果。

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

- [PROGRESS] payroll 格式适配（本会话新业务，五金店员工薪水）：新 Oct2026.XLS 实为 XML 表格（非二进制 .xls）。文件 scp 到 /home/hermes/.hermes/cache/scratch/payroll/（注意 scratch 24h 清理，没了就让用户重传）；第二次 scp 因目标目录已存在落到嵌套 payroll/Payroll/（里面才是带 New Name 列的更新版 Policy）。已写 payroll_v6.py（纯 Python 去 win32com）。关键结论：星期代号 D0=Sun..D6=Sat；旧名→新名靠 Policy 的 New Name 列（24 新名全对上，sawalia 已离职→AINUL 接替）；打卡时间前缀 * 忽略；无班表代号（没来=absent 除非 holiday/rest）。缺 Sep2026.xls（10 月结转）。待确认：sawalia→AINUL 排班映射、AINUL 是否 no-award、10 月 Holiday 文件无假期是否对。
- [PROGRESS] Admin 机（DESKTOP-KMNM5UJ）＝payroll 源文件所在的新 Windows，读写需新建反向 SSH+桥；本会话只 scp 传 Payroll 文件夹，SSH 公钥已入 VPS authorized_keys（已记入项目 memory admin-machine-access.md）。
- [机器铁证] git 未提交: ?? scratch/_deployed_worker_new_sha.txt
- [机器铁证] git 未提交: ?? scratch/ad.py
- [机器铁证] git 未提交: ?? scratch/append_ledger.ps1
- [机器铁证] git 未提交: ?? scratch/appmask_V3.bin
- [机器铁证] git 未提交: ?? scratch/block_cleanup.txt
- [机器铁证] git 未提交: ?? scratch/br.py
- [机器铁证] git 未提交: ?? scratch/bridge.js
- [机器铁证] git 未提交: ?? scratch/bridge_live.js
- [机器铁证] git 未提交: ?? scratch/build_reset.py
- [机器铁证] git 未提交: ?? scratch/cand_target.txt
- [机器铁证] git 未提交: ?? scratch/cdp2.py
- [机器铁证] git 未提交: ?? scratch/cdp_cleanup_tabs.py
- [机器铁证] git 未提交: ?? scratch/cdp_grab_png.py
- [机器铁证] git 未提交: ?? scratch/cdp_lib.py
- [机器铁证] git 未提交: ?? scratch/cdp_list.py
- [机器铁证] 另有 262 个改动文件折叠
- [待核实] **下一步**：①跑 payroll_v6.py 验证解析并生成 Oct2026 结果 ②补 Sep2026.xls 算 10 月结转（当前缺该文件）③跟用户确认 3 个边界：sawalia→AINUL 的排班映射、AINUL 是否 no-award、10 月 Holiday 文件里无假期是否对。 <!-- work-event:focus-20261130_053012_e63691-0 -->
- [待核实] **对外简报**：算薪水的脚本改好了，能读你新给的格式（十月文件其实是 XML 表格，不是旧 Excel 格式）。还差最后一步：跑一遍出十月的薪水数。另外还缺九月的文件来算上个月结转，等补齐就能给完整结果。 <!-- work-event:focus-20261130_053012_e63691-1 -->
## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:bcb7524867196a349af0 -->
## CLI 自动交接状态

- 时间：2026-11-30T07:02:36+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/bcb7524867196a349af0.json`
- 原会话：`20261130_053012_e63691`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
