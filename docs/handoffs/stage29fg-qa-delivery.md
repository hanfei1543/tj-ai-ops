# Stage29F/G QA 生成与投递接续

## 目标及完成标准
- 自动生成明确标记 QA-STAGE29-FG / SYNTHETIC / NOT REAL RECEIPT 的测试资料，复用当前合同及既有桥；不要求用户手工建单。
- 接续锚点：先读本批私有目录 `authorized-bridge-result.json` 和 `authorized-isolated-windows-delivery.json`；用户已批准且 Bridge 修复与隔离交付已完成，不重复 seed、部署、重启或投递。
- 完成标准分别核对数据库合成数据、合同与 SHA、Windows 收件、PAD 未保存录入；不混为真实 IRS 保存成功。

## 已定结论与理由
- 当前在线 po_save 与当前 Git HEAD 有差异：在线要求 website_po_date；本轮使用在线合同生成并读回。
- 无真实 IRS PO/Item/UOM 映射，保留 NEEDS_REVIEW_IRS_MAPPING；不编造 IRS PO，也不把历史已保存 PO 的映射挂到新合成 PO。
- 候选信封使用 tj.gr.dispatch.v1 / mode=mock / mock_only=true，由在线 SQL helper 原始返回加既有 JS 信封函数生成。approved_event_snapshot 虽为合同字段名，其内容是明确未批准的 draft，审批与点货人均 null。
- 未创建数据库 Task/outbox。候选 Task ID 仅在交付文件内，不是已放行或可领取任务。
- mock_only=true 与 TJ_GR_ALLOW_REAL=false 不构成禁保存硬闸：接真实 PAD 的 Worker 仍可能对 mock 信封调用 commitSave；禁止直接投活跃 Pending。

## 批准边界
- 用户授权本轮自动合成 Preview QA 数据、校验与安全交付；禁止真实 IRS Save/Yes/Post，不放开生产约束、不 push/部署。
- 本轮只新增 Preview 自有合成资料。未 submit/approve/release/claim/result，无真实员工审批或实际到货事实。
- 不借 PO Queue 绕过 GR 白名单，不自行替换远程 bridge，不启动 Worker/PAD，不修改远端运行配置。
- 后续用户明确“批准”：授权实时核验、Windows 备份、只加 GR Pending 白名单、仅重启 Bridge，以及安全隔离原件交付。该限定范围已完成；未授权 IRS 录入/保存、启动业务 Worker/PAD 或修改数据库业务状态。
- 当前仓库业务代码未修改；用户随后要求 SOT 档三，仅归档并本地提交 SOT 与本任务交接，不 push、不部署其他内容。私有原始证据留在 gitignored 目录，不纳入公开 Git。

