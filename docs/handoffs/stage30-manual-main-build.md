# 任务交接单：Stage30 — FREE_MANUAL PAD Main 构建（员工点一次 Run 自动批量入账）

## 接续锚点
新会话第一动作：读本交接单 + `docs/handoffs/stage30-pad-ipc-protocol.md`，然后继续构建 PAD Main flow。
当前具体步骤见「下一步」第 1 条（循环骨架）。绝不重收已完成的 GN26007060。

## 目标与完成标准
- FREE_MANUAL 模式：员工 Backup 完成后在 PAD Console 点一次 Run，自动处理合格 Queue 任务（录入 IRS → Save → SQL 独立核对 → Website ACK），全程无需 Hermes AI 点击、无需员工逐张操作。
- 唯一验收标准：员工点 Run → 自动处理合法 PO/GRN Queue → IRS Save → SQL 验证 → Website 显示真实单据号。

## 已定结论与理由（本轮已确认，勿重查）
- **STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED = 纯录入不保存**（子代理 deleg_d82c65f1，151 次只读调用，34 分钟）：
  165 动作，无任何 Save/F8/Yes/Post，护栏变量 F_SaveAllowed/F_YesAllowed/F_PostAllowed 均 False，末尾 Stop flow。
  PO 号硬编码于动作 30 `Set variable F_IRSPO='PO26000784'`；Invoice 硬编码于动作 126 `Send keys 'TEST-INV-784'`。
  Input(0)/Output(0)/Flow(32) 变量，无输入变量。可参数化：动作 30 改读 %PO%、动作 126 改读 %Invoice%，其余原样。
- **第一张 GRN GN26007060 之所以完成** = STAGE29F 录入 + **人工经 bridge 补**「deInvoiceDate 坐标点击+物理数字键、press f8、Confirm Yes」。flow 本身不含这些。
- **flow 覆盖边界**：只做「搜索 PO → 点 >>(sbAddAll) 带入明细 → 写 Invoice → 回读校验」。缺 F6 开列表（交人工）、Qty 填写、日期、Save。
- **Run URL 触发是 Premium 功能**（官方 Prerequisites），当前免费版个人 Hotmail 账号不支持 → 走 MANUAL（人工点 Run）。PREMIUM_AUTO 只留接口不阻塞。
- pad-adapter.mjs 四接口已实现（Worker 侧 IPC 客户端 + readBack 走 bridge SQL 通道），6 测试通过。

## 批准边界（用户 2026-11-22 明确授权，硬约束）
1. 保留 STAGE29F_REAL_IRS_UNSAVED_MAIN_FIXED 为已验证 NO SAVE 基础，不破坏其安全护栏。
2. 新建生产候选 Main，整合 F6/搜索 PO/>>/Invoice/Qty V4/Grid Readback。
3. 写死的 PO26000784、TEST-INV-784 改成真实任务参数，新 Main 禁止固定历史订单。
4. 加入日期录入、Save 前完整校验、F8/Yes 单次 Save、Save 后 SQL 独立核对 + GRN 号获取。
5. 加入 Queue 读取、结果写回、批量循环，人工只启动一次 Main。
6. 对接 pad-adapter 四接口 + Worker V3 状态机，固定代码执行，不依赖 AI 日常操作。
7. Save 用 durable Save Intent + 事件级防重复 + 崩溃恢复；结果不明立即 NEEDS_REVIEW，禁自动重复 Save。
8. **用户 2026-11-22 全权授权**：需要真实订单时 Hermes 可自行创建（进 PO、进 GRN 均可），当作真实订单直接跑，不再反复做测试订单 / NO SAVE 试跑验证；最终验收标准 = 拿到 Good Receive 单号（GRN）。保留底线：绝不重收 GN26007060（PO26000784）、防重复入账（保存结果不明先查真实单据，不重复提交）、SQL 独立核对（保存后查回才称成功）。
9. SQL 核验通过才允许 Website verified ACK。
10. 保留 PREMIUM_AUTO 开关，不让 Premium/Run URL/许可问题阻塞 MANUAL 开发。

