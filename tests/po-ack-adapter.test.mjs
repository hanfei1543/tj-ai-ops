// PO ACK 适配器契约测试（离线）：真实调用形状是
//   POST /rest/v1/rpc/tj_po_ack_ingest  { p_payload: TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1 }
// 以及只读能力探测（PostgREST OpenAPI + tj_po_push_intents 可读）。
// 绝不触网：fetch 全部注入。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPoAckAdapter } from '../scripts/windows/gr-worker/po-ack-adapter.mjs'

const URL = 'https://example.supabase.co'
const CFG = { url: URL, anonKey: 'anon-key', email: 'ack@example.com', password: 'pw', fetchImpl: null }

function fakeFetch(handler) {
  const calls = []
  const fn = async (url, opts = {}) => {
    calls.push({ url: String(url), opts })
    return handler(String(url), opts, calls)
  }
  return { fn, calls }
}
function jsonRes(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }
}
function ackPayload() {
  return { schema: 'TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1', event_id: 'tj.po.queue.done.v1.' + 'a'.repeat(64), po_id: 'PO-123456' }
}
function make(handler, extra = {}) {
  const { fn, calls } = fakeFetch(handler)
  const adapter = createPoAckAdapter({ ...CFG, fetchImpl: fn, ...extra })
  return { adapter, calls }
}
const authOk = (url) => url.includes('/auth/v1/token') ? jsonRes({ access_token: 'tok-1' }) : null

test('send：真实 RPC 路径 + p_payload 包装 + Bearer/apikey，返回单对象', async () => {
  const { adapter, calls } = make((url) => {
    const a = authOk(url); if (a) return a
    return jsonRes({ accepted: true, replayed: false, rejected: false, state: 'accepted', po_id: 'PO-123456', irs_po_number: 'PO26000778' })
  })
  const res = await adapter.send(ackPayload())
  assert.equal(res.accepted, true)
  const rpc = calls.find((c) => c.url.endsWith('/rest/v1/rpc/tj_po_ack_ingest'))
  assert.ok(rpc, 'must POST the real tj_po_ack_ingest RPC')
  assert.equal(rpc.opts.method, 'POST')
  assert.equal(rpc.opts.headers.apikey, 'anon-key')
  assert.equal(rpc.opts.headers.Authorization, 'Bearer tok-1')
  assert.deepEqual(JSON.parse(rpc.opts.body), { p_payload: ackPayload() })
})

test('send：PostgREST 单元素数组归一；多元素/空 body 拒绝', async () => {
  const ok = make((url) => authOk(url) ?? jsonRes([{ accepted: true, rejected: false, state: 'accepted' }])).adapter
  assert.equal((await ok.send(ackPayload())).accepted, true)

  const many = make((url) => authOk(url) ?? jsonRes([{ a: 1 }, { a: 2 }])).adapter
  await assert.rejects(() => many.send(ackPayload()), (e) => e.code === 'PO_ACK_RESPONSE_ARRAY')

  const empty = make((url) => authOk(url) ?? jsonRes('')).adapter
  await assert.rejects(() => empty.send(ackPayload()), (e) => e.code === 'PO_ACK_EMPTY')
})

test('send：401 清 token 并抛 PO_ACK_AUTH；5xx 抛 PO_ACK_HTTP_<status>', async () => {
  const { adapter } = make((url) => {
    const a = authOk(url); if (a) return a
    return jsonRes({ message: 'expired' }, 401)
  })
  await assert.rejects(() => adapter.send(ackPayload()), (e) => e.code === 'PO_ACK_AUTH')

  const { adapter: a500 } = make((url) => {
    const a = authOk(url); if (a) return a
    return jsonRes({ message: 'boom' }, 503)
  })
  await assert.rejects(() => a500.send(ackPayload()), (e) => e.code === 'PO_ACK_HTTP_503')
})

test('send：超时/网络异常 → PO_ACK_TRANSPORT_UNCERTAIN（结果不明，上层转 needs_review）', async () => {
  const timeout = make((url) => {
    const a = authOk(url); if (a) return a
    const e = new Error('aborted'); e.name = 'AbortError'; throw e
  }).adapter
  await assert.rejects(() => timeout.send(ackPayload()), (e) => e.code === 'PO_ACK_TRANSPORT_UNCERTAIN')

  const network = make((url) => {
    const a = authOk(url); if (a) return a
    throw new TypeError('fetch failed')
  }).adapter
  await assert.rejects(() => network.send(ackPayload()), (e) => e.code === 'PO_ACK_TRANSPORT_UNCERTAIN')
})

test('isReady：RPC 存在且 push_intents 可读才 true；缺任一 → false 并列出缺失', async () => {
  const good = make((url) => {
    const a = authOk(url); if (a) return a
    if (url.endsWith('/rest/v1/')) return jsonRes({ paths: { '/rpc/tj_po_ack_ingest': {}, '/tj_po_headers': {} } })
    if (url.includes('/rest/v1/tj_po_push_intents')) return jsonRes([{ id: 'i-1' }])
    return jsonRes({}, 404)
  }).adapter
  assert.deepEqual(await good.probe(), { ok: true, missing: [] })
  assert.equal(await good.isReady(), true)

  const noRpc = make((url) => {
    const a = authOk(url); if (a) return a
    if (url.endsWith('/rest/v1/')) return jsonRes({ paths: { '/tj_po_headers': {} } })
    return jsonRes([{ id: 'i-1' }])
  }).adapter
  const r1 = await noRpc.probe()
  assert.equal(r1.ok, false)
  assert.ok(r1.missing.includes('ack_rpc_missing'))

  const noIntents = make((url) => {
    const a = authOk(url); if (a) return a
    if (url.endsWith('/rest/v1/')) return jsonRes({ paths: { '/rpc/tj_po_ack_ingest': {} } })
    return jsonRes({ message: 'not found' }, 404)
  }).adapter
  const r2 = await noIntents.probe()
  assert.equal(r2.ok, false)
  assert.ok(r2.missing.includes('push_intents_unavailable'))
})

test('isReady：缺凭据 → false（ack_credentials），绝不发任何请求', async () => {
  const { fn, calls } = fakeFetch(() => jsonRes({}))
  const adapter = createPoAckAdapter({ url: URL, anonKey: '', email: '', password: '', fetchImpl: fn })
  const r = await adapter.probe()
  assert.equal(r.ok, false)
  assert.equal(await adapter.isReady(), false)
  assert.deepEqual(r.missing, ['ack_credentials'])
  assert.equal(calls.length, 0)
})