## 当前事实与证据
- 本轮原始数据、机械 ID、SHA、计数、在线函数版本、测试与投递结果以 private/stage29fg/QA-STAGE29-FG-20261117T061904Z-4810d84d 内 JSON 为准，避免模型手写机械状态。
- 最终交付入口：`private/stage29fg/QA-STAGE29-FG-20261117T061904Z-4810d84d/authorized-bridge-result.json` 与 `authorized-isolated-windows-delivery.json`；不重跑生成、部署或投递脚本。真实运行状态会变，后续危险动作前重新只读核验，不将本轮进程快照当永久停用保证。
- seed-input.json / seed.sql：本轮合成输入及精确幂等重放事务。db-readback.json：COMMIT 后独立读取。
- candidate-checks.json / sql-js-sha-verification.json：本候选合同、数量、来源、SQL/JS canonical hash、篡改拒绝及隔离内存传输恢复。
- npm-test.log / regression-summary.json：真实仓库回归。seed-replay-verification.json：实际数据库精确重放没有重复 PO/Receipt。
- isolation-verification.json：旧 Preview 业务行、任务、outbox、相关函数及生产 TJ PO/明细保持不变；生产序列不变，Preview 序列只新增本笔。
- queue-delivery.json：当前隧道连接的 Windows 桥拒绝写 GR 路径（path not in whitelist）；精确读回 ENOENT，不能称送达。
- review-disposition.json：独立复核采纳安全阻塞；格式校验通过但 assertTaskIdentity 因空映射被拒，真实 Queue/PAD 不可运行。后续审批/映射变化必须重新导出，不能沿用当前草稿 SHA。
- after-task-state.json / db-function-definitions.json / offline-transport-trace.json：补齐独立审查要求的真实后置计数、在线函数原文与隔离模拟轨迹。
- archive-verification.json / telegram-delivery-receipt.json：隔离证据包已发 Telegram，并按 file_id 下载回读、字节 SHA 匹配；这是手机文件交付，不是 Windows Queue 收件。
- 用户报告 Windows Stage29A–F 与 V3 模拟测试已通过，属用户提供上下文；本轮未独立复现这些 Windows 结论。
- 后续只读桥审计：证据在同批私有目录的 bridge-audit-20261117T063451Z。远端磁盘仍缺 GR 白名单，候选只加这一行后与用户指定的原版 SHA 完全相符；不是“已更新磁盘只差重启”。无法从现有 read/list 证明运行中进程加载的源码摘要。
- 现有 QA 原件 SHA 已重新核对，目标路径与上次拒绝日志相符；本轮未再写远端、未投递、未重启。172 份计划任务定义未发现 GR/PAD 相关项，但实时进程/服务/PAD 执行状态仍 UNKNOWN，不能据此说 Worker 已停。
- 一行差异补丁、候选文件、远端原始字节回滚备份及部署/回滚计划均只在 VPS 准备；Windows 侧备份和部署尚未执行。离线只验证语法、白名单路径边界与其他字节不变，没有重跑 251 项测试。
- 历史桥日志存在写入 PO_Queue/Pending/GR_Queue 的旧 Stage28 测试记录；该路径不是本次标准 GR Queue，不能沿用作绕行投递，本轮未改变或清理历史文件。
- 授权后最终证据以同批私有目录 authorized-bridge-result.json 为准，覆盖前面的“待授权/未部署”时点：已做 Windows 原件备份、一行修复、相同交互会话精确重启及隔离交付。Bridge 的新 PID、Session、源码 SHA、备份路径与原件 SHA 均在该程序生成文件内。
- runtime-inventory.json / runtime-after-restart.json：实际 GR Worker 未运行、无相关计划任务；PAD 控制台与设计器仍开着且未被关闭或启动。不是“整个 PAD 被禁用”，而是本任务通过无活动 GR 消费者、无 live DB Task、非递归扫描隔离子目录阻止自动消费。
- Windows 当前交付位置是标准 GR Pending 下的 qa-stage29fg 子目录，不是最初被拒绝的顶层路径；authorized-isolated-windows-delivery.json 同时记录 original_rejected_target 和 delivered_path。文件原始字节未改，顶层没有 task JSON。
- 首次部署在原子替换前因 PowerShell 对 File.Replace 空参数的处理失败，旧文件与进程未动；改成显式原子备份路径后，独立回执的第二次部署成功。两次原始回执均保留，不重复覆盖成功事实。

## 阻塞与避坑
- 白名单阻塞已在用户授权后解决：远端已部署审查过的一行修复，GR Queue 隔离目录已收件。此前缺白名单/目录不存在的记录是修复前切面，不再作为当前阻塞；后续引用前读最终结果及真实文件。
- 仍有效的业务阻塞是未核对 IRS 映射、收货仅为未审批合成草稿、没有 live DB Task。此次只证明传输与原件一致，不证明真实 IRS 输入或保存。
- 必须区分格式/SHA 通过、真实 Windows 隔离收件、PAD 未保存录入、IRS 保存后回读。前两项已通过；PAD/IRS 两项未执行，不冒称入库。
- 候选任务是隔离测试输入，不能为使它可执行而补假审批、假 IRS 号或真实员工姓名。
- 独立审查提示 dispatcher 对 mock 标志组合、状态前置条件和回写影响行数存在待改进点；本轮不顺带重构，维持无 live outbox。

## 下一步
1. 先读授权后最终证据并查回现有隔离原件，禁止再修一次 Bridge 或再次投递。
2. 正式映射、业务批准与 live Task 仍缺，不能把当前格式通过的草稿用作 IRS 可执行任务。
3. 后续如需只录入不保存测试，先明确具体 PAD 输入路径和禁保存硬闸；不得把隔离文件移到活跃顶层，不启动原 Worker 闭环。
4. IRS PO/Item/UOM 映射核对完前维持 NEEDS_REVIEW_IRS_MAPPING；动态未保存录入须有禁止 commitSave 的实测硬闸。

## 按需读取
- docs/SOT.md
- docs/handoffs/stage29-pad-task-handoff.md
- docs/handoffs/STAGE29_PAD_HANDOFF.md
- scripts/gr-dispatch-core.mjs
- scripts/tj-gr-dispatch.mjs
- scripts/windows/gr-worker/worker-core.mjs
- private/stage29fg/QA-STAGE29-FG-20261117T061904Z-4810d84d/README.txt
