# Stage28C — Windows GR Worker V3：RPC 回执验证（交接）

> 基于 commit `5ddeaa2`（Stage28B）修复：Claim / save_attempted / saved / verified 四个 RPC
> 返回 null/空响应时，Worker 仍可能错误继续、最终标记 verified 的问题。
> 未重做 Stage26/27、未创建新 PO/GRN、未执行真实 IRS Save/Post、未改 main/public。

## 一、缺陷与修复

### 缺陷
`worker-core.mjs` 只检查 `claim?.rejected` / `saveAttempted?.rejected` / `saved?.rejected` /
`verified?.rejected`。当 RPC 返回 `null` 或空对象（HTTP 200 但 body 为空、代理吞掉响应、
或 PostgREST 返回空 JSON）时，`?.rejected` 为 `undefined`（falsy），Worker 误判为「业务已接受」，
继续推进到下一阶段，最终可能标记 `verified`。

这违反「HTTP 200 不等于业务成功」的不变式：领取/意图/保存/核实四个回执都必须有明确的
业务接受信号与身份一致性，缺失即 fail-closed。

### 修复（全部在 `scripts/windows/gr-worker/worker-core.mjs`）
新增三个校验函数，四个 RPC 回执逐一过闸，任何不符即抛 `WorkerError`、绝不推进：

1. `verifyClaimReceipt(claim, item)` —— claim 回执：
   - 必须是对象（null/数组/非对象 → `GR_RPC_EMPTY`）。
   - `rejected===true` → 透传拒绝（`GR_TASK_LEASED` / `GR_TASK_STALE_REVIEW` 分支不变）。
   - 否则逐项核对：`id`=task_id（`GR_RPC_TASK_MISMATCH`）、`receipt_event_id`（`GR_RPC_EVENT_MISMATCH`）、
     `payload_sha256`（`GR_RPC_SHA_MISMATCH`）、`status==='claimed'`（`GR_RPC_STATE_MISMATCH`）。

2. `verifyResultReceipt(res, item, expectedStatus)` —— save_attempted / saved / verified 回执：
   - 必须是对象；`rejected===true` 透传（code/mismatches）。
   - `rejected !== false`（缺失/undefined）→ `GR_RPC_EMPTY`（缺明确业务接受）。
   - `task` 必须是非空对象，且 `id` / `receipt_event_id` / `payload_sha256` / `status` 逐项与
     当前任务一致；阶段状态必须是 `save_attempted` / `saved_unverified` / `verified` 对应值。

3. `verifyReadBackEvidence(readback)` —— 独立回查证据完整性：
   - 必须是对象；`bridge_ok === true`（严格 JSON boolean，`"yes"`/`"true"` 不算）；
   - 必须有真实 GRN 号或证据来源（`irs_grn_no` 或 `evidence_ref`/`source`），否则绝不据此回报 verified。

错误路由（不变式保持）：
- claim 的 `GR_RPC_EMPTY`（空回执）→ 非终态 `claim_rpc_error`（可安全重试，claim 在 DB 原子）；
  其余身份/SHA/阶段串位 → 终态 `claim_rejected`（fail-closed，不重试）。
- save_attempted / saved / verified 的任何回执异常 → 终态 `needs_review`（绝不重试、绝不标 verified）。
- readBack 证据异常 → 终态 `needs_review`。

## 二、修改文件清单（相对 5ddeaa2）

- `scripts/windows/gr-worker/worker-core.mjs`（改）—— 新增三个校验函数 + 四路集成 + `WORKER_VERSION='3'`。
- `scripts/windows/gr-worker/worker.mjs`（改）—— 输出带 `worker_version` 字段（部署后自查用）。
- `tests/gr-worker.test.mjs`（改，22 条新增）—— 回执 mock 对齐 DB 契约 + 针对性回归。
- `docs/handoffs/stage28c-rpc-receipt.md`（新增）—— 本文档。
- `scripts/tunnel/bridge.js` —— 本轮无改动（GR_Queue 白名单已在 Stage28 加入，随 ZIP 交付）。

## 三、测试结果

`npm test`（`node --test tests/*.test.mjs`）：**251 通过 / 0 失败**（229 既有 + 22 新增）。

