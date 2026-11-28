# 交接单：一次过连续处理护栏改造清单（待用户拍板）

## 接续锚点
5 张（PO-000034~38）已全部完整闭环（PO→IRS 单号、GR→GRN 单号均 SQL verified，回传网站）。
用户要求「一次过」：启动 bat → PAD 点一次 Run → 连续处理所有 pending PO + GR，中间自动关打印窗口、页面复位，不中途卡死等人。

## 已定位的三个缺口（按根因，非表象）

### 缺口 1：PO 存盘后不关「打印预览」窗口
- 现象：每张采购单 Save 后，IRS 弹一张打印预览（PURCHASE ORDER 报表预览 / GOODS RECEIVED NOTE 预览），当前流程只关了采购单表单（PO_COMMIT 的 Close 2），没关打印预览，挡下一张。
- 证据：36 的打印预览（w-68554848）挡住 38 第一次录入；38 的 PO 预览（w-11340312）也是子代理手动 alt+f4 关的。
- 位置：PAD 子流程 STAGE30_PO_COMMIT（动作体模板 private/stage30/session-prep/po-save-prep/templates/po_commitsave_body_v1.txt）——Save→Yes 确认后缺「关打印预览」动作。

### 缺口 2：每张处理完不强制复位到固定起始页
- 现象：GRN 收货 Save 后，GRN 表单残留，挡下一张 PO。
- 证据：38 第二次失败 error=PO_ENTER_EVIDENCE_MISSING_FAILCLOSED（draft_lines/evidence_header/evidence_full_grid 缺失），根因就是残留 GOODS RECEIVED NOTE 表单——关掉后第一个 entry 即成功。
- 位置：STAGE30_GRN_COMMIT 有 Escape 复位（line 176-180）但不够稳；PO 侧缺强制复位。

### 缺口 3：worker 一张失败就 halt 锁死整轮（无自愈）
- 现象：任一 PO/GR 处理到 needs_review（结果不明/明确失败），worker 写 .tj-worker.lock.halt.json 锁死，整轮停止，后续 pending 全不跑，需人工清 halt + 归档账本 reset 行 + 重启。
- 证据：38 第一次失败（NOT_SUBMITTED）后 worker halt，pid 8220 已死，38.xlsx 弹回 NeedsReview；子代理要「归档 halt + 账本 reset + restart」三步才救回。
- 位置：worker-runtime.mjs（runPoUnlocked 里 needs_review → stopped）→ worker.mjs（stopped → 写 halt 文件退出）。这是 fail-closed 设计（防重复过账），与「一次过」直接冲突。

## 改法（草案，待细化）

1. PO_COMMIT 加「检测并关打印预览窗口」动作（Save+Yes 后，UIA 检测预览窗 → 点 Close 或 alt+f4）。
2. 每个子流程（PO_ENTRY/PO_COMMIT/GRN_ENTRY/GRN_COMMIT）结尾加「强制复位」：关所有 MDI 子窗，回到 Vendor 固定起始页（复用子代理验证过的 focus + ctrl+f4 / alt+f4，不点 Save）。
3. 缺口 3 需用户拍板原则（见下）。

## 待用户拍板：缺口 3 的策略

现在 fail-closed「一张失败全停」是防重复入账的安全设计。要「一次过」需区分：
- 「明确可安全跳过」的失败（残留窗口挡路、xlsx 损坏、供应商查无、缺映射）→ 跳过这张进 NeedsReview，继续下一张；
- 「结果不明」的失败（Save 后断线/超时、确认弹窗没看到）→ 仍 halt（因为可能已过账，跳过会重复）。

拍板点：是否同意「明确失败自动跳过、结果不明仍停」这一原则？若同意，我据此改 worker 的 halt 判定，把「明确失败」从「halt」里拆出来。

## 验证方案（改完后真机连跑）
- 单张：PO 录入 → 关打印预览 → GR 收货 → 复位，无残留窗口。
- 连跑：一次塞 5-10 张 pending PO+GR，观察是否每张之间界面干净、无中途 halt；人为混入一张坏文件，看是否跳过继续而非锁死。

## 检索锚点
- worker halt 机制：scripts/windows/gr-worker/worker-runtime.mjs + worker.mjs + worker-core.mjs
- PO 存盘动作体：private/stage30/session-prep/po-save-prep/templates/po_commitsave_body_v1.txt
- GRN 存盘动作体：scratch/grn_commit_body.txt
- Main 循环：scratch/v3_main_new.txt（纯请求-响应循环，无关窗/复位）
- 子代理 rescue 脚本（可固化成 skill）：scratch/remote_ps.py + 若干 *.ps1（halt 归档 + 账本 reset 含 hash 链自校验 + 关预览窗）