## 当前事实与证据
- Worker 侧代码（本地已 commit）：pad-adapter.mjs 四接口 + worker.mjs config 接线 + config.example.env + tests/pad-adapter.test.mjs（6 通过，全量 57 通过）。
- IPC 协议：docs/handoffs/stage30-pad-ipc-protocol.md（req/resp 文件队列 + 心跳 + 超时/恢复 + 死锁避免）。
- bridge pad_run 通道已部署（C:\irs\bridge.js sha 39e1070ee5a3，白名单拒绝测试通过）——PREMIUM_AUTO 预留，MANUAL 不调用。
- STAGE29F flow 结构详见 deleg_d82c65f1 结果（动作 30 硬编码 PO、126 硬编码 Invoice、104 >> 与 119-126 txtInvoiceNo 自评 [UNVERIFIED]）。
- 已验证录入流程（第一张 GRN）：F6 开 PO 列表 → 搜索 PO → 关列表(btnOK) → 点>>(sbAddAll) 带入 2 行 → 写 Invoice(TEST-INV-784)；deInvoiceDate=坐标点击(1440,262)+物理 2 次 2+tab；Save=press f8→Confirm Yes。
- 第一张真实 GRN 铁证：GN26007060，SQL post_readback row_count=2、Qty3/1、Price12.60/19.76、供应商4000/C17、Reference TEST-INV-784、PostDate/InvoiceDate 2026-11-22。

## 阻塞与避坑（已踩，勿重蹈）
- agent-desktop type/set-value 往 IRS 文本框三路死路；deInvoiceDate(DevExpress DateEdit) 例外只能坐标点击+物理数字键。
- 剪贴板注入 PAD 死路；语义 click/select 画布动作 DevExpress 不支持；重跑 flow 会再点 sbAddAll 变 4 行（勿重跑）。
- PO26000784 在 PO 列表 row 24（分页每页 12 行），须先搜索过滤让 row0 变目标 PO。
- STAGE29F Designer 窗口当前「165 Selected actions」全选态，后续操作前先清除选择，防误改。
- 待验证：Qty 3/1 是 >> 带入时自动带出还是需单独填（flow 无 Qty 填写动作）；构建 saveEntry 时用真实单据验证 104 >> 与 119-126 txtInvoiceNo。
- PAD Console Settings/Flow properties 侧栏 5px 空壳不渲染（布局 bug），读 Flow ID 走不通（已放弃，改用 workflowName 思路但免费版 Run URL 也失败）。
- execute_code 的 terminal() 对 >50KB stdout 会 head/tail 截断（b64 损坏）；读 bridge 大文件必须 curl -o 落文件再 python 读。
- deploy-bridge.ps1 写回执缺失（bridge_deploy_receipt.json 未生成），部署真伪以 C:\irs\bridge.js hash + 白名单测试为准。
- 连续单页面复位（待核实）：每张单处理前须确保 IRS 在对应起始界面（PO→Vendor/Purchase Order，GRN→Goods Receive）；具体复位逻辑按最新 flow 实测确认，不写死单一固定页。IRS POS 登录凭据见项目记忆 irs-environment.md（不入 Git）。

## 下一步（可直接执行，按序）
1. **构建 PAD Main flow 循环骨架**：新建 `TJ_STAGE30_MANUAL_MAIN`，实现「写心跳 → 列 req\ → 找 req-*.json → 读 JSON(action/request_id/task_id/payload/draft) → 按 action 分发 → 写 resp(先 .part 再改名) → 删 req → 循环 + idle 超时退出」。文件操作用 PAD 的 Folder/File 动作，JSON 用 Parse JSON/自定义。
2. **参数化录入子流程（saveEntry）**：把 STAGE29F 的搜索+>>+Invoice 逻辑做成 subflow，PO 号/Invoice 号从输入变量读；补 F6 开列表；返回 draft 逐行镜像 scope.lines。
3. **Save 子流程（commitSave）**：deInvoiceDate 坐标点击+物理数字键（日期从 payload 读）→ press f8 → Confirm Yes → 返回 {saved:true/false}。
4. **SQL 核对 + GRN 获取**：Worker 侧 readBack 已实现（bridge sql post_readback），联调时验证 GRN 号回传。
5. **部署 + 联调**：把 Worker V3 + 新 Main flow 部署到 IRS 机，NO SAVE 端到端验证动态输入+回读。
6. **真实验收**：自建订单（进 PO→GRN）直接跑 → 一次真实过账 → SQL 核对 → Website ACK，拿到 GRN 单号即完成（用户全权授权，见批准边界第 8 条）。
