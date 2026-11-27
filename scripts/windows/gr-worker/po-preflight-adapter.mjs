// PO 保存前只读预检适配器（push_intent 本单授权）。
//
// 真实契约（Stage25/Stage25b）：
//   GET {SUPABASE_URL}/rest/v1/tj_po_push_intents
//       ?po_id=eq.<Website PO 号>
//       &select=id,po_id,xlsx_sha256,state
//       &limit=5
//   Authorization: Bearer <JWT>, apikey
//
// 规则：
//   * 必须存在本单（po_id）state='delivered' 且 xlsx_sha256 精确等于队列文件字节 SHA。
//   * content_sha256 是业务 JSON 摘要，绝不与 XLSX SHA 互比。
//   * 只有「表可读」不代表本单已投递；因此 ack.isReady 不能代替本预检。
//   * 只发 GET，不写库。缺失/未投递 → 等待态；SHA 不符/多条 → 硬不匹配，禁止录入/Save。
import { PoAckError } from './po-ack-errors.mjs'

const SHA_RE = /^[0-9a-f]{64}$/i

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

export function createPoPreflightAdapter({
  url,
  anonKey,
  email,
  password,
  fetchImpl = fetch,
  timeoutMs = 30000,
} = {}) {
  const base = String(url ?? '').replace(/\/+$/, '')
  let accessToken = null

  function credentialsPresent() {
    return Boolean(base && anonKey && email && password)
  }

  async function withTimeout(fn) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await fn(controller.signal)
    } finally {
      clearTimeout(timer)
    }
  }

  async function ensureToken() {
    if (accessToken) return accessToken
    if (!credentialsPresent()) throw new PoAckError('PO_PREFLIGHT_AUTH', '缺少预检凭据')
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
    if (!r.ok || !body?.access_token) throw new PoAckError('PO_PREFLIGHT_AUTH', `预检登录失败：HTTP ${r.status}`)
    accessToken = body.access_token
    return accessToken
  }

  /**
   * 只读核对本单投递意图。
   * @returns {Promise<{ok:true,intent:object}|{ok:false,code:string,reason?:string,rows?:number}>}
   * 绝不抛异常：调用方（core）按 code 分类，缺失/不符都必须禁止录入/Save。
   */
  async function check(item) {
    const poId = String(item?.po_id ?? '').trim()
    const sha = String(item?.xlsx_sha256 ?? '').trim().toLowerCase()
    if (!poId || !SHA_RE.test(sha)) {
      return { ok: false, code: 'PO_PREFLIGHT_INVALID', reason: '条目缺合法 po_id / xlsx_sha256' }
    }
    if (!credentialsPresent()) {
      return { ok: false, code: 'PO_PREFLIGHT_AUTH', reason: '缺少预检凭据' }
    }

    let token
    try {
      token = await ensureToken()
    } catch (e) {
      return { ok: false, code: 'PO_PREFLIGHT_AUTH', reason: e?.message || String(e) }
    }

    const qs = `po_id=eq.${encodeURIComponent(poId)}&select=id,po_id,xlsx_sha256,state&limit=5`
    let r
    try {
      r = await withTimeout((signal) =>
        fetchImpl(`${base}/rest/v1/tj_po_push_intents?${qs}`, {
          method: 'GET',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            'Accept-Profile': 'tj_preview',
          },
          signal,
        }),
      )
    } catch (e) {
      return { ok: false, code: 'PO_PREFLIGHT_ERROR', reason: `查询异常（结果不明）：${e?.message || e}` }
    }
    if (r.status === 401) {
      accessToken = null
      return { ok: false, code: 'PO_PREFLIGHT_AUTH', reason: '预检 401' }
    }
    if (!r.ok) {
      return { ok: false, code: 'PO_PREFLIGHT_HTTP', reason: `HTTP ${r.status}` }
    }
    let rows
    try {
      const text = await r.text()
      rows = text ? JSON.parse(text) : null
    } catch {
      return { ok: false, code: 'PO_PREFLIGHT_RESPONSE', reason: '返回非 JSON' }
    }
    if (!Array.isArray(rows)) {
      return { ok: false, code: 'PO_PREFLIGHT_RESPONSE', reason: '返回不是数组' }
    }

    // 只认本单；查询已按 po_id 过滤，这里再严格核对一次。
    const mine = rows.filter((row) => isObject(row) && String(row.po_id ?? '') === poId)
    if (mine.length === 0) {
      return { ok: false, code: 'PO_PUSH_INTENT_MISSING', reason: '本单没有投递意图' }
    }
    const delivered = mine.filter((row) => row.state === 'delivered')
    if (delivered.length === 0) {
      return { ok: false, code: 'PO_PUSH_INTENT_NOT_DELIVERED', reason: '本单投递意图未 delivered', rows: mine.length }
    }
    const exact = delivered.filter((row) => String(row.xlsx_sha256 ?? '').trim().toLowerCase() === sha)
    if (exact.length === 0) {
      return { ok: false, code: 'PO_PUSH_INTENT_SHA_MISMATCH', reason: 'delivered 意图的 xlsx_sha256 与文件不符', rows: delivered.length }
    }
    if (exact.length > 1) {
      return { ok: false, code: 'PO_PUSH_INTENT_AMBIGUOUS', reason: '同一本单存在多条匹配的 delivered 意图', rows: exact.length }
    }
    return {
      ok: true,
      intent: {
        id: exact[0].id,
        po_id: exact[0].po_id,
        xlsx_sha256: String(exact[0].xlsx_sha256).toLowerCase(),
        state: exact[0].state,
      },
    }
  }

  return { check }
}
