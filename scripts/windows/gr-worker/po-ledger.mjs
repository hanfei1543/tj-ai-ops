// PO 专用严格持久账本（不改 GR ledger.mjs 契约）。
//
// 为什么不能复用 GR 账本：
//   * GR 账本 appendFileSync 后没有 fsync：断电/崩溃可能丢掉最后一条 save_attempted，
//     重启后同一 SHA 会被重新录入并再次 Save（重复过账）。
//   * GR 账本加载时对坏 JSON 静默 continue：尾部撕裂会被当成「没有这条记录」。
//
// 本账本的最低安全闸：
//   1. 每条记录 seq + prev_hash + hash 链；坏行/乱序/篡改直接 integrity 失败。
//   2. append 写入后 fsync 成功才更新内存；fsync 失败不更新内存并抛 PO_LEDGER_FSYNC。
//   3. 每行同时维护 head 锚文件（count + last_hash）：文件丢失/替换/截断无法伪装成「新账本」。
//   4. record 前重新核对 head 与实际文件；运行中被替换立即阻断。
//
// 限制：head 与账本不是同一原子事务；极端掉电窗口可能让两者不一致——此时一律 integrity
// 失败并转人工（fail-closed），绝不自动修复或猜测。
import { createHash } from 'node:crypto'
import {
  readFileSync,
  writeFileSync,
  existsSync,
  openSync,
  writeSync,
  fsyncSync,
  closeSync,
  renameSync,
  rmSync,
  mkdirSync,
} from 'node:fs'
import path from 'node:path'

export class PoLedgerError extends Error {
  constructor(code, message, detail = {}) {
    super(message)
    this.name = 'PoLedgerError'
    this.code = code
    this.detail = detail
  }
}

const DEFAULT_FS = {
  readFileSync,
  writeFileSync,
  existsSync,
  openSync,
  writeSync,
  fsyncSync,
  closeSync,
  renameSync,
  rmSync,
  mkdirSync,
}

const zeroHash = '0'.repeat(64)
const sha256 = (s) => createHash('sha256').update(s).digest('hex')

/** 稳定序列化（排序 key），保证重算 hash 不受 JSON key 顺序影响。 */
function canonical(obj) {
  const keys = Object.keys(obj).sort()
  const sorted = {}
  for (const k of keys) sorted[k] = obj[k]
  return JSON.stringify(sorted)
}

function lineHash(recordWithoutHash) {
  return sha256(canonical(recordWithoutHash))
}

