# 改价核对清单（price_review）— 网站 + 数据库（机器人回传段由 worker 侧另接）

状态：代码与迁移在 worktree 分支 `feature/barcode-print-qty` 本地提交；迁移 **未对线上应用**，未 push、未部署。
第一阶段「只算不改」：机器人在 IRS 做完收货单后算出每行货要不要改价，把结果回传网站；店主在收货详情页核对。**网站不做任何计算，也不触发 IRS 写入。**

## 数据路径

机器人（GRN 已 `verified`）→ RPC `tj_gr_api('task_post_report', …)` → 表 `tj_preview.tj_gr_task_reports`
→ `receipt_get`（`tj_gr_event_json`）每个任务多一个 `price_review` → 前端 `PriceReviewSection`（收货详情页「改价核对」区块，有数据才显示）。

为什么不走 `task_result`：任务 `verified` 后再发任何事件会被拒（`GR_CALLBACK_OUT_OF_ORDER`），而改价清单是 GRN 核对完之后才算出来的。仿 `po_mapping_ack` 先例，新增 executor 专用动作。

## 动作：`task_post_report`

- 角色：`executor`（admin 也能过，与其他动作一致）。session 的 `can.task_post_report` 对 executor 为 true、对 staff/approver 为 false。
  旧库没有这个 can 键 → worker 先探 `session.can.task_post_report === true` 再调用，没有就跳过（不报错、不重试）。
- 只允许对 **已 verified** 的任务提交。
- 幂等：同一任务同一 `kind` 可重复提交，后一次覆盖前一次；`revision` 每次 +1，`created_at` 保留首次时间，`updated_at` 为最近一次。**内容完全相同也会 +1**，所以只在「没拿到成功回执/结果不明」时重试，别无脑循环。

请求（`POST /rest/v1/rpc/tj_gr_api`，header `Content-Profile: tj_preview`，executor 的 JWT）：

```json
{ "p_action": "task_post_report",
  "p_data": {
    "task_id": "<tj_gr_tasks.id uuid>",
    "kind": "price_review",
    "report": {
      "schema": "tj.gr.price_review.v1",
      "task_id": "<同 task_id，可省略；写了就必须一致>",
      "grn_no": "GN26007200",
      "generated_at": "2026-12-15T10:20:00Z",
      "mode": "review_only",
      "list": { "summary": {…}, "changes": […], "attention": […] }   // = buildOwnerList(results) 原样
    } } }
```

`report` 的内部字段服务端**不校验**（宽松）：只要求是对象、`schema` = `tj.gr.price_review.v1`、`jsonb` 序列化后 ≤ 524288 字节（512KB）、`task_id`（若是字符串）与外层一致。样例见 `tests/fixtures/price-review-sample.json`（由真实 `evaluateItem` + `buildOwnerList` 生成）。

返回：

```json
{ "task_id": "…", "kind": "price_review", "revision": 1, "replaced": false,
  "size_bytes": 217, "report_sha256": "<sha256(report::text)>",
  "created_at": "2026-12-15T06:14:43Z", "updated_at": "2026-12-15T06:14:43Z" }
```

`replaced` = `revision > 1`。

## 错误码

PostgREST 返回 400，`message` 是 JSON 文本：`{"code":"GR_…","message":"…","detail":{…}}`（业务码在 message 里，外层 code 只是 P0001）。

| code | 何时 | worker 怎么办 |
|---|---|---|
| `GR_AUTH_REQUIRED` | JWT 无效/没有 sub | 重新登录 |
| `GR_NOT_MEMBER` / `GR_FORBIDDEN` | 账号不是 executor | 不重试，告警 |
| `GR_VALIDATION` | `p_data`/`task_id`/`kind`/`report` 形状不对、`report.schema` 不对、`report.task_id` 不一致、超 512KB（`detail.field` 指出哪一项） | 不重试，修数据 |
| `GR_NOT_FOUND` | 任务不存在 | 不重试 |
| `GR_STATE` | 任务还不是 `verified` | 等 `task_result(verified)` 被接受后再发 |

## 读取：`receipt_get`

每个有报告的任务多一个键（没有报告的任务/收货单输出与改前逐字节相同）：

```json
"tasks": [ { …原有任务字段…,
  "price_review": { "revision": 3, "created_at": "…", "updated_at": "…", "size_bytes": 217, "report": { …原样… } } } ]
```

`tj_gr_event_json` 是共用的：`receipt_save/submit/approve/release/task_claim/task_result` 返回的 event 也会带上（只有 verified 且有报告的任务才有）。

## 存储与权限

