# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-29 23:56 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：payroll 任务——先跑 /home/hermes/.hermes/cache/scratch/payroll/payroll_v6.py（当前配置指向 Nov2026.XLS + Oct2026.XLS 结转；scratch 24h 清理后文件没了让用户重新 scp）。
- **当前焦点**：用户发现旧源文件有错，重新 scp 了 Oct2026/Nov2026 新文件（格式从「每员工一 sheet Record Report」变成「单 sheet Originality Report，每员工一段、打卡时间空格/* 分隔、无 D0-D6 星期代号」）。已重写解析器 read_attendance_logs_flat + read_attendance_logs_per_sheet（按 sheet 名自动检测）+ NUL 字节清理。新格式跑通 Oct+Nov，旧文件异常全消失：Huat 13.5d→0.5d、Anuar 12.5d→0.5d、Fikri 12.5d→1.5d 缺席。
- **下一步**：①把 Oct/Nov 结果发用户（或告知路径 Payroll_Summary_Oct2026.xlsx / Payroll_Summary_Nov2026.xlsx）②确认 Ainul 迟到 938/916 min 是真实晚到（day13/14/20 中午才打卡）③补 Sep2026.xls 算 10 月结转（当前结转仍空）。
- [待核实] 新源文件单sheet格式解析器已重写并跑通 Oct/Nov，旧文件 Huat/Anuar 异常消失；结果未发用户、未确认 Ainul 迟到真实性。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。
- **对外简报**：算薪水的脚本修好了，能读你最新给的打卡格式。10月、11月都算出来了，之前那种「有人整个月只打下班卡」的怪数据（其实是旧文件错）已经没有了。还差最后一步：把结果发给你核对，再补9月文件算10月的结转。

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

- [PROGRESS] payroll 新源文件格式适配完成（用户 11-30 发现旧文件有错，重传 Oct/Nov）。新格式=单 sheet 'Originality Report'、每员工 4 行一段（ID/Name/Dept header + 01..31 日期行 + 打卡行）、打卡时间空格/* 分隔、无 D0-D6 星期代号（用 calendar 从 Date header 推星期）。payroll_v6.py 已加 read_attendance_logs_flat + read_attendance_logs_per_sheet 自动检测 + NUL 字节清理。跑通 Oct+Nov，旧文件异常（Huat 24 天漏打上班卡、Anuar 17 天无打卡）全消失。业务规则已确认并落地：AINUL 接替 sawalia 无全勤奖、10月无假期、漏打卡（单时间戳）算半天。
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