新增 22 条覆盖：
- claim 返回 null → `claim_rpc_error` 非终态、不 save 不 result；空对象/任务 id 串位/事件 id 串位/
  SHA 不符/阶段状态非 claimed → `claim_rejected` 终态。
- save_attempted 返回 null / 缺 task / rejected 缺省 → `needs_review`，不 commit 不 saved 不 verified。
- saved 返回 null / SHA 不符 → `needs_review`，不 verified。
- verified 返回 null / 阶段状态非 verified → `needs_review`，账本绝不记 `verified`。
- readBack 返回 null / bridge_ok 非 true / 缺 GRN 与证据来源 → `needs_review`，绝不标 verified。
- 三个校验函数直接单元断言（合法通过 / 拒绝透传 / 各错误码）。

## 四、Windows 目标机安全部署步骤（备份 → 替换 → 重启 → 验证 → 回滚）

1. **只读检查（先跑，不起常驻、不开自启）**：解压 ZIP，`powershell -ExecutionPolicy Bypass -File verify-deploy.ps1`。
   确认 node / .env / 队列目录 / bridge 是否含 `GR_Queue` / Pending 数量。全程只读。
2. **备份当前 bridge**：`copy C:\irs\bridge.js C:\irs\bridge.js.bak-<日期>`。
3. **确认启动入口**：查 `C:\irs\bridge.log` 末尾 `STARTED v3.1` 与拉起方式（计划任务 / `start bridge.js` /
   SSH 会话内 `node bridge.js`）；替换前先停掉旧进程。
4. **替换 bridge.js**：用 ZIP 内 `scripts/tunnel/bridge.js` 覆盖 `C:\irs\bridge.js`
   （含 `GR_Queue\Pending` 写白名单；verify-deploy.ps1 会确认替换后 `GR_Queue` 已存在）。
5. **替换 Worker 文件**：把 ZIP 内 `scripts/windows/gr-worker/*` 与 `web/src/lib/core/receipt-core.js`、
   `web/src/lib/core/receipt-tasks.js` 保持相对结构放到本机（worker-core 依赖这两个纯核做离线 SHA 复算）。
6. **重启 bridge**：用原方式拉起，`bridge.log` 出现 `STARTED`。
7. **验证 GR Queue 通**：从 VPS 跑一次 dispatcher 或手动 `write` 一个 `GR_Queue\Pending\task-*.json`，
   Windows 侧 `list` 能读到即为通；`PO_Queue\Pending` 旧 Auto-PO 流程不受影响。
8. **本轮只跑单次**：`node worker.mjs --once`（输出含 `"worker_version": "3"` 即确认 V3 已部署）；
   **不启用 `--loop`、不配任务计划、不开机自启**。
9. **失败回滚**：停 bridge，`copy /Y C:\irs\bridge.js.bak-<日期> C:\irs\bridge.js`，重启旧 bridge；
   Worker 目录换回旧版文件即可。旧 PO 流程恢复。

## 五、当前能安全执行 / 仍不能执行

能（安全）：
- VPS 侧 dispatcher 投递 mock 任务到 Windows GR Queue（离线 SHA 校验 + 白名单写）。
- Windows Worker 对 mock 任务跑 `--once`：claim/六步保存/账本落盘/终态路由，
  且四个 RPC 回执逐项核对（null/空/身份串位/SHA/阶段状态不符一律 fail-closed）。
- 部署只读检查、bridge 与 Worker 替换、回滚（不影响既有 PO 桥）。

仍不能（待独立授权/接入）：
- 真实（非 mock）IRS Save/Post（`TJ_GR_ALLOW_REAL` 默认 false + PAD 未接入）。
- PAD `saveEntry/commitSave/readBack` 真实实现与真实 GRN 回查证据。
- `TJ_GR_ALLOW_REAL=true`、常驻 `--loop`、任务计划/开机自启。
- 生产 `main/public`、bridge read/list 收紧与鉴权加固。

## 六、已知残余（本轮未动，留后续独立授权）

- `reportNeedsReview` 仍是 best-effort（网络断时忽略失败）；其兜底是下次 claim 触发
  `GR_TASK_STALE_REVIEW` 转 needs_review。极端情况下「文件已移 NeedsReview 但 DB 未标 needs_review」
  的缺口，与回执验证正交，留待 needs_review 投递可靠性单独处理。
