# TJ-AI-Ops 状态面板

> 最后归档: 2026-11-30 16:30 UTC（GREEN：收货页文案人话化 + IRS 单号上列表已部署生产 tj-ai-ops.pages.dev，commit 3bac5b4/部署 821fe76f；自动收货连续 3 单 verified）

## 1 当前焦点与下一步
- **接续锚点**：payroll 任务——等用户回复 Ainul 迟到真实性 + 补 Sep2026.xls 算 10 月结转。
- **当前焦点**：员工账号 5 人（Toh/Kat/KehLee/Sarah/Su，密码 6 位数字，staff+approver）已建好并逐个登录验证；生产网站登录已改用户名（main e60ba72 push、部署 e3fab89f success、bundle 已验证含「用户名」）。
- **下一步**：①（接续）等用户回 Ainul 迟到口径 + 补 Sep2026.xls ②等用户确认 5 人放行权限是否收紧（现全 staff+approver，都能确认放行）。 ③（迁机前排队，从大脑 SOT 移入）用户登录生产收货页看列表 + 测异常路径（超收、重复发票是否被拦），交接单 /home/hermes/.hermes/handoffs/autonomy-v1.md
- [待核实] Ainul 迟到 938/916min 系下午才打卡（Oct 13/14/20、Nov 3/17、11/25），是否请假/下午班未定。
- **已排除/勿重试**：勿重跑 PO-000061（已入库已 ACK）；勿对 PO-000061 重发 GRN（GN26007150 已真实存在，重跑=重复过账）；勿重投 PO-000060；勿手动 start worker 后再让 watchdog 也 start；勿直接把 needs_review 任务当失败重投（先查 IRS 真实单据）。；勿删生产 env `VITE_SUPABASE_SCHEMA=tj_preview`（删了收货页去 public 找表→空白）；勿把 tj_preview 当可清空的临时库（全部业务数据在此）；勿碰 V2 Designer。；勿把生产/预览 VITE_SUPABASE_ANON_KEY 改回 legacy eyJ 密钥（Supabase 2026-12-01 已禁用旧密钥=全站登录失败，须用 sb_publishable_ key）。
- **对外简报**：生产网站登录修好了（Supabase 禁用旧密钥导致全员登录失败，已换新密钥并重新部署）。员工现在输名字+密码就能登录。还差 payroll 两件事：Ainul 迟到口径 + 补 9 月文件。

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
- [PROGRESS] 2026-12-02 Admin 机 DESKTOP-KMNM5UJ 公钥已登记到 Advin VPS authorized_keys（待用户实测 ssh 登录）。
- [PROGRESS] 2026-12-02 生产登录 legacy-key 修复——Supabase 12-01 18:20 禁用旧密钥致全站登录失败；VITE_SUPABASE_ANON_KEY 换 publishable key（生产+预览），生产重部署 0c7f9928（commit e60ba721），bundle 已验含 sb_publishable_ 且无 eyJ；Su/530995 新密钥实测登录 200。

## CLI 自动交接状态

- 时间：2026-11-24T13:07:35+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/8e15062a2fe1c0e2a6d4.json`
- 原会话：`20261124_102001_40b74f`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->

<!-- cli-handover-current:start -->
<!-- cli-handover:5686556cd1cefadeb42e -->
## CLI 自动交接状态

- 时间：2026-11-30T08:18:20+00:00
- 检查点：`/home/hermes/.hermes/control/cli-handovers/5686556cd1cefadeb42e.json`
- 原会话：`20261130_070236_aa9361`；安全回合结束，历史已持久化。
- 下一步：新会话先读本文件及检查点，再按原始用户授权接续；不重放已完成外部操作。
- 这是机器交接索引，不替代上面的业务状态/待办，不把助手回复自动认定为已验证。
<!-- cli-handover-current:end -->
