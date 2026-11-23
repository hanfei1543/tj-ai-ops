# Stage30 PO Worker 本地验收与接续

## 接续锚点
先读统一交接单「停机接续切面」；真实 JSON 语法、两个 PO 子流程与 GRN 原生源都已取得，直接补唯一 helper→原生 Main 的绑定。不要再从零审计 Auto PO，也不要重放历史成功单。代码本轮准备本地归档提交，是否成功以归档终端回执为准；未 push、未部署。

## 已验证（仅离线）
- PO 是真实 XLSX 投递，不是 GR 收货事件任务。独立 PO 编排、XLSX reader、ACK 客户端与统一 runtime 已接到 worker.mjs。
- 主脑用隔离探针复现过：SQL 别单引用被输入投影掩盖、IPC 串请求回执被接收、未显式真实授权仍保存。修后主脑重跑探针，三项均被阻断。
- 主脑复跑全套 npm test 通过。完整输出：/home/hermes/.hermes/cache/scratch/tj-po-worker-final-parent-tests.log。测试使用假 PAD/网站/SQL 依赖与隔离文件，不代表目标机执行。
- SQL 证据只用原始 POH/POD 字段；缺行不回填，逐行 header、唯一单号与十进制明细多重集严格校验。
- PO 显式真实授权默认关闭；类型心跳要求 PO 动作与过期协议，旧 GR 心跳不能让 PO 就绪。
- 保存前本单 delivered 投递意图+精确文件 SHA 预检，以及 IRS 同引用预存在查询已编码。异常/已有单据不录入、不保存。
- PO 严格账本追加 fsync 后更新状态，链与 head 不符会阻断；整轮 O_EXCL 锁覆盖 Processing 恢复，锁残留不自动抢占。
- 主脑另补持久暂停：需要人工核对或 GR 草稿异常时创建共享 lock 路径旁的 .halt.json；后续轮次与 runtime 重建都拒绝继续。标记损坏/过旧不自动解除；写标记失败保留独占锁。对应测试先失败、修后通过。
- 独立暂停审查已返回；指出的处理器抛错不暂停、无 root 可无锁执行、生产实例锁路径可分叉、常驻暂停仍空转已分别收紧。处理器已触达后外泄异常会停止并落暂停；有处理器而无可解析锁路径拒绝装配；生产所有实例必须显式设置同一 TJ_WORKER_LOCK_FILE 绝对路径；暂停/撞锁常驻失败退出，单轮异常返回 ok=false 且退出码失败。新增负向测试先失败、修后通过；未再进行真机验证。

## 明确未验证 / 未执行
- 未连接真实网站库检查 public ACK/投递迁移状态；Stage25 源码与历史文档不是实时部署证据。
- 未导入/运行 PAD，无新 PO 或 GRN 单号；没有真实 Save、ACK、任务投递、服务启动或安装。
- PAD Save 素材仅候选：/home/hermes/.hermes/cache/scratch/tj-stage30-pad-prep/。静态检查通过不证明可执行、持久授权或保存成功。
- 历史 PO26000778 / PO26000785 / GN26007060（以及关联 PO26000784、PO-000011、PO-000028）未重做。

## 阻塞与最小下一步
1. IRS_Add_Item / IRS_Select_UOM 原生体已从目标机取回，父脑重新读取 Outbox 原件并核对本地字节一致；持久副本位于 `private/stage30/source-native/`，该目录经 git check-ignore 确认隔离，不把内嵌截图仓库入 Git。原件对应远端 `STAGE30_SUBFLOW_IRS_Add_Item_LIVE.txt` / `STAGE30_SUBFLOW_IRS_Select_UOM_LIVE.txt`。复用真实逻辑；STAGE26 主体仍有人工确认与剪贴板隔离令牌，不能原封不动无人值守。
2. 对齐 PAD 与 PO Worker 的 po_enter/po_commit、完整身份回显、expires_at 与 po_ipc_expiry 心跳；PAD 侧必须原子领取并在实际保存前检查过期和持久意图，不能只写一个能力 true。
3. PO core 已接完整 submitted_unverified 回执→独立 SQL 核验：po_id/supplier_code/xlsx_sha256/当前非空 draft_id 严格绑定，SQL 通过才 ACK；重启只转人工不重 Save。旧 confirm_clicked 无完整身份仍拒绝。PAD 实际草稿与提交证据尚未接到此协议，不能称端到端完成。
4. 统一一台桌面的一次 Run，PO/GRN 保持各自录入与保存逻辑；当前 runtime 顺序为 GR→PO，尚非新 PO→该 PO 的已审批收货依赖调度。
5. 解决 worker 专有 PO 队列的生产者，现有推送器仍投 PAD 自管 Pending；严禁两消费者指向同一活跃目录。
6. 在当前运行边界允许后，只读核验实际 ACK/投递部署、RLS 与 SQL 通道；未满足能力前不启用。
7. 后续获准真机集成后，先完成统一流程，再用新的合法已审批订单做 PO+GRN 端到端验收。业务授权不覆盖全局禁止启动的服务。

## 仍保留的安全限制
- 无服务端原子 PO claim/lease；跨主机并发未解决，当前锁仅同一文件系统有效。
- 账本与 head 不同事务，无目录 fsync/Windows 掉电实测；同时删除两文件无法识别。预存在检查仍有跨主机竞态。
- 暂停标记只保护同一 lock 命名空间；不得用更换配置/锁路径绕过。解除前必须核对真实 IRS 界面、单据与保存结果，不能仅删除文件。
- 底层传输适配器不是授权入口，不直接调用绕过 core；心跳 capability 自报不替代真实消费者实现验收。
- 源码新核实：IRS_Select_UOM 的 Display 提示已 DISABLE，并非活跃人工阻塞；Add_Item 含 Existing PO 的 Yes 确认，不是保存确认。源 SendKeys 的 SendTextAsHardwareKeys=False，不能据此冒称“硬件输入已验证”。
- 参数化初版初始化覆盖/供应商正则误拒已修；主脑还纠正测试脚本入口以实际执行新增行为用例。候选仍未导入，旧报告静态通过不代表可执行验收。
- 旧 GR core、桥、网站 UI、DB migration 与推送器未在本轮改造；无生产安全接管声明。

## 证据入口
- 初版实现报告：/home/hermes/.hermes/cache/scratch/tj-po-worker-implementation-report.md（只保留历史，不以其“已完成”替代验收）
- 修复执行器报告：/home/hermes/.hermes/cache/scratch/tj-po-worker-fix-report.md（关于“只停本轮”的限制已被主脑持久暂停补丁覆盖）
- 主脑复现脚本：/home/hermes/.hermes/cache/scratch/tj-po-worker-review-probe.mjs
- 持久暂停回归：tests/worker-runtime-halt.test.mjs
- 外泄异常与入口停机回归：tests/worker-runtime-exception.test.mjs、tests/worker-entry-safety.test.mjs
- 准备产物已归档到 gitignored `private/stage30/session-prep/`，机器复制摘要清单见其 archive-receipt.json；scratch 是临时入口，代码与接续结论以仓库及该原件副本为准。
