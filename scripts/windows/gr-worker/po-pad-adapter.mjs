// PO PAD 适配器 —— 与 GR 的 saveEntry/commitSave **完全分开**的动作与心跳类型。
//
// 授权边界（重要）：
//   * 本模块只是 IPC 传输层，**不承担授权判定**。唯一授权边界是 po-worker-core.createPoWorker
//     的 allowReal（入口 TJ_PO_ALLOW_REAL=true）+ 能力/预检门控。
//   * 直接调用 enterPo/commitPo 等同绕过 worker 授权，只能用于隔离测试；生产禁止。
//
// 关键安全点（Stage30 离线审查结论）：
//   * 旧 GR 心跳（schema=tj.gr.pad_ipc.heartbeat.v1）不能证明 PO runner 就绪。
//   * 只有 PO 心跳 schema=tj.po.pad_ipc.heartbeat.v1 且显式声明
//     capabilities.po_enter / po_commit / po_ipc_expiry 才 isReady()=true。
//     消费者未实现 expires_at 协议（po_ipc_expiry）不得 ready。
//   * 当前 PAD Main 尚未实现该类型心跳，也没有 po_enter/po_commit 动作 → 默认关闭。
//   * commitPo 的契约要求 {saved:true}；STAGE30 候选 commitSave 结构上永远 CCommitSaved=False，
//     所以候选与 Worker 尚未兼容完成（见报告）：它只会让 Worker 转 needs_review。
//   * IPC 响应必须回显完整身份（request_id/action/task_id/po_id/xlsx_sha256）；缺失/不符
//     不当作草稿/保存结果，并保留 req/resp 作为审计证据。
//   * 请求带 expires_at；超时后尽力取消仍未被领取的 req，并写超时审计。
//     已领取的请求/Save 无法撤回，审计会明确 claimed_possibly。
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, renameSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const PO_IPC_SCHEMA = 'tj.po.pad_ipc.v1'
export const PO_HEARTBEAT_SCHEMA = 'tj.po.pad_ipc.heartbeat.v1'
export const PO_ACTIONS = Object.freeze(['po_enter', 'po_commit'])

const DEFAULT_IPC_DIR = 'C:\\Users\\Administrator\\Desktop\\operation\\GR_Queue\\IPC'

function isoNow() {
  return new Date().toISOString()
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}
function writeAtomic(file, text) {
  const tmp = `${file}.part-${randomUUID()}`
  writeFileSync(tmp, text)
  try { rmSync(file, { force: true }) } catch {}
  renameSync(tmp, file)
}

/**
 * 校验 PAD 响应回显的完整请求身份。
 * 协议身份 = request_id + action + task_id + po_id + xlsx_sha256；
 * 任一缺失或不等都必须 fail-closed（不得把「没回显」当成「默认正确」）。
 */
function checkResponseIdentity(resp, expected) {
  if (resp === null || typeof resp !== 'object' || Array.isArray(resp)) {
    return ['响应不是 JSON 对象']
  }
  const problems = []
  for (const key of Object.keys(expected)) {
    const want = expected[key]
    const raw = resp[key]
    if (want === null) {
      if (raw !== null && raw !== undefined) problems.push(`${key} 期望 null，实际 ${raw}`)
      continue
    }
    const got = key === 'xlsx_sha256' && raw != null ? String(raw).toLowerCase() : raw
    if (got === null || got === undefined || String(got).trim() === '') {
      problems.push(`${key} 缺失`)
    } else if (String(got) !== want) {
      problems.push(`${key} 不符（期望 ${want}，实际 ${got}）`)
    }
  }
  return problems
}