`tj_preview.tj_gr_task_reports`：主键 `(task_id, kind)`，`report jsonb`（CHECK 必须是对象、≤512KB）、`report_sha256`、`revision`、`posted_by`、`created_at/updated_at`；`task_id` 外键 `on delete cascade`。
RLS 开启、**无任何策略**，并显式撤销 `public/anon/authenticated/service_role` 的全部表权限（tj_preview 的默认 ACL 会自动给 anon/authenticated，所以必须显式撤）。读写只经 security definer RPC。
展示函数 `tj_gr_task_reports_json` 只搬运 jsonb、不解析内部字段——一条脏数据不会让详情页打不开（试跑里塞过垃圾内容验证）。

## 迁移与上线顺序

1. `20261215_gr_print_barcode_qty.sql`（前一步，已提交）
2. `20261215b_gr_price_review.sql`（本迁移，幂等；开头有顺序守卫，没应用 1 会报 `PRICE_REVIEW_MIGRATION_ORDER`）
3. 部署新前端（旧前端忽略 `price_review`，无害；先部署前端也无害，只是还没有数据）
4. worker 侧接 `task_post_report`（另行授权；本分支没改 worker/桥/PAD/派单器）

本迁移重定义的函数：`tj_gr_event_json`（以 barcode 迁移后的定义为底，只改 `tasks` 聚合）、`tj_gr_api`（以 2026-12-15 读回的**线上**定义为底，只加 can 键与分发分支，保留线上已有的 `po_ack` 探针）。
**不改**：`tj_gr_task_canonical / tj_gr_task_scope / tj_gr_verify_evidence / tj_gr_event_hash / tj_gr_task_payload / tj_gr_po_root / tj_gr_task_result` 及合并单、冻结守卫（有单测守住）。
应用前如线上 `tj_gr_api` / `tj_gr_event_json` 又被改过，先重新读回再比对。

## 验证记录（2026-12-15）

线上库「两个迁移依次应用 + 真实调用 + 末尾 raise 回滚」的整批试跑，结果全部符合预期，试跑后读回线上无残留（函数定义 md5 / 表数 / 审计行数 / 任务与收货行内容 md5 / `print_barcode_qty` 列 / `tj_gr_task_reports` 均与试跑前一致）：
executor 首次提交 revision=1；重复提交覆盖且 revision=2、3（`created_at` 保留、`updated_at` 推进、内容被覆盖、仍只有 1 行）；staff 被拒（GR_FORBIDDEN）；无登录被拒；未 verified 任务被拒（GR_STATE）；任务不存在、超 512KB、report 为数组/字符串/null/缺失、schema 错/缺、kind 错/缺、task_id 非 uuid/非字符串、`report.task_id` 不一致、`p_data` 非对象均被拒（GR_VALIDATION）且无脏写；`receipt_get` 带出 `price_review`（含 revision 与时间）；没有报告的收货单照常；塞入脏报告后 `receipt_get` 仍正常；表约束拦住非对象/坏 kind；anon/authenticated/service_role 对新表零权限、直读被拒（insufficient_privilege）；新函数不对 anon/authenticated 开放；全部 19 个旧任务 `payload_sha256` 重算、`scope` 重算与存值 0 差异，`tj_gr_task_payload` 重算结果与迁移前逐个相同；37 张收货单的 `receipt_get`（不含 lines——lines 只多一个 print_barcode_qty）在无报告时与迁移前逐字节一致；审计每次成功提交一条、被拒不写；迁移文件重复应用不报错。
注意：试跑是 Management API（postgres 身份）+ `set_config` 模拟 JWT，不是真 PostgREST/JWT；应用到线上后，应再用 executor 真账号走一遍 REST。

## 前端

- 新增 `web/src/components/PriceReviewSection.tsx`（渲染）+ `web/src/lib/core/price-review.js/.d.ts`（纯函数，全部容错、不抛错）；`ReceiptDetailPage.tsx` 在「处理记录」后插入。
- 顶部一句话摘要「3 个货要涨价，1 个要你看一下，5 个不用改」+「目前只是试算，还没有改 IRS。」（只有 `mode` 缺省/`review_only` 才这样说）。
- 三组：要改价的（每货一张卡：货号货名、旧进价→新进价、九个栏旧→新，变化的高亮）；需要你看的（货号货名 + 原因）；不用改的（默认折叠）。
- 九个栏名保持 IRS 叫法（Unit Cost / Min. Price / Colour / List Price / SP 1 / SP 2 / SP 3 / INV Price 1 / INV Price 2），不进 i18n。
- 原因文案：中文界面显示机器人 JSON 里的 `reason`（带具体数字）；英文界面按 `status` 映射（`gr.price.reason.<code>`）；未知状态码回退显示原文。
- 货名：机器人清单里没有货名，按货号从本收货单的收货行里取。
- 「不用改的」：机器人只给个数（`noChange + notApplicable`），不列货号。前端用「收货行里既不在要改也不在要看」推出名单，**仅当个数对得上**才列名，否则只显示个数。若要精确，建议机器人以后在清单里多给一个 `rest:[{itemNo,status}]`，前端再改一行即可。
- 不改：`web/src/lib/tjPoExcel.ts`、worker/桥/PAD/派单器。
