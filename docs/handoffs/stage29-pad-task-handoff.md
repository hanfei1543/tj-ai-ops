# 任务交接单：Stage29 PAD 集成交接（待 ChatGPT 实现三接口）

## 目标及完成标准
- 目标：让 ChatGPT 依据 `docs/handoffs/STAGE29_PAD_HANDOFF.md` 实现 Windows PAD 原生 Goods Receive 流程的三接口。
- 完成标准：`pad-adapter.mjs` 的 `saveEntry`/`commitSave`/`readBack` 实现并连通，`isReady()` 返回真实就绪；mock 任务端到端 claim→verified 走通（PAD 真实录入草稿 + 保存一次 + 独立读回），readBack 证据通过 DB `tj_gr_verify_evidence` 逐项比对。

## 已定结论与理由
- Worker 侧契约已锁死（`worker-core.mjs` 七步状态机 + 三个校验函数 + `reconcileDraft`），只改 `pad-adapter.mjs`，不改状态机/校验函数。
- 数量/单价一律按十进制字符串处理，不用 Number 往返，否则 SHA 与 qty/unit_price 比对会失真。
- `commitSave` 结果不明（超时/断线）→ 抛错转 `needs_review`，绝不重试（重复提交 = 重复过账）。

## 批准边界
- 真实验证前保持 `TJ_GR_ALLOW_REAL=false` + `mock_only=true`；转 `mode=real` 需用户另行授权。
- 不建新 PO/GRN、不重存历史 GRN、不改生产 main/public、不推 main、不 push（未授权）。
- 真实 IRS Save/Post 未授权前不执行。

## 当前事实与证据
- Stage28C（`ea66155`）RPC 回执验证修复已交付，`npm test` 251 通过 / 0 失败。
- Stage29 交接资料 + Worker V3 ZIP 已发用户 Telegram（ZIP sha256 `11fc2e85d251d27223ce91ff993c1cea9b2cdd6bbeb66ccf3f7ea4147fa21a49`）。
- `pad-adapter.mjs` 当前为占位：`isReady()` 恒 `false`，三接口抛 `PAD_NOT_CONNECTED`。

## 阻塞与避坑
- 尚无 Node→PAD subflow 的调用机制（`bridge.js` 的 `args` 命令是 Auto-PO 快照先例，GR 尚未接入）。
- bridge `exec` 超时 120s，超时即「结果不明」须判为抛错，不能当明确失败/成功。

## 下一步
- 读 `docs/handoffs/STAGE29_PAD_HANDOFF.md`（参考）。
- 等 ChatGPT 实现三接口并交付；接回后本仓库验收 + 补 pad-adapter 测试。

## 按需读取
- docs/handoffs/STAGE29_PAD_HANDOFF.md（三接口合同 + 真实样本 + 部署协议）
- docs/handoffs/stage28c-rpc-receipt.md（V3 修复 + bridge 部署回滚）
