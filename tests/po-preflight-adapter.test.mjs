// PO 保存前只读预检：本单 delivered push_intent + 精确 xlsx_sha256。
// 绝不以「表可读」代替「本单已投递且字节哈希一致」。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPoPreflightAdapter } from '../scripts/windows/gr-worker/po-preflight-adapter.mjs'

const SHA = 'a'.repeat(64)
const ITEM = { po_id: 'PO-123456', xlsx_sha256: SHA }

function adapter(fetchImpl) {
  return createPoPreflightAdapter({
    url: 'https://example.supabase.co',
    anonKey: 'anon',
    email: 'worker@example.com',
    password: 'secret',
    fetchImpl,
    timeoutMs: 1000,
  })
}

function fakeFetch(rows, { status = 200, authStatus = 200 } = {}) {
  const calls = []
  const impl = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body })
    if (String(url).includes('/auth/v1/token')) {
      return {
        ok: authStatus === 200,
        status: authStatus,
        text: async () => JSON.stringify(authStatus === 200 ? { access_token: 'jwt' } : { error: 'bad' }),
      }
    }
    return {
      ok: status === 200,
      status,
      text: async () => JSON.stringify(rows),
    }
  }
  return { impl, calls }
}

test('preflight：本单 delivered + 精确 xlsx_sha256 → ok，且只发 GET（只读）', async () => {
  const { impl, calls } = fakeFetch([{ id: 'i1', po_id: ITEM.po_id, xlsx_sha256: SHA.toUpperCase(), state: 'delivered' }])
  const r = await adapter(impl).check(ITEM)
  assert.equal(r.ok, true)
  assert.equal(r.intent.id, 'i1')
  const query = calls.find((c) => c.url.includes('tj_po_push_intents'))
  assert.equal(query.method, 'GET')
  assert.match(query.url, /po_id=eq\.PO-123456/)
  assert.match(query.url, /select=id,po_id,xlsx_sha256,state/)
  assert.match(query.url, /limit=5/)
})

test('preflight：无本单意图 → PO_PUSH_INTENT_MISSING（禁止录入/Save 的等待态）', async () => {
  const { impl } = fakeFetch([])
  const r = await adapter(impl).check(ITEM)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'PO_PUSH_INTENT_MISSING')
})

test('preflight：本单意图未 delivered → PO_PUSH_INTENT_NOT_DELIVERED', async () => {
  const { impl } = fakeFetch([{ id: 'i1', po_id: ITEM.po_id, xlsx_sha256: SHA, state: 'dispatch_started' }])
  const r = await adapter(impl).check(ITEM)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'PO_PUSH_INTENT_NOT_DELIVERED')
})

test('preflight：delivered 但 xlsx_sha256 不符/缺失 → PO_PUSH_INTENT_SHA_MISMATCH', async () => {
  for (const sha of ['b'.repeat(64), null, '', 'not-hex']) {
    const { impl } = fakeFetch([{ id: 'i1', po_id: ITEM.po_id, xlsx_sha256: sha, state: 'delivered' }])
    const r = await adapter(impl).check(ITEM)
    assert.equal(r.ok, false, `sha=${sha} 必须拒绝`)
    assert.equal(r.code, 'PO_PUSH_INTENT_SHA_MISMATCH')
  }
})

test('preflight：多条 delivered 意图 → 歧义拒绝（不挑一条猜）', async () => {
  const { impl } = fakeFetch([
    { id: 'i1', po_id: ITEM.po_id, xlsx_sha256: SHA, state: 'delivered' },
    { id: 'i2', po_id: ITEM.po_id, xlsx_sha256: SHA, state: 'delivered' },
  ])
  const r = await adapter(impl).check(ITEM)
  assert.equal(r.ok, false)
  assert.equal(r.code, 'PO_PUSH_INTENT_AMBIGUOUS')
})

test('preflight：401/HTTP 错误 → 明确错误码，不当作 ok', async () => {
  const auth = adapter(fakeFetch([], { authStatus: 401 }).impl)
  assert.equal((await auth.check(ITEM)).code, 'PO_PREFLIGHT_AUTH')

  const http = adapter(fakeFetch([], { status: 500 }).impl)
  assert.equal((await http.check(ITEM)).code, 'PO_PREFLIGHT_HTTP')
})

test('preflight：条目缺 po_id / 非 64hex sha → PO_PREFLIGHT_INVALID（不发请求）', async () => {
  let called = 0
  const impl = async () => { called++; return { ok: true, status: 200, text: async () => '[]' } }
  const a = adapter(impl)
  assert.equal((await a.check({ po_id: '', xlsx_sha256: SHA })).code, 'PO_PREFLIGHT_INVALID')
  assert.equal((await a.check({ po_id: ITEM.po_id, xlsx_sha256: 'x' })).code, 'PO_PREFLIGHT_INVALID')
  assert.equal(called, 0)
})