export function createPoPadAdapter(config = {}) {
  const connected = config.connected === true
  const ipcDir = config.ipcDir || DEFAULT_IPC_DIR
  // 与 GR 的动作/心跳/请求目录完全隔离：GR PAD Main 不会误读 po_enter，
  // PO runner 也不会被 saveEntry 干扰（同一 IPC 根下的独立子目录/文件）。
  const reqDir = path.join(ipcDir, 'po-req')
  const respDir = path.join(ipcDir, 'po-resp')
  const heartbeatFile = path.join(ipcDir, 'po-heartbeat.json')
  const requestTimeoutMs = Number(config.requestTimeoutMs || 120000)
  const heartbeatMaxAgeMs = Number(config.heartbeatMaxAgeMs || 300000)
  const pollMs = Number(config.pollMs || 500)

  function readHeartbeat() {
    try {
      return JSON.parse(readFileSync(heartbeatFile, 'utf8'))
    } catch {
      return null
    }
  }

  /**
   * 只认 PO 类型心跳：GR 心跳、缺 schema、缺能力字段一律 false。
   * 这是「按类型」的能力判定，不是配置开关。
   */
  function isReady() {
    if (!connected) return false
    const hb = readHeartbeat()
    if (!hb || hb.schema !== PO_HEARTBEAT_SCHEMA || !hb.updated_at) return false
    const age = Date.now() - new Date(hb.updated_at).getTime()
    if (!(Number.isFinite(age) && age >= 0 && age < heartbeatMaxAgeMs)) return false
    return hb.capabilities?.po_enter === true && hb.capabilities?.po_commit === true && hb.capabilities?.po_ipc_expiry === true
  }

  function ensureDirs() {
    mkdirSync(reqDir, { recursive: true })
    mkdirSync(respDir, { recursive: true })
  }

  /**
   * 超时后的未领取请求处理：把仍存在的 req 移出活动队列并写审计。
   * 若 req 已不在，只能记为「可能已被消费者领取」，绝不宣称撤回已领取的 Save。
   */
  function archiveRequest({ reqPath, requestId, action, item, expiresAt, reason, note, extra = {} }) {
    const expiredDir = path.join(reqDir, 'expired')
    mkdirSync(expiredDir, { recursive: true })
    let reqPresent = existsSync(reqPath)
    let expiredFile = null
    if (reqPresent) {
      const dest = path.join(expiredDir, `req-${requestId}.expired.json`)
      try {
        renameSync(reqPath, dest)
        expiredFile = dest
      } catch {
        // rename 失败：保留原 req，审计注明未取消
      }
    }
    const audit = {
      request_id: requestId,
      action,
      po_id: item?.po_id ?? null,
      task_id: item?.task_id ?? null,
      expires_at: expiresAt,
      archived_at: isoNow(),
      reason,
      req_present_at_archive: reqPresent,
      req_present_at_timeout: reqPresent,
      claimed_possibly: !reqPresent,
      expired_file: expiredFile,
      note,
      ...extra,
    }
    writeAtomic(path.join(expiredDir, `req-${requestId}.${reason}.json`), JSON.stringify(audit))
    return audit
  }

  async function request(action, item, draft) {
    ensureDirs()
    const requestId = randomUUID()
    const reqPath = path.join(reqDir, `req-${requestId}.json`)
    const respPath = path.join(respDir, `resp-${requestId}.json`)
    const expiresAt = new Date(Date.now() + requestTimeoutMs).toISOString()
    const expectedIdentity = {
      request_id: requestId,
      action,
      task_id: item?.task_id == null ? null : String(item.task_id),
      po_id: item?.po_id == null ? null : String(item.po_id),
      xlsx_sha256: item?.xlsx_sha256 == null ? null : String(item.xlsx_sha256).toLowerCase(),
    }
    const req = {
      schema: PO_IPC_SCHEMA,
      ...expectedIdentity,
      // 消费者必须先检查 expires_at；过期请求不得执行（尤其是 Save）。
      expires_at: expiresAt,
      item: item ?? null,
      ...(draft !== undefined && draft !== null ? { draft } : {}),
      created_at: isoNow(),
    }
    writeAtomic(reqPath, JSON.stringify(req))

    const deadline = Date.now() + requestTimeoutMs
    while (Date.now() < deadline) {
      if (existsSync(respPath)) {
        let resp
        try {
          resp = JSON.parse(readFileSync(respPath, 'utf8'))
        } catch (e) {
          // 解析失败：保留 req/resp 原文件作为证据，绝不删除掩盖
          throw new Error(`PAD_IPC_BAD_RESPONSE: ${e.message}`)
        }
        // 响应必须回显完整身份；缺失/不符一律不当作草稿/保存结果。
        // 保留 req 与 resp 文件作为审计证据（不删除）。
        const problems = checkResponseIdentity(resp, expectedIdentity)
        if (problems.length > 0) {
          // 身份不符：把未领取的 req 移出活动队列（防事后执行 Save），resp 原样保留作为审计。
          const audit = archiveRequest({
            reqPath,
            requestId,
            action,
            item,
            expiresAt,
            reason: 'identity_mismatch',
            note: '响应身份不符；未领取 req 已取消。若 req 已不在队列则可能已被领取，已领取的 Save 无法撤回，必须人工核对',
          })
          return {
            ok: false,
            code: 'PAD_IPC_RESPONSE_IDENTITY',
            error: `PAD_IPC_RESPONSE_IDENTITY: ${problems.join('; ')}`,
            request_id: requestId,
            response_request_id: resp?.request_id ?? null,
            problems,
            audit,
          }
        }
        // 身份核对通过后才清理本请求的 IPC 文件
        try { rmSync(reqPath, { force: true }) } catch {}
        try { rmSync(respPath, { force: true }) } catch {}
        if (resp.ok === true) return resp.result
        throw new Error(`PAD_IPC_${action}_FAILED: ${resp.error || 'unknown error'}`)
      }
      await sleep(pollMs)
    }
    // 超时 = 结果不明：commitPo 由 core 转 needs_review，绝不重试。
    // 尽力取消仍未被领取的 req（过期后消费者不应执行）；已领取的 Save 无法撤回，只留审计。
    const audit = archiveRequest({
      reqPath,
      requestId,
      action,
      item,
      expiresAt,
      reason: 'timeout',
      note: '仅取消未领取请求；若 req 已不在队列，可能已被消费者领取，已领取的 Save 无法撤回，必须人工核对',
    })
    const err = new Error(
      `PAD_IPC_TIMEOUT: ${action} (request_id=${requestId}, po_id=${item?.po_id ?? ''}; audit=${audit.req_present_at_timeout ? 'req_cancelled' : 'req_maybe_claimed'})`,
    )
    err.code = 'PAD_IPC_TIMEOUT'
    err.audit = audit
    throw err
  }

  /** 未保存录入（复用 PAD 侧 STAGE26 录入逻辑；Worker 不重造 368 动作） */
  async function enterPo(item) {
    return request('po_enter', item, null)
  }

  /** 实际 Save 一次；只有 PAD 明确 saved:true 才允许进入回查 */
  async function commitPo(item, draft) {
    return request('po_commit', item, draft)
  }

  return { isReady, enterPo, commitPo }
}
