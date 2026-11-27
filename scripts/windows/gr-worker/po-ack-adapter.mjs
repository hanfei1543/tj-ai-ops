// PO Website ACK 适配器 —— 真实契约客户端（不发明 RPC）：
//
//   POST {SUPABASE_URL}/rest/v1/rpc/tj_po_ack_ingest
//   { "p_payload": { "schema": "TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1", ... } }
//   认证：Supabase Auth password 登录后的 JWT（tj_po_ack_workers 成员，role=executor）
//   响应：HTTP 200 = { accepted, replayed, rejected, state, code, po_id, irs_po_number }
//       非 2xx = 鉴权/结构硬错误（不得当作业务已接受）
//
// 与 GR 的 tj_gr_task_result 完全无关：这里不构造 task_id / receipt_event_id。
//
// 能力探测（isReady）必须验「真实能力」而不是配置开关：
//   1) PostgREST OpenAPI 里存在 /rpc/tj_po_ack_ingest（RPC 已部署）
//   2) tj_po_push_intents 可读（投递意图表已部署 —— ACK 接受的前提）
// 任一失败 → false，worker 不领取/不录入/不保存。
//
// 注意：isReady 只证明「表可读」，绝不等于「本单已投递」。保存前必须用
// po-preflight-adapter 按 po_id + 精确 xlsx_sha256 做本单核对。
import { PoAckError } from './po-ack-errors.mjs'

export { PoAckError }

const RPC_DEFAULT = 'tj_po_ack_ingest'

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

export function createPoAckAdapter({
  url,
  anonKey,
  email,
  password,
  rpcName = RPC_DEFAULT,
  fetchImpl = fetch,
  timeoutMs = 30000,
  capabilityTtlMs = 60000,
  now = () => Date.now(),
} = {}) {
  let accessToken = null
  let capabilityCache = null // { at, result }

  const base = String(url ?? '').replace(/\/+$/, '')

  function credentialsPresent() {
    return Boolean(base && anonKey && email && password)
  }

  async function withTimeout(fn, onError) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await fn(controller.signal)
    } catch (e) {
      if (e instanceof PoAckError) throw e
      if (e?.name === 'AbortError') {
        throw new PoAckError('PO_ACK_TRANSPORT_UNCERTAIN', `ACK 请求超时（${timeoutMs}ms），结果不明，禁止盲目重试`)
      }
      throw new PoAckError('PO_ACK_TRANSPORT_UNCERTAIN', `ACK 网络异常（结果不明）：${e?.message || e}`)
    } finally {
      clearTimeout(timer)
    }
  }

  async function ensureToken() {
    if (accessToken) return accessToken
    if (!credentialsPresent()) throw new PoAckError('PO_ACK_AUTH', '缺少 ACK worker 凭据（URL/anonKey/email/password）')
    const r = await withTimeout((signal) =>
      fetchImpl(`${base}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey },
        body: JSON.stringify({ email, password }),
        signal,
      }),
    )
    const text = await r.text()
    let body = null
    try { body = text ? JSON.parse(text) : null } catch { body = null }
    if (!r.ok || !body?.access_token) {
      throw new PoAckError('PO_ACK_AUTH', `ACK worker 登录失败：HTTP ${r.status}`)
    }
    accessToken = body.access_token
    return accessToken
  }

  async function send(payload) {
    if (!isObject(payload)) throw new PoAckError('PO_ACK_INVALID_PAYLOAD', 'ACK payload 必须是对象')
    const token = await ensureToken()
    const r = await withTimeout((signal) =>
      fetchImpl(`${base}/rest/v1/rpc/${rpcName}`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Content-Profile': 'tj_preview',
        },
        body: JSON.stringify({ p_payload: payload }),
        signal,
      }),
    )
    const text = await r.text()
    if (r.status === 401) {
      accessToken = null
      throw new PoAckError('PO_ACK_AUTH', 'ACK 请求 401（token 过期/无权），已清缓存，须人工核对后再发')
    }
    if (!r.ok) {
      throw new PoAckError(`PO_ACK_HTTP_${r.status}`, `ACK RPC HTTP ${r.status}: ${String(text).slice(0, 300)}`)
    }
    if (!text) throw new PoAckError('PO_ACK_EMPTY', 'ACK RPC 返回空 body（HTTP 200 不等于业务成功）')
    let body
    try { body = JSON.parse(text) } catch {
      throw new PoAckError('PO_ACK_BAD_JSON', 'ACK RPC 返回非 JSON，无法判定结果')
    }
    if (Array.isArray(body)) {
      // PostgREST 某些版本把标量返回包成单元素数组；多于一条无法判定。
      if (body.length !== 1) throw new PoAckError('PO_ACK_RESPONSE_ARRAY', `ACK 响应数组长度 ${body.length} != 1`)
      body = body[0]
    }
    if (!isObject(body)) throw new PoAckError('PO_ACK_EMPTY', 'ACK 响应不是对象，无法判定结果')
    return body
  }

  async function probe() {
    if (!credentialsPresent()) return { ok: false, missing: ['ack_credentials'] }
    if (capabilityCache && now() - capabilityCache.at < capabilityTtlMs) return capabilityCache.result
    const missing = []
    try {
      const token = await ensureToken()
      const headers = { apikey: anonKey, Authorization: `Bearer ${token}`, Accept: 'application/json' }

      const sess = await withTimeout((signal) =>
        fetchImpl(`${base}/rest/v1/rpc/tj_gr_api`, {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Profile': 'tj_preview',
          },
          body: JSON.stringify({ p_action: 'session', p_data: {} }),
          signal,
        }),
      )
      let canPoAck = false
      try {
        const sessText = await sess.text()
        const sessBody = sessText ? JSON.parse(sessText) : null
        canPoAck = Array.isArray(sessBody) ? sessBody[0]?.can?.po_ack === true : sessBody?.can?.po_ack === true
      } catch { canPoAck = false }
      if (sess.status !== 200 || canPoAck !== true) missing.push('ack_rpc_missing')

      const intents = await withTimeout((signal) =>
        fetchImpl(`${base}/rest/v1/tj_po_push_intents?select=id&limit=1`, {
          method: 'GET',
          headers: { ...headers, 'Accept-Profile': 'tj_preview' },
          signal,
        }),
      )
      let rows = null
      try {
        const intentsText = await intents.text()
        rows = intentsText ? JSON.parse(intentsText) : null
      } catch { rows = null }
      if (intents.status !== 200 || !Array.isArray(rows)) missing.push('push_intents_unavailable')
    } catch (e) {
      // 登录/网络/超时都算能力未就绪（fail-closed），不领取任务
      missing.push(e?.code === 'PO_ACK_AUTH' ? 'ack_auth' : 'ack_probe_error')
    }
    const result = { ok: missing.length === 0, missing }
    capabilityCache = { at: now(), result }
    return result
  }

  async function isReady() {
    return (await probe()).ok === true
  }

  return { send, probe, isReady }
}
