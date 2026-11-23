// PO 专用严格持久账本：
//   * append 后 fsync 成功才更新内存；fsync 失败 = 状态不明（禁止把 save_attempted 当已落盘）。
//   * 每行带 seq + prev_hash + hash 链；tail 撕裂/非法 JSON 不得静默跳过。
//   * head 锚文件记录 count/last_hash：整文件丢失/替换/截断 → integrity 失败并阻断。
//   * 不改 GR ledger.mjs 契约（GR 仍用原实现）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs'
import realFs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createPoLedger, PoLedgerError } from '../scripts/windows/gr-worker/po-ledger.mjs'

function tmpFile(name = 'po-ledger.jsonl') {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'po-ledger-'))
  return { dir, file: path.join(dir, name), head: path.join(dir, `${name}.head`) }
}

const entry = (over = {}) => ({ task_id: 'po:PO-123456', payload_sha256: 'a'.repeat(64), phase: 'delivery', status: 'received', terminal: false, ...over })

test('po-ledger：append 后 fsync 才更新内存；重新加载得到最新状态与合法 hash 链/head', () => {
  const { file, head } = tmpFile()
  const ledger = createPoLedger({ file })
  ledger.record(entry())
  assert.equal(ledger.get('po:PO-123456').status, 'received')
  ledger.record(entry({ phase: 'save_intent', status: 'save_attempted' }))
  assert.equal(ledger.get('po:PO-123456').status, 'save_attempted')
  assert.equal(existsSync(head), true)

  const lines = readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
  assert.equal(lines.length, 2)
  assert.equal(lines[0].seq, 1)
  assert.equal(lines[1].seq, 2)
  assert.equal(lines[1].prev_hash, lines[0].hash)
  assert.match(lines[0].hash, /^[0-9a-f]{64}$/)
  const headDoc = JSON.parse(readFileSync(head, 'utf8'))
  assert.equal(headDoc.count, 2)
  assert.equal(headDoc.last_hash, lines[1].hash)

  const reloaded = createPoLedger({ file })
  assert.equal(reloaded.integrity().ok, true)
  assert.equal(reloaded.get('po:PO-123456').status, 'save_attempted')
})

test('po-ledger：fsync 失败 → record 抛错且内存不更新（不得把 save_intent 当已落盘）', () => {
  const { file } = tmpFile()
  let fsyncCalls = 0
  const failingFs = {
    ...realFs,
    openSync: (...a) => realFs.openSync(...a),
    writeSync: (...a) => realFs.writeSync(...a),
    closeSync: (...a) => realFs.closeSync(...a),
    fsyncSync: (fd) => {
      fsyncCalls++
      const e = new Error('EIO fsync failed')
      e.code = 'EIO'
      throw e
    },
  }
  const ledger = createPoLedger({ file, fs: failingFs })
  assert.throws(() => ledger.record(entry()), (e) => e.code === 'PO_LEDGER_FSYNC')
  assert.equal(fsyncCalls > 0, true)
  assert.equal(ledger.get('po:PO-123456'), null)
})

test('po-ledger：尾行 JSON 撕裂/非法 → integrity 失败，record 阻断（不静默跳过）', () => {
  const { file } = tmpFile()
  const ledger = createPoLedger({ file })
  ledger.record(entry())
  realFs.appendFileSync(file, '{"task_id":"po:PO-999999","broken":')
  const reloaded = createPoLedger({ file })
  const integrity = reloaded.integrity()
  assert.equal(integrity.ok, false)
  assert.equal(integrity.reason, 'malformed_line')
  assert.throws(() => reloaded.record(entry()), (e) => e.code === 'PO_LEDGER_CORRUPTED')
})

test('po-ledger：head 丢失 / count 不符 / 文件缺失 → integrity 失败并阻断', () => {
  // head 丢失
  const a = tmpFile()
  const la = createPoLedger({ file: a.file })
  la.record(entry())
  rmSync(a.head)
  assert.equal(createPoLedger({ file: a.file }).integrity().ok, false)

  // head 与行数不符（尾行被截断/替换）
  const b = tmpFile()
  const lb = createPoLedger({ file: b.file })
  lb.record(entry())
  lb.record(entry({ status: 'committed' }))
  const lines = readFileSync(b.file, 'utf8').split(/\r?\n/).filter(Boolean)
  writeFileSync(b.file, lines.slice(0, 1).join('\n') + '\n')
  const ib = createPoLedger({ file: b.file }).integrity()
  assert.equal(ib.ok, false)
  assert.equal(ib.reason, 'head_mismatch')

  // 账本文件丢失但 head 还在
  const c = tmpFile()
  const lc = createPoLedger({ file: c.file })
  lc.record(entry())
  rmSync(c.file)
  const ic = createPoLedger({ file: c.file }).integrity()
  assert.equal(ic.ok, false)
  assert.equal(ic.reason, 'ledger_missing')
})

test('po-ledger：加载后文件被替换 → 下一次 record 前检测到并阻断（不覆盖证据）', () => {
  const { file } = tmpFile()
  const ledger = createPoLedger({ file })
  ledger.record(entry())
  writeFileSync(file, '{"task_id":"po:PO-123456","payload_sha256":"b","status":"verified","terminal":true,"seq":1,"prev_hash":"","hash":"deadbeef"}\n')
  assert.throws(() => ledger.record(entry({ status: 'save_attempted' })), (e) => e.code === 'PO_LEDGER_CORRUPTED')
  assert.equal(ledger.integrity().ok, false)
})

test('po-ledger：可选 file=null 仅内存（不写盘），但生产必须传 file', () => {
  const ledger = createPoLedger({})
  ledger.record(entry())
  assert.equal(ledger.get('po:PO-123456').status, 'received')
  assert.equal(ledger.integrity().ok, true)
})

test('PoLedgerError：带 code 便于 worker/runtime 分类', () => {
  const e = new PoLedgerError('PO_LEDGER_CORRUPTED', 'x')
  assert.equal(e.name, 'PoLedgerError')
  assert.equal(e.code, 'PO_LEDGER_CORRUPTED')
})