export function createPoLedger({ file = null, fs = DEFAULT_FS } = {}) {
  const headFile = file ? `${file}.head` : null
  const state = new Map()
  let seq = 0
  let lastHash = zeroHash
  let integrity = { ok: true, reason: null, count: 0, fresh: true }

  function markCorrupted(reason, detail = {}) {
    integrity = { ok: false, reason, count: seq, ...detail }
  }

  function readHead() {
    if (!headFile || !fs.existsSync(headFile)) return null
    try {
      return JSON.parse(fs.readFileSync(headFile, 'utf8'))
    } catch {
      return { __invalid: true }
    }
  }

  function load() {
    state.clear()
    seq = 0
    lastHash = zeroHash
    integrity = { ok: true, reason: null, count: 0, fresh: true }
    if (!file) return integrity

    const fileExists = fs.existsSync(file)
    const head = readHead()
    if (!fileExists) {
      if (head) markCorrupted('ledger_missing')
      return integrity
    }

    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch (e) {
      markCorrupted('ledger_unreadable', { error: e?.message })
      return integrity
    }
    const lines = text.split(/\r?\n/)
    let count = 0
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (!line.trim()) continue
      let rec
      try {
        rec = JSON.parse(line)
      } catch {
        markCorrupted('malformed_line', { line: i + 1 })
        return integrity
      }
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
        markCorrupted('malformed_line', { line: i + 1 })
        return integrity
      }
      const expectedSeq = count + 1
      const prev = count === 0 ? zeroHash : lastHash
      if (rec.seq !== expectedSeq || rec.prev_hash !== prev) {
        markCorrupted('chain_mismatch', { line: i + 1, seq: rec.seq, expectedSeq })
        return integrity
      }
      const { hash, ...rest } = rec
      if (typeof hash !== 'string' || lineHash(rest) !== hash) {
        markCorrupted('hash_mismatch', { line: i + 1 })
        return integrity
      }
      count++
      seq = count
      lastHash = hash
      state.set(String(rec.task_id), { ...rest, hash })
    }

    if (count > 0) {
      if (!head) {
        markCorrupted('head_missing')
        return integrity
      }
      if (head.__invalid || head.count !== count || head.last_hash !== lastHash) {
        markCorrupted('head_mismatch', { head_count: head?.count ?? null, actual_count: count })
        return integrity
      }
    } else if (head && head.count > 0) {
      markCorrupted('head_mismatch', { head_count: head.count, actual_count: 0 })
      return integrity
    }

    integrity = { ok: true, reason: null, count, fresh: count === 0 }
    return integrity
  }

  function writeHead() {
    const tmp = `${headFile}.part-${process.pid}-${Date.now()}`
    const text = JSON.stringify({ count: seq, last_hash: lastHash, updated_at: new Date().toISOString() })
    let fd
    try {
      fd = fs.openSync(tmp, 'w', 0o600)
      fs.writeSync(fd, text)
      fs.fsyncSync(fd)
      fs.closeSync(fd)
      fd = null
      fs.renameSync(tmp, headFile)
    } catch (e) {
      if (fd !== null && fd !== undefined) {
        try { fs.closeSync(fd) } catch {}
      }
      try { fs.rmSync(tmp, { force: true }) } catch {}
      markCorrupted('head_write_failed', { error: e?.message })
      throw new PoLedgerError('PO_LEDGER_HEAD', `head 写入失败（状态不明）：${e?.message || e}`)
    }
  }

  /** record 前确认 head 与实际文件仍与内存一致（防运行中被替换/截断）。 */
  function verifyBeforeWrite() {
    if (!file) {
      if (!integrity.ok) throw new PoLedgerError('PO_LEDGER_CORRUPTED', `账本完整性失败：${integrity.reason}`)
      return
    }
    if (!integrity.ok) {
      throw new PoLedgerError('PO_LEDGER_CORRUPTED', `账本完整性失败：${integrity.reason}`, integrity)
    }
    const fileExists = fs.existsSync(file)
    const head = readHead()
    if (!fileExists) {
      if (seq > 0 || head) {
        markCorrupted('ledger_missing')
        throw new PoLedgerError('PO_LEDGER_CORRUPTED', '账本文件在运行中丢失（状态不明）')
      }
      return
    }
    if (seq === 0) {
      let text = ''
      try { text = fs.readFileSync(file, 'utf8') } catch {}
      if (text.trim() || (head && head.count > 0)) {
        markCorrupted('ledger_replaced')
        throw new PoLedgerError('PO_LEDGER_CORRUPTED', '空账本被外部写入（状态不明）')
      }
      return
    }
    if (!head || head.__invalid || head.count !== seq || head.last_hash !== lastHash) {
      markCorrupted('head_mismatch')
      throw new PoLedgerError('PO_LEDGER_CORRUPTED', 'head 锚与内存状态不符（账本可能被替换/截断）')
    }
    let text
    try {
      text = fs.readFileSync(file, 'utf8')
    } catch (e) {
      markCorrupted('ledger_unreadable', { error: e?.message })
      throw new PoLedgerError('PO_LEDGER_CORRUPTED', `账本读取失败：${e?.message || e}`)
    }
    const lines = text.split(/\r?\n/).filter((l) => l.trim())
    if (lines.length !== seq) {
      markCorrupted('line_count_mismatch', { expected: seq, actual: lines.length })
      throw new PoLedgerError('PO_LEDGER_CORRUPTED', '账本行数与 head 不符（截断/追加）')
    }
    try {
      const last = JSON.parse(lines[lines.length - 1])
      if (last.hash !== lastHash) throw new Error('last hash mismatch')
    } catch {
      markCorrupted('tail_mismatch')
      throw new PoLedgerError('PO_LEDGER_CORRUPTED', '账本尾行与 head 不符')
    }
  }

  function record(entry) {
    if (!entry || !entry.task_id) throw new PoLedgerError('PO_LEDGER_ENTRY', 'record 需要 entry.task_id')
    verifyBeforeWrite()
    const { hash: _h, seq: _s, prev_hash: _p, ...payload } = entry
    const nextSeq = seq + 1
    const recBase = { seq: nextSeq, prev_hash: lastHash, ...payload }
    const hash = lineHash(recBase)
    const rec = { ...recBase, hash }
    const line = `${JSON.stringify(rec)}\n`

    if (file) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      let fd = null
      try {
        fd = fs.openSync(file, 'a', 0o600)
        fs.writeSync(fd, line)
        fs.fsyncSync(fd) // 写成功且 fsync 成功后才允许更新内存
      } catch (e) {
        if (fd !== null) {
          try { fs.closeSync(fd) } catch {}
        }
        markCorrupted('fsync_failed', { error: e?.message })
        throw new PoLedgerError('PO_LEDGER_FSYNC', `账本 append/fsync 失败（不得视为已落盘）：${e?.message || e}`)
      }
      try { fs.closeSync(fd) } catch {}
      seq = nextSeq
      lastHash = hash
      // head 写入失败会把 integrity 标失败并抛错；内存不回滚，但后续 record 会被阻断。
      writeHead()
    } else {
      seq = nextSeq
      lastHash = hash
    }

    const stored = { ...payload, status: payload.status ?? null, terminal: payload.terminal === true, hash }
    state.set(String(payload.task_id), stored)
    return stored
  }

  function get(taskId) {
    return state.get(String(taskId)) ?? null
  }

  if (file) load()

  return {
    load,
    get,
    record,
    integrity: () => ({ ...integrity }),
    _state: state,
  }
}
