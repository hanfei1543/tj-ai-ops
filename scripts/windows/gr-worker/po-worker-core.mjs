// PO 队列条目纯逻辑 —— 不读写文件/网络/数据库，import 无副作用。
//
// 为什么与 GR worker-core 分开：
//   * GR 的任务来自 tj_preview.tj_gr_tasks（task_id / receipt_event_id / payload_sha256），
//     回执走 tj_gr_task_result。
//   * PO 的任务来自 VPS 推送器写进 Windows PO Queue 的 **真实 XLSX 文件**（7 列 PO_Lines），
//     Website 回执走 public.tj_po_ack_ingest(p_payload jsonb)（Stage24/25 契约）。
//     两者对象不同（采购单 vs 收货事件），绝不能互相包装，也不存在 PO 的 GR task_id。
//
// PO 侧的服务端契约（真实存在，非本模块发明）：
//   * 投递：scripts/lib/po-push-core.mjs -> bridge write -> <po_id>.xlsx
//   * 保存后回查：bridge sql post_readback_po -> POH_DocNo / POD_* 明细
//   * ACK：POST /rest/v1/rpc/tj_po_ack_ingest，body { p_payload: TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1 }
// 本模块只做「从真实文件/真实回执推导并校验」，不发明任何服务端 RPC。
import { createHash } from 'node:crypto'

export const PO_ITEM_SCHEMA = 'tj.po.queue.xlsx.v1'

// 永久保护：历史成功/已验收单据绝不重做（用户明确要求的底线）。
//   PO-000011 -> PO26000778、PO-000028 -> PO26000785（历史成功）
//   PO26000784 / GN26007060（第一张真实 GRN，绝不重收）
//   PO-000005 / PO-900003 / PO-878329 / PO-988881（Stage25 历史/隔离保护）
export const PO_PROTECTED_IDS = Object.freeze([
  'PO-000005',
  'PO-000011',
  'PO-000028',
  'PO-900003',
  'PO-878329',
  'PO-988881',
  'PO26000778',
  'PO26000785',
  'PO26000784',
  'GN26007060',
])

export class PoWorkerError extends Error {
  constructor(code, message, detail = {}) {
    super(message)
    this.name = 'PoWorkerError'
    this.code = code
    this.detail = detail
  }
}

const fail = (code, message, detail) => {
  throw new PoWorkerError(code, message, detail)
}

const DECIMAL_RE = /^\d+(\.\d+)?$/
const SHA_RE = /^[0-9a-f]{64}$/i
const PO_ID_RE = /^PO-\d{6}$/
const IRS_PO_RE = /^PO\d{8}$/

export const sha256Hex = (s) => createHash('sha256').update(String(s)).digest('hex')

// 真实动作授权：能力就绪不等于授权。只有入口显式 TJ_PO_ALLOW_REAL=true 才放行。
// 只认字面量字符串 'true'（'TRUE'/'1'/布尔 true 一律不放行），避免配置误写造成真实录入。
export function isPoRealAuthorized(env) {
  return env?.TJ_PO_ALLOW_REAL === 'true'
}

/** 十进制字符串（不经过 Number 往返，保留价格精度与前导零数量的原意） */
export function isDecimalString(v) {
  return typeof v === 'string' && DECIMAL_RE.test(v)
}

/**
 * Stage25 Windows ACK 的确定性事件 ID：
 *   'tj.po.queue.done.v1.' + sha256('TJ_QUEUE_DONE_V1|' + po_id + '|' + SHA_UPPER + '|' + irs_po_no)
 * 与 Stage25_PO_ACK_Worker_V1.ps1 的 EventId() 逐字节一致（自检向量已固化在测试里）。
 */
export function poQueueDoneEventId(poId, sourceSha256, irsPoNo) {
  const h = sha256Hex(
    `TJ_QUEUE_DONE_V1|${String(poId)}|${String(sourceSha256).toUpperCase()}|${String(irsPoNo)}`,
  )
  return `tj.po.queue.done.v1.${h}`
}

/**
 * 校验并归一化一条 PO 队列条目（由 po-queue-reader 从真实 XLSX 生成）。
 * 任何缺失/格式不符/历史保护单 → 抛 PoWorkerError（绝不进入 PAD 录入或保存）。
 * @param {object} item
 * @returns {object} 归一化条目（task_id 是本 worker 的本地账本键，不是服务端任务）
 */
export function validatePoItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    fail('PO_WORKER_INVALID', 'PO 队列条目不是对象')
  }
  if (item.schema !== PO_ITEM_SCHEMA) {
    fail('PO_WORKER_INVALID', `条目 schema=${item.schema} 非 ${PO_ITEM_SCHEMA}`)
  }
  const poId = String(item.po_id ?? '')
  if (!PO_ID_RE.test(poId)) {
    fail('PO_WORKER_PO_ID', `po_id=${poId || '(空)'} 非 PO-######（Website PO 单号）`)
  }
  if (PO_PROTECTED_IDS.includes(poId)) {
    fail('PO_WORKER_PROTECTED', `po_id=${poId} 是受保护历史单据，绝不重做`)
  }
  const sha = String(item.xlsx_sha256 ?? '')
  if (!SHA_RE.test(sha)) fail('PO_WORKER_SHA', 'xlsx_sha256 不是 64 位 hex')
  const supplierCode = String(item.supplier_code ?? '').trim()
  if (!supplierCode) fail('PO_WORKER_SUPPLIER', '缺少 supplier_code')
  const supplierName = String(item.supplier_name ?? '').trim()
  if (!Array.isArray(item.lines) || item.lines.length === 0) {
    fail('PO_WORKER_LINES', 'PO_Lines 明细为空')
  }
  const seenLineNo = new Set()
  const lines = item.lines.map((l, i) => {
    if (!l || typeof l !== 'object') fail('PO_WORKER_LINE', `第 ${i + 1} 行不是对象`)
    const lineNo = Number(l.line_no)
    if (!Number.isInteger(lineNo) || lineNo <= 0) fail('PO_WORKER_LINE', `第 ${i + 1} 行 line_no 非法`)
    if (seenLineNo.has(lineNo)) fail('PO_WORKER_LINE', `line_no=${lineNo} 重复`)
    seenLineNo.add(lineNo)
    const itemCode = String(l.item_code ?? '')
    if (!itemCode.trim()) fail('PO_WORKER_LINE', `第 ${lineNo} 行缺少 item_code`)
    if (typeof l.uom !== 'string' || !l.uom.trim()) fail('PO_WORKER_LINE', `第 ${lineNo} 行缺少 uom`)
    if (!isDecimalString(l.qty)) fail('PO_WORKER_LINE', `第 ${lineNo} 行 qty 非十进制字符串：${String(l.qty)}`)
    if (!isDecimalString(l.unit_price)) {
      fail('PO_WORKER_LINE', `第 ${lineNo} 行 unit_price 非十进制字符串：${String(l.unit_price)}`)
    }
    if (Number(l.qty) <= 0) fail('PO_WORKER_LINE', `第 ${lineNo} 行 qty 必须大于 0`)
    return {
      line_no: lineNo,
      item_code: itemCode,
      description: l.description == null ? null : String(l.description),
      uom: l.uom,
      qty: l.qty,
      unit_price: String(l.unit_price),
    }
  })
  return {
    schema: PO_ITEM_SCHEMA,
    task_id: `po:${poId}`,
    po_id: poId,
    file_name: item.file_name == null ? null : String(item.file_name),
    xlsx_sha256: sha.toLowerCase(),
    supplier_code: supplierCode,
    supplier_name: supplierName || null,
    lines,
  }
}

/**
 * 构造 Website ACK 负载（Stage23 TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1 逐字沿用）。
 * 只接受真实 SQL 回查得到的 IRS PO 号（PO########）；绝不猜测。
 * @param {object} item 原始/归一化条目
 * @param {{ irsPoNo: string }} opts
 */
export function buildPoAckPayload(item, { irsPoNo } = {}) {
  const v = validatePoItem(item)
  const irs = String(irsPoNo ?? '').trim()
  if (!IRS_PO_RE.test(irs)) {
    fail('PO_WORKER_ACK_IRS', `irs_po_no=${irs || '(空)'} 非 PO########，拒绝构造 ACK`)
  }
  const shaUpper = v.xlsx_sha256.toUpperCase()
  // verification 字段沿用 Stage23 outbox schema 的契约值（服务端不区分人工/自动来源）。
  // 本 worker 的实际核对证据是 SQL post_readback_po 的逐行回查，不是人工点击；
  // 审计时以 tj_po_ack_receipts.evidence 与回查记录为准，绝不据此声称「人工已核对」。
  return {
    schema: 'TJ_WINDOWS_PO_QUEUE_DONE_ACK_V1',
    event_id: poQueueDoneEventId(v.po_id, shaUpper, irs),
    business_po_id: v.po_id,
    po_id: v.po_id,
    source_sha256: shaUpper,
    irs_po_number: irs,
    verification: 'MANUAL_POSTSAVE_VERIFIED',
    queue_done_ack: true,
    queue_done_sha256: shaUpper,
    queue_folder: 'Done',
    ledger_state: 'SAVED_VERIFIED_QUEUE_DONE',
    callback_state: 'OUTBOX_NOT_SENT',
  }
}

/**
 * 构造 mapping 回写 ACK 负载（po_mapping_ack）：把 SQL 回查拿到的 IRS PO 号写回
 * tj_preview.tj_gr_po_mappings，使网站 receipt_release 不再卡 waiting_mapping、GR 能接上。
 * 只接受真实 SQL 回查得到的 IRS PO 号（PO########）；绝不猜测。
 * evidence.checked_by/checked_at 是回写来源与时间的证据（不是布尔标志），服务端照 mapping_set 契约校验。
 * @param {object} item 原始/归一化条目
 * @param {{ irsPoNo: string }} opts
 */
export function buildPoMappingAckPayload(item, { irsPoNo } = {}) {
  const v = validatePoItem(item)
  const irs = String(irsPoNo ?? '').trim()
  if (!IRS_PO_RE.test(irs)) {
    fail('PO_WORKER_MAPPING_IRS', `irs_po_no=${irs || '(空)'} 非 PO########，拒绝构造 mapping ACK`)
  }
  return {
    po_id: v.po_id,
    irs_po_no: irs,
    evidence: {
      checked_by: 'tj-worker-sql-readback',
      checked_at: new Date().toISOString(),
      source: 'post_readback_po',
      po_ref: v.po_id,
      xlsx_sha256: v.xlsx_sha256,
    },
  }
}

/**
 * 十进制字符串归一（仅用于等值比较）：'12.60' -> '12.6'，'007' -> '7'。
 * 非法值返回 null（调用方必须按不符处理，绝不 Number 往返）。
 */
export function normalizeDecimalString(v) {
  if (typeof v !== 'string' || !DECIMAL_RE.test(v)) return null
  const [rawInt, rawFrac = ''] = v.split('.')
  const intPart = rawInt.replace(/^0+(?=\d)/, '') || '0'
  const frac = rawFrac.replace(/0+$/, '')
  return frac ? `${intPart}.${frac}` : intPart
}

/**
 * 完整核对：PAD 未保存录入的草稿 vs 队列条目的逐行镜像。
 * 任何一行/字段不一致 → 绝不进入 Save Intent（可安全重试，因为尚未保存）。
 * @returns {{ok:boolean, mismatches:Array<object>}}
 */
export function reconcilePoDraft(item, draft) {
  const v = validatePoItem(item)
  const d = draft ?? {}
  const mismatches = []
  if (String(d.po_id ?? '') !== v.po_id) mismatches.push({ field: 'po_id', expected: v.po_id, actual: d.po_id ?? null })
  if (String(d.supplier_code ?? '').trim() !== v.supplier_code) {
    mismatches.push({ field: 'supplier_code', expected: v.supplier_code, actual: d.supplier_code ?? null })
  }
  const draftLines = Array.isArray(d.lines) ? d.lines : []
  if (draftLines.length !== v.lines.length) {
    mismatches.push({ field: 'line_count', expected: v.lines.length, actual: draftLines.length })
  }
  const byLineNo = new Map()
  for (const dl of draftLines) byLineNo.set(Number(dl?.line_no), dl)
  for (const exp of v.lines) {
    const got = byLineNo.get(exp.line_no)
    if (!got) {
      mismatches.push({ line_no: exp.line_no, field: 'line', reason: 'draft 缺少该行' })
      continue
    }
    if (String(got.item_code ?? '') !== exp.item_code) {
      mismatches.push({ line_no: exp.line_no, field: 'item_code', expected: exp.item_code, actual: got.item_code ?? null })
    }
    if (String(got.uom ?? '') !== exp.uom) {
      mismatches.push({ line_no: exp.line_no, field: 'uom', expected: exp.uom, actual: got.uom ?? null })
    }
    if (normalizeDecimalString(String(got.qty ?? '')) !== normalizeDecimalString(exp.qty)) {
      mismatches.push({ line_no: exp.line_no, field: 'qty', expected: exp.qty, actual: got.qty ?? null })
    }
    if (normalizeDecimalString(String(got.unit_price ?? '')) !== normalizeDecimalString(exp.unit_price)) {
      mismatches.push({ line_no: exp.line_no, field: 'unit_price', expected: exp.unit_price, actual: got.unit_price ?? null })
    }
  }
  return { ok: mismatches.length === 0, mismatches }
}

function isReceiptObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/**
 * PAD 提交回执的唯一合法形态（与 PAD/bridge 侧统一协议）：
 *   { outcome:'submitted_unverified', confirmation_clicked:true,
 *     po_id, supplier_code, xlsx_sha256, draft_id }
 * 语义边界：只证明「已点击 Save+Yes，且回执身份属于本单本次草稿」，
 * **不证明** IRS 已过账，也不产生 saved=true；它只能开门进入独立 SQL 回查。
 * 旧 {saved:false, confirm_clicked:true}（无 outcome/身份）绝不自动提升。
 */
export const PO_COMMIT_OUTCOME = Object.freeze({
  SAVED: 'saved',
  SUBMITTED_UNVERIFIED: 'submitted_unverified',
})

/**
 * 校验 PAD 的 Save 结果，fail-closed：
 *   * {saved:true}（旧兼容路径）→ outcome='saved'；若回执同时给出身份字段，必须与本单一致。
 *     兼容不等于免检：saved 之后仍必须经独立 SQL 回查才能 ACK。
 *   * 只有完整提交回执才返回 outcome='submitted_unverified'：
 *     outcome/confirmation_clicked 严格字面量。po_id / supplier_code / xlsx_sha256（64 hex，
 *     大小写归一）/ draft_id 全部必须与当前条目和当前 draft 严格一致；draft.draft_id 必须存在且非空。
 *   * 其余（缺字段、字符串 "true"、串单、串草稿、自相矛盾）一律抛错 → worker 转 needs_review。
 * @returns {{outcome:'saved'|'submitted_unverified'}}
 */
export function verifyPoCommitReceipt(receipt, item, draft) {
  const v = validatePoItem(item)
  if (!isReceiptObject(receipt)) fail('PO_COMMIT_RECEIPT_INVALID', 'Save 回执为空/非对象')

  if (receipt.saved === true) {
    if (receipt.outcome != null && receipt.outcome !== PO_COMMIT_OUTCOME.SAVED) {
      fail('PO_COMMIT_RECEIPT_INVALID', `saved:true 与 outcome=${String(receipt.outcome)} 自相矛盾`)
    }
    // 兼容路径：带上身份字段时必须一致（缺失不算，历史 PAD 不回显身份）。
    if (receipt.po_id != null && String(receipt.po_id).trim() !== v.po_id) {
      fail('PO_COMMIT_RECEIPT_IDENTITY', `saved:true 回执 po_id=${String(receipt.po_id)} 与条目 ${v.po_id} 不符`)
    }
    if (receipt.supplier_code != null && String(receipt.supplier_code).trim() !== v.supplier_code) {
      fail('PO_COMMIT_RECEIPT_IDENTITY', 'saved:true 回执 supplier_code 与条目不符')
    }
    if (receipt.xlsx_sha256 != null) {
      const sha = String(receipt.xlsx_sha256).trim()
      if (!SHA_RE.test(sha) || sha.toLowerCase() !== v.xlsx_sha256) {
        fail('PO_COMMIT_RECEIPT_IDENTITY', 'saved:true 回执 xlsx_sha256 与条目不符')
      }
    }
    return { outcome: PO_COMMIT_OUTCOME.SAVED }
  }
  if (receipt.saved !== undefined && receipt.saved !== false) {
    fail('PO_COMMIT_RECEIPT_INVALID', `saved=${JSON.stringify(receipt.saved)} 非 boolean，拒绝`)
  }

  if (receipt.outcome !== PO_COMMIT_OUTCOME.SUBMITTED_UNVERIFIED) {
    fail('PO_COMMIT_RECEIPT_INVALID', `outcome=${String(receipt.outcome ?? '(空)')} 不是提交回执（旧点击证据不得提升）`)
  }
  if (receipt.confirmation_clicked !== true) {
    fail('PO_COMMIT_RECEIPT_UNCONFIRMED', `confirmation_clicked=${JSON.stringify(receipt.confirmation_clicked)} 非 boolean true`)
  }

  const receiptPoId = String(receipt.po_id ?? '').trim()
  if (receiptPoId !== v.po_id) {
    fail('PO_COMMIT_RECEIPT_IDENTITY', `回执 po_id=${receiptPoId || '(空)'} 与当前条目 ${v.po_id} 不符`, {
      field: 'po_id',
      expected: v.po_id,
      actual: receiptPoId || null,
    })
  }
  const receiptSupplier = String(receipt.supplier_code ?? '').trim()
  if (receiptSupplier !== v.supplier_code) {
    fail('PO_COMMIT_RECEIPT_IDENTITY', `回执 supplier_code=${receiptSupplier || '(空)'} 与当前条目 ${v.supplier_code} 不符`, {
      field: 'supplier_code',
      expected: v.supplier_code,
      actual: receiptSupplier || null,
    })
  }
  const receiptSha = String(receipt.xlsx_sha256 ?? '').trim()
  if (!SHA_RE.test(receiptSha) || receiptSha.toLowerCase() !== v.xlsx_sha256) {
    fail('PO_COMMIT_RECEIPT_IDENTITY', `回执 xlsx_sha256=${receiptSha || '(空)'} 与当前文件 ${v.xlsx_sha256} 不符`, {
      field: 'xlsx_sha256',
      expected: v.xlsx_sha256,
      actual: receiptSha || null,
    })
  }
  // draft_id 是本次草稿的唯一绑定：draft 必须提供非空 draft_id，且与回执严格相等。
  const draftId = typeof draft?.draft_id === 'string' ? draft.draft_id.trim() : ''
  if (!draftId) {
    fail('PO_COMMIT_RECEIPT_IDENTITY', '当前草稿没有非空 draft_id，提交回执无法绑定到本次草稿', {
      field: 'draft_id',
      expected: null,
      actual: null,
    })
  }
  const receiptDraftId = receipt.draft_id == null ? '' : String(receipt.draft_id).trim()
  if (receiptDraftId !== draftId) {
    fail('PO_COMMIT_RECEIPT_IDENTITY', `回执 draft_id=${receiptDraftId || '(空)'} 与当前草稿 ${draftId} 不符`, {
      field: 'draft_id',
      expected: draftId,
      actual: receiptDraftId || null,
    })
  }
  return { outcome: PO_COMMIT_OUTCOME.SUBMITTED_UNVERIFIED }
}

/**
 * 校验独立回查证据（bridge sql post_readback_po 映射结果），fail-closed：
 *   * bridge_ok 必须是 JSON boolean true（"true"/"yes" 一律不过）。
 *   * IRS PO 号必须 PO######## 且 doc_nos 恰好一个（跨单结果直接拒绝）。
 *   * po_ref / supplier_code 必须与队列条目一致。
 *   * 明细必须与期望 **多重集** 完全一致（数量、单价按十进制等值），
 *     缺行/多行/重复/任何字段为 null 都拒绝 —— 绝不回填期望输入。
 * 不通过 → 抛错，worker 绝不据此构造 ACK。
 */
export function verifyPoReadBackEvidence(evidence, item) {
  const v = validatePoItem(item)
  if (!isReceiptObject(evidence)) fail('PO_READBACK_EMPTY', '回查证据为空/非对象')
  if (evidence.bridge_ok !== true) fail('PO_READBACK_BRIDGE', 'bridge_ok 非 boolean true')
  const irs = String(evidence.irs_po_no ?? '').trim()
  if (!IRS_PO_RE.test(irs)) fail('PO_READBACK_DOC', `irs_po_no=${irs || '(空)'} 非 PO########`)
  // po_ref / doc_nos 必须是 SQL 证据本身，缺失或空值不得当作「未检查」跳过。
  const evPoRef = String(evidence.po_ref ?? '').trim()
  if (!evPoRef) fail('PO_READBACK_PO_REF', '回查证据缺少 po_ref（不得用队列输入冒充）')
  if (evPoRef !== v.po_id) {
    fail('PO_READBACK_PO_REF', `回查 po_ref=${evPoRef} 与队列条目 ${v.po_id} 不符`)
  }
  if (!Array.isArray(evidence.doc_nos)) fail('PO_READBACK_DOC', '回查证据缺少 doc_nos 数组')
  const docNos = evidence.doc_nos.map((x) => String(x).trim())
  if (docNos.length !== 1 || docNos[0] !== irs) {
    fail('PO_READBACK_DOC', `回查命中多张/不一致单据：${JSON.stringify(docNos)}`)
  }
  if (String(evidence.supplier_code ?? '').trim() !== v.supplier_code) {
    fail('PO_READBACK_SUPPLIER', `回查 supplier_code=${evidence.supplier_code ?? '(空)'} 与条目 ${v.supplier_code} 不符`)
  }
  const rows = Array.isArray(evidence.lines) ? evidence.lines : []
  // 每行必须自带 SQL header 字段，并与唯一 doc / po_ref / acct 一致；缺字段不能回填。
  for (const [i, l] of rows.entries()) {
    const docNo = String(l?.doc_no ?? '').trim()
    const poRef = String(l?.po_ref ?? '').trim()
    const acct = String(l?.acct_code ?? '').trim()
    if (!docNo || !poRef || !acct) {
      fail('PO_READBACK_HEADER', `回查第 ${i + 1} 行缺 doc_no/po_ref/acct_code（不得回填）`)
    }
    if (docNo !== irs || poRef !== v.po_id || acct !== v.supplier_code) {
      fail(
        'PO_READBACK_HEADER',
        `回查第 ${i + 1} 行 header 与唯一单据不一致（doc_no=${docNo} po_ref=${poRef} acct=${acct}）`,
      )
    }
  }
  // JSON tuple 多重集：字段内出现 '|' 也不会与旧的分隔符拼接发生碰撞。
  const tuple = (l) => {
    const qty = normalizeDecimalString(String(l?.qty ?? ''))
    const price = normalizeDecimalString(String(l?.unit_price ?? ''))
    if (!l?.item_code || !l?.uom || qty == null || price == null) return null
    return [String(l.item_code), String(l.uom), qty, price]
  }
  const serialize = (t) => JSON.stringify(t)
  const expectedTuples = v.lines.map(tuple)
  const actualTuples = rows.map(tuple)
  if (expectedTuples.some((x) => x == null) || actualTuples.some((x) => x == null)) {
    fail('PO_READBACK_LINES', '回查明细存在缺字段（item_code/uom/qty/unit_price）')
  }
  const expected = expectedTuples.map(serialize).sort()
  const actual = actualTuples.map(serialize).sort()
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    fail('PO_READBACK_LINES', `回查明细与 PO_Lines 不一致（期望 ${expected.length} 行，实际 ${actual.length} 行）`, {
      expected,
      actual,
    })
  }
  return evidence
}

/**
 * 把队列条目转成 pad-adapter.readBackPo 需要的 task 形状。
 * 只用真实字段（po_id 作为 IRS PO 引用，supplier_code 来自 XLSX），不补造事件快照。
 */
export function poItemToReadbackTask(item) {
  const v = validatePoItem(item)
  return {
    mapping: { po_ref: v.po_id, supplier_code: v.supplier_code },
    approved_event_snapshot: { supplier_code: v.supplier_code },
    scope: {
      lines: v.lines.map((l) => ({
        line_id: null,
        line_no: l.line_no,
        item_code: l.item_code,
        description: l.description,
        uom: l.uom,
        qty: l.qty,
        unit_price: l.unit_price,
      })),
    },
  }
}

/**
 * 校验 Website ACK 回执（tj_po_ack_ingest 返回值），fail-closed：
 *   * PostgREST 可能把标量返回包成单元素数组 → 只接受恰好 1 条。
 *   * 必须带明确 rejected===false（缺失即拒），且 accepted/replayed 二选一。
 *   * state 必须是 accepted；po_id / irs_po_number 必须与本次 ACK 身份一致。
 *   * rejected===true 是业务拒绝（HTTP 200），透传 code 由 worker 转 needs_review。
 * @returns {{rejected:boolean, code?:string, state?:string, replayed?:boolean}}
 */
export function verifyPoAckReceipt(res, item, ack) {
  const v = validatePoItem(item)
  let r = res
  if (Array.isArray(r)) {
    if (r.length !== 1) fail('PO_ACK_RESPONSE_ARRAY', `ACK 响应数组长度 ${r.length} != 1，无法判定`)
    r = r[0]
  }
  if (!isReceiptObject(r)) fail('PO_ACK_EMPTY', 'ACK 响应为空/非对象')
  if (r.rejected === true) {
    return { rejected: true, code: String(r.code ?? 'PO_ACK_REJECTED'), state: String(r.state ?? '') }
  }
  if (r.rejected !== false) {
    fail('PO_ACK_EMPTY', 'ACK 响应缺少明确 rejected===false（不得把缺失当成功）')
  }
  if (r.accepted === true && r.replayed === true) {
    fail('PO_ACK_AMBIGUOUS', 'ACK 响应同时 accepted 与 replayed，状态不明')
  }
  if (r.accepted !== true && r.replayed !== true) {
    fail('PO_ACK_EMPTY', 'ACK 响应既未 accepted 也未 replayed')
  }
  if (r.state !== 'accepted') {
    fail('PO_ACK_STATE', `ACK 状态=${r.state ?? '(空)'} 非 accepted`)
  }
  const expectedIrs = String(ack?.irs_po_number ?? '').trim()
  if (String(r.po_id ?? '') !== v.po_id || String(r.irs_po_number ?? '') !== expectedIrs) {
    fail(
      'PO_ACK_IDENTITY',
      `ACK 回执身份不符（期望 ${v.po_id}/${expectedIrs}，实际 ${r.po_id}/${r.irs_po_number}）`,
    )
  }
  return { rejected: false, replayed: r.accepted !== true }
}

// 阶段标记（只用于本地账本/日志；服务端真相源是 Website PO 状态 + tj_po_ack_receipts）
export const PO_PHASE = Object.freeze({
  DELIVERY: 'delivery',
  ENTRY: 'entry',
  SAVE_INTENT: 'save_intent',
  COMMIT: 'commit',
  READBACK: 'readback',
  ACK: 'ack',
  VERIFIED: 'verified',
})

// 终态：关闭后不再自动处理（duplicate_skipped / blocked_protected 亦然）
export const PO_TERMINAL_STATUS = new Set([
  'verified', 'needs_review', 'duplicate_skipped', 'sha_conflict', 'blocked_protected',
])

// 已经越过 Save Intent 的阶段：崩溃/重启后不得再录入或保存（可能已过账），只能转人工。
// submitted_unverified 也是不可返回点：PAD 已点击 Save+Yes，是否过账只能靠 SQL 回查/人工判断。
const POST_INTENT_STATUSES = new Set(['save_attempted', 'committing', 'committed', 'submitted_unverified', 'readback_verified'])
const POST_ACK_STATUSES = new Set(['ack_attempted'])

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
}

/**
 * entry 阶段「明确失败」判定（skip_safe=true，本轮可安全跳过、继续下一张）：
 * PAD 回报 draft 空（NOT_SUBMITTED / EVIDENCE_MISSING），说明 IRS 界面未留下草稿、未发生任何保存。
 * 其余 entry 失败（IPC 超时、回执身份不符、坏响应）均为「结果不明」，可能已留草稿 → 默认 halt。
 * 识别依据：po-pad-adapter 抛出的错误消息透传了 PAD 的 fail-closed 状态码，
 * 形如 `PAD_IPC_po_enter_FAILED: TJIPC_PO_ENTER_NOT_SUBMITTED_FAILCLOSED`。
 */
function isEntrySkipSafe(message) {
  const msg = String(message ?? '')
  return msg.includes('NOT_SUBMITTED') || msg.includes('EVIDENCE_MISSING')
}

/**
 * 创建 PO 队列 worker（纯编排，依赖全部注入）。
 *
 * 与 GR 的差异（已在契约上核实，不是假设）：
 *   * PO 没有服务端 task_claim / task_result RPC，因此这里没有「claim」这一步，
 *     也不伪造一个。防重依靠：本地严格账本（task_id=po:<po_id> + XLSX sha + fsync/head 锚）、
 *     真实 XLSX 文件哈希、以及 Website ACK 的 event_id 幂等 + push_intent 投递证据。
 *   * 授权：默认 allowReal=false；入口显式 TJ_PO_ALLOW_REAL=true 才允许录入/保存。
 *     能力就绪（PAD 心跳 / ACK RPC / SQL 回查 / 预检适配器）不代表授权。
 *   * 保存前先只读核对本单 delivered push_intent + 精确 xlsx_sha256，并查 IRS 是否已有同 po_ref；
 *     缺失/不符/异常都不得录入或 Save。
 *   * 不可返回点是 PAD 的实际 Save：Save Intent 先落账本；此后任何异常/中断 → needs_review。
 *   * PAD 的 Save 结果有两种合法形态：旧 {saved:true}，或统一提交回执
 *     {outcome:'submitted_unverified', confirmation_clicked:true, po_id, supplier_code,
 *      xlsx_sha256, draft_id}（身份必须绑定本单本次草稿）。后者只记 submitted_unverified，
 *     绝不等于保存成功；两者都必须经独立 SQL 回查逐行核对才允许 ACK。
 *   * ACK 前另记 ack_attempted；发送超时/断线/回执不明 → needs_review，绝不重发。
 *
 * @param {{
 *   padPo: { isReady: () => boolean, enterPo: (item) => Promise<object>, commitPo: (item, draft) => Promise<object> },
 *   readBackPo: (item, opts?) => Promise<object>,
 *   ack: { isReady: () => boolean|Promise<boolean>, send: (payload) => Promise<object> },
 *   mappingAck: { isReady: () => boolean|Promise<boolean>, send: (payload) => Promise<object> },
 *   preflight?: { check: (item) => Promise<{ok:boolean, code?:string, intent?:object}> },
 *   accountCheck?: () => Promise<boolean>,  // IRS 当前登录账户是否 BOTP；提供时非 true → waiting_account，不录入不碰界面
 *   ledger: { get: (taskId) => object|null, record: (entry) => any },
 *   allowReal?: boolean,  // 默认 false；能力就绪 != 授权，只有入口显式 true 才允许录入/Save/ACK
 *   log?: object,
 *   now?: () => Date,
 * }} deps
 */
export function createPoWorker({ padPo, readBackPo, ack, mappingAck, preflight = null, accountCheck = null, ledger, allowReal = false, log = console, now = () => new Date() } = {}) {
  if (!padPo || typeof padPo.isReady !== 'function' || typeof padPo.enterPo !== 'function' || typeof padPo.commitPo !== 'function') {
    throw new Error('createPoWorker 需要 padPo.isReady / enterPo / commitPo')
  }
  if (typeof readBackPo !== 'function') throw new Error('createPoWorker 需要 readBackPo')
  if (!ack || typeof ack.isReady !== 'function' || typeof ack.send !== 'function') {
    throw new Error('createPoWorker 需要 ack.isReady / ack.send')
  }
  if (!mappingAck || typeof mappingAck.isReady !== 'function' || typeof mappingAck.send !== 'function') {
    throw new Error('createPoWorker 需要 mappingAck.isReady / mappingAck.send')
  }
  if (!ledger || typeof ledger.get !== 'function' || typeof ledger.record !== 'function') {
    throw new Error('createPoWorker 需要 ledger.get / ledger.record')
  }

  function record(item, phase, status, terminal, extra = {}) {
    return ledger.record({
      task_id: item.task_id,
      payload_sha256: item.xlsx_sha256,
      phase,
      status,
      terminal,
      at: now().toISOString(),
      ...extra,
    })
  }

  /**
   * 真实能力检查（不是配置开关）：PAD PO 心跳 + Website ACK RPC/投递证据 + SQL 回查通道。
   * readBackPo 必须自带 isReady() 探测函数；没有探测 = 能力未证实 = 不允许 Save。
   */
  async function capabilities() {
    const missing = []
    try {
      if (padPo.isReady() !== true) missing.push('po_pad')
    } catch {
      missing.push('po_pad_probe_error')
    }
    try {
      if ((await ack.isReady()) !== true) missing.push('po_ack')
    } catch {
      missing.push('po_ack_probe_error')
    }
    try {
      if ((await mappingAck.isReady()) !== true) missing.push('po_mapping_ack')
    } catch {
      missing.push('po_mapping_ack_probe_error')
    }
    try {
      const probe = readBackPo?.isReady
      if (typeof probe !== 'function') missing.push('po_readback')
      else if ((await probe()) !== true) missing.push('po_readback')
    } catch {
      missing.push('po_readback_probe_error')
    }
    // 本单 push_intent 预检适配器也是硬前置：缺失 = 无法证明本单已投递 = 不允许动作。
    if (!preflight || typeof preflight.check !== 'function') missing.push('po_preflight')
    return { ok: missing.length === 0, missing }
  }

  /**
   * C) 保存前只读核对：本单（po_id）delivered push_intent + 精确 xlsx_sha256。
   * 表可读（ack.isReady）不能代替本单授权；缺失/未投递是等待态，SHA 不符是硬不匹配。
   */
  async function checkPushIntent(item) {
    let res
    try {
      res = await preflight.check(item)
    } catch (e) {
      return { status: 'needs_review', terminal: true, reason: 'push_intent_preflight_error', code: 'PO_PREFLIGHT_ERROR', error: e?.message }
    }
    if (!res || res.ok !== true) {
      const code = String(res?.code ?? 'PO_PREFLIGHT_ERROR')
      if (code === 'PO_PUSH_INTENT_MISSING' || code === 'PO_PUSH_INTENT_NOT_DELIVERED') {
        return { status: 'waiting_push_intent', terminal: false, code, reason: 'push_intent_not_delivered' }
      }
      if (code === 'PO_PUSH_INTENT_SHA_MISMATCH' || code === 'PO_PUSH_INTENT_AMBIGUOUS' || code === 'PO_PREFLIGHT_INVALID') {
        return { status: 'needs_review', terminal: true, reason: 'push_intent_mismatch', code, error: res?.reason }
      }
      return { status: 'needs_review', terminal: true, reason: 'push_intent_preflight_error', code, error: res?.reason }
    }
    // 双保险：即使适配器返回 ok，也再核对一次身份与 SHA。
    const intent = res.intent
    const intentSha = String(intent?.xlsx_sha256 ?? '').trim().toLowerCase()
    if (
      !intent ||
      String(intent.po_id ?? '') !== item.po_id ||
      intentSha !== item.xlsx_sha256 ||
      intent.state !== 'delivered'
    ) {
      return { status: 'needs_review', terminal: true, reason: 'push_intent_mismatch', code: 'PO_PUSH_INTENT_MISMATCH' }
    }
    return { status: 'ok', intent }
  }

  /**
   * D) 保存前只读核对 IRS 是否已存在同 po_ref 的单据（readBackPo 查询本身）。
   * 任何行/doc 都可能意味着账本丢失后重复保存 -> needs_review。
   * 必须拿到「明确零行」证据（bridge_ok=true, row_count=0, lines/doc_nos=[]);
   * 只有空对象/缺字段 = 结果不明，同样阻断。
   */
  async function checkIrsPreexistence(item) {
    let ev
    try {
      ev = await readBackPo(item, { purpose: 'preexistence' })
    } catch (e) {
      return { status: 'needs_review', terminal: true, reason: 'irs_preexistence_unknown', error: e?.message }
    }
    if (!isReceiptObject(ev) || ev.bridge_ok !== true) {
      return { status: 'needs_review', terminal: true, reason: 'irs_preexistence_unknown', error: 'bridge_ok 非 true 或证据非对象' }
    }
    const hasRows =
      (Array.isArray(ev.lines) && ev.lines.length > 0) ||
      (Array.isArray(ev.doc_nos) && ev.doc_nos.length > 0) ||
      (ev.po_ref != null && String(ev.po_ref).trim() !== '') ||
      (ev.irs_po_no != null && String(ev.irs_po_no).trim() !== '')
    if (hasRows) {
      return {
        status: 'needs_review',
        terminal: true,
        reason: 'irs_po_exists',
        evidence: {
          po_ref: ev.po_ref ?? null,
          irs_po_no: ev.irs_po_no ?? null,
          doc_nos: Array.isArray(ev.doc_nos) ? ev.doc_nos : null,
          row_count: ev.row_count ?? (Array.isArray(ev.lines) ? ev.lines.length : null),
        },
      }
    }
    const explicitZero =
      Array.isArray(ev.lines) &&
      ev.lines.length === 0 &&
      Array.isArray(ev.doc_nos) &&
      ev.doc_nos.length === 0 &&
      ev.row_count === 0 &&
      ev.po_ref === null &&
      ev.irs_po_no === null
    if (!explicitZero) {
      return { status: 'needs_review', terminal: true, reason: 'irs_preexistence_unknown', error: '缺少明确零行证据' }
    }
    return { status: 'ok' }
  }

  /**
   * opts.retryAuthorization：远程重试许可（队列 Pending 里同名 .retry 侧车文件，由运行时读入）。
   * 只放行一种情形：账本最新记录是 entry 阶段 needs_review 且 skip_safe=true（PAD 明确未录入、未保存），
   * 且许可里的 xlsx_sha256 与本单一致。其余终态一律仍 duplicate_skipped。放行后照常走预检（含 IRS 预存在查询）。
   */
  async function processItem(rawItem, opts = {}) {
    let item
    try {
      item = validatePoItem(rawItem)
    } catch (e) {
      // 受保护历史单：立即可见地阻断（进 NeedsReview），不做任何录入
      if (e?.code === 'PO_WORKER_PROTECTED' && rawItem && typeof rawItem === 'object' && rawItem.po_id) {
        const key = { task_id: `po:${String(rawItem.po_id)}`, xlsx_sha256: String(rawItem.xlsx_sha256 ?? '').toLowerCase() }
        await record(key, PO_PHASE.DELIVERY, 'blocked_protected', true, { error: e.message })
        return { task_id: key.task_id, po_id: String(rawItem.po_id), phase: PO_PHASE.DELIVERY, status: 'blocked_protected', terminal: true, ok: false, reason: 'protected_history' }
      }
      throw e
    }

    // —— 账本完整性门禁：撕裂/丢失/替换的账本无法证明 save_intent 仍存在，
    // 继续处理可能导致重复录入/重复 Save。直接 needs_review，且不得再写入损坏账本。
    const ledgerIntegrity = typeof ledger.integrity === 'function' ? ledger.integrity() : null
    if (ledgerIntegrity && ledgerIntegrity.ok !== true) {
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.DELIVERY,
        status: 'needs_review',
        terminal: true,
        ok: false,
        reason: 'ledger_integrity_unknown',
        ledger_reason: ledgerIntegrity.reason ?? 'unknown',
      }
    }

    // —— 重复 / SHA 冲突 / 崩溃恢复（本地账本；PO 无服务端 claim，故不伪造 RPC）——
    const existing = ledger.get(item.task_id)
    if (existing) {
      if (existing.payload_sha256 != null && existing.payload_sha256 !== item.xlsx_sha256) {
        await record(item, PO_PHASE.DELIVERY, 'sha_conflict', true, {
          error: `xlsx_sha256 与已处理不一致（账本 ${existing.payload_sha256}，本次 ${item.xlsx_sha256}）`,
        })
        return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.DELIVERY, status: 'sha_conflict', terminal: true, ok: false }
      }
      if (POST_INTENT_STATUSES.has(existing.status)) {
        // Save Intent 之后崩溃：可能已经保存，绝不重新录入/保存，转人工核对真实单据。
        // submitted_unverified 说明 PAD 已点击 Save+Yes 但尚未经 SQL 证认：同样只能人工核对，
        // 绝不在重启后重放 Save，也不据未完成的回执补 ACK。
        const reason = existing.status === 'submitted_unverified'
          ? 'submitted_unverified_interrupted'
          : 'save_intent_interrupted'
        await record(item, PO_PHASE.COMMIT, 'needs_review', true, { reason, ledger_status: existing.status })
        return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.COMMIT, status: 'needs_review', terminal: true, ok: false, reason, ledger_status: existing.status }
      }
      if (existing.status === 'ack_accepted') {
        // 服务端 ACK 已接受 = 已保存且已确认；仅差最后一条 verified 账本记录。
        // 直接补记 verified，绝不再次录入/Save/ACK。
        await record(item, PO_PHASE.VERIFIED, 'verified', true, { reason: 'recovered_ack_accepted' })
        return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.VERIFIED, status: 'verified', terminal: true, ok: true, reason: 'recovered_ack_accepted' }
      }
      if (POST_ACK_STATUSES.has(existing.status)) {
        await record(item, PO_PHASE.ACK, 'needs_review', true, { reason: 'ack_intent_interrupted' })
        return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.ACK, status: 'needs_review', terminal: true, ok: false, reason: 'ack_intent_interrupted' }
      }
      if (existing.terminal) {
        const ra = opts?.retryAuthorization
        const retryOk = ra && typeof ra === 'object'
          && existing.status === 'needs_review'
          && existing.skip_safe === true
          && existing.phase === PO_PHASE.ENTRY
          && String(ra.xlsx_sha256 ?? '').toLowerCase() === item.xlsx_sha256
        if (!retryOk) {
          return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.DELIVERY, status: 'duplicate_skipped', terminal: true, ok: existing.status === 'verified', prior_status: existing.status, ...(ra ? { retry_rejected: true } : {}) }
        }
        await record(item, PO_PHASE.DELIVERY, 'retry_authorized', false, { reason: String(ra.reason ?? ''), prior_status: existing.status })
      }
    } else {
      await record(item, PO_PHASE.DELIVERY, 'received', false)
    }

    // —— 授权门禁：能力就绪不代表授权。默认 allowReal=false，必须入口显式 TJ_PO_ALLOW_REAL=true。
    // 放在重复/崩溃恢复之后，确保「Save Intent 已落盘」的恢复仍按 needs_review 处理，不被授权门禁掩盖。
    if (allowReal !== true) {
      await record(item, PO_PHASE.DELIVERY, 'real_not_authorized', false, {
        reason: 'TJ_PO_ALLOW_REAL_NOT_TRUE',
      })
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.DELIVERY,
        status: 'real_not_authorized',
        terminal: false,
        ok: true,
        reason: 'TJ_PO_ALLOW_REAL_NOT_TRUE',
      }
    }

    // —— 能力门控：任一真实能力未就绪 → 不录入、不 Save、不 ACK（任务留在 Pending）——
    const cap = await capabilities()
    if (!cap.ok) {
      await record(item, PO_PHASE.DELIVERY, 'capability_missing', false, { missing: cap.missing })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.DELIVERY, status: 'waiting_capability', terminal: false, ok: true, missing: cap.missing }
    }

    // —— IRS 登录账户门控：店员用自己账户时绝不录入（非 BOTP / 读不到 / 异常 → waiting_account，留 Pending）——
    if (typeof accountCheck === 'function') {
      let accountOk = false
      try {
        accountOk = (await accountCheck()) === true
      } catch {
        accountOk = false
      }
      if (!accountOk) {
        await record(item, PO_PHASE.DELIVERY, 'waiting_account', false, { reason: 'irs_user_not_botp' })
        return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.DELIVERY, status: 'waiting_account', terminal: false, ok: true, reason: 'irs_user_not_botp' }
      }
    }

    // —— C) 本单投递意图预检（delivered + 精确 xlsx_sha256）：缺失/不符禁止录入 Save ——
    const intentCheck = await checkPushIntent(item)
    if (intentCheck.status !== 'ok') {
      await record(item, PO_PHASE.DELIVERY, intentCheck.status, intentCheck.terminal, {
        code: intentCheck.code,
        error: intentCheck.error,
        reason: intentCheck.reason,
      })
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.DELIVERY,
        status: intentCheck.status,
        terminal: intentCheck.terminal,
        ok: intentCheck.terminal !== true,
        code: intentCheck.code,
        error: intentCheck.error,
        reason: intentCheck.reason,
      }
    }
    await record(item, PO_PHASE.DELIVERY, 'push_intent_verified', false, { intent_id: intentCheck.intent.id })

    // —— D) IRS 真实 po_ref 预先存在检查（只读 readBackPo）：任何已有单据/异常都转人工 ——
    const preexist = await checkIrsPreexistence(item)
    if (preexist.status !== 'ok') {
      await record(item, PO_PHASE.DELIVERY, 'needs_review', true, {
        reason: preexist.reason,
        error: preexist.error,
        evidence: preexist.evidence,
      })
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.DELIVERY,
        status: 'needs_review',
        terminal: true,
        ok: false,
        reason: preexist.reason,
        error: preexist.error,
        evidence: preexist.evidence,
      }
    }
    await record(item, PO_PHASE.DELIVERY, 'irs_preexistence_zero', false)

    // —— 复合授权证据：三项前置闸门（push_intent / xlsx_sha256 / IRS 预存在=0）刚全部通过，
    // 在此盖章后随 enterPo 一起下发给 PAD，供其动态闸门复核。布尔必须是字面 true；
    // push_intent_sha256 必须严格等于本单 item.xlsx_sha256（小写）。只给 enterPo 用，
    // 后续 reconcile / Save Intent / commit / readBack / ACK 一律继续用原 item。
    const authorizedItem = {
      ...item,
      authorization: {
        entry_authorized: true,
        push_intent_verified: true,
        push_intent_sha256: String(item.xlsx_sha256).toLowerCase(),
        irs_preexistence_zero: true,
        authorized_at: now().toISOString(),
        authorized_by: 'po-worker',
      },
    }

    // —— 1) 未保存录入（PAD 复用 STAGE26 既有 368 动作，不在此重造）——
    // 录入超时/身份不符/异常都可能意味着 IRS 界面已经留下草稿：
    // 一律 needs_review 终态，禁止自动重录（UI 可能已有草稿，重录会产生重复行）。
    let draft
    try {
      draft = await padPo.enterPo(authorizedItem)
    } catch (e) {
      const skipSafe = isEntrySkipSafe(e?.message)
      await record(item, PO_PHASE.ENTRY, 'needs_review', true, { error: e?.message, reason: 'entry_uncertain', skip_safe: skipSafe })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.ENTRY, status: 'needs_review', terminal: true, ok: false, error: e?.message, reason: 'entry_uncertain', skip_safe: skipSafe }
    }
    if (draft?.ok === false) {
      await record(item, PO_PHASE.ENTRY, 'needs_review', true, {
        error: draft.error,
        code: draft.code,
        reason: 'entry_uncertain',
      })
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.ENTRY,
        status: 'needs_review',
        terminal: true,
        ok: false,
        error: draft.error,
        code: draft.code,
        reason: 'entry_uncertain',
      }
    }
    const reconcile = reconcilePoDraft(item, draft)
    if (!reconcile.ok) {
      await record(item, PO_PHASE.ENTRY, 'needs_review', true, {
        mismatches: reconcile.mismatches,
        reason: 'reconcile_failed',
      })
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.ENTRY,
        status: 'needs_review',
        terminal: true,
        ok: false,
        mismatches: reconcile.mismatches,
        reason: 'reconcile_failed',
      }
    }
    await record(item, PO_PHASE.ENTRY, 'po_entered', false)

    // —— 2) Save Intent：必须先持久化再 Save 一次（不可返回点）——
    await record(item, PO_PHASE.SAVE_INTENT, 'save_attempted', false)
    if (ledger.get(item.task_id)?.status !== 'save_attempted') {
      await record(item, PO_PHASE.SAVE_INTENT, 'needs_review', true, { reason: 'save_intent_not_durable' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.SAVE_INTENT, status: 'needs_review', terminal: true, ok: false, reason: 'save_intent_not_durable' }
    }

    // —— 3) 实际 Save 一次（只能一次；超时/断线/结果不明 → needs_review）——
    let saveResult
    try {
      saveResult = await padPo.commitPo(item, draft)
    } catch (e) {
      await record(item, PO_PHASE.COMMIT, 'needs_review', true, { error: e?.message, reason: 'save_ambiguous' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.COMMIT, status: 'needs_review', terminal: true, ok: false, error: e?.message, reason: 'save_ambiguous' }
    }

    // PAD 候选（STAGE30 PO_COMMITSAVE_V1）结构上永远 CCommitSaved=False，只能回报
    // outcome='submitted_unverified' + confirmation_clicked=true + 本单/本草稿身份。
    // 该回执绝不等于保存成功：账本只记 submitted_unverified，随后必须由独立 SQL 回查证认。
    let commitReceipt
    try {
      commitReceipt = verifyPoCommitReceipt(saveResult, item, draft)
    } catch (e) {
      // 旧 {saved:false, confirm_clicked:true}（没有 outcome/身份）保持原有拒绝语义，绝不自动提升。
      const legacyClickOnly =
        saveResult?.saved === false && saveResult?.confirm_clicked === true && saveResult?.outcome == null
      const reason = legacyClickOnly
        ? 'save_unverified_by_pad'
        : e?.code === 'PO_COMMIT_RECEIPT_IDENTITY'
          ? 'commit_receipt_mismatch'
          : 'commit_receipt_invalid'
      await record(item, PO_PHASE.COMMIT, 'needs_review', true, {
        error: e?.message,
        code: e?.code,
        reason,
        confirm_clicked: saveResult?.confirm_clicked === true,
        pad_reason: saveResult?.reason,
        pad_error: saveResult?.error,
        detail: e?.detail,
      })
      return {
        task_id: item.task_id,
        po_id: item.po_id,
        phase: PO_PHASE.COMMIT,
        status: 'needs_review',
        terminal: true,
        ok: false,
        error: e?.message,
        code: e?.code,
        reason,
      }
    }
    if (commitReceipt.outcome === PO_COMMIT_OUTCOME.SAVED) {
      await record(item, PO_PHASE.COMMIT, 'committed', false)
    } else {
      // 提交未核验：已点击 Save+Yes，但 PAD 无法证明过账。账本明确记录，绝不写 saved/committed。
      await record(item, PO_PHASE.COMMIT, 'submitted_unverified', false, {
        confirmation_clicked: true,
        pad_reason: saveResult?.reason ?? null,
      })
    }

    // —— 4) 独立回查（SQL post_readback_po）：缺行/不一致绝不构造 ACK ——
    let readback
    try {
      readback = verifyPoReadBackEvidence(await readBackPo(item), item)
    } catch (e) {
      await record(item, PO_PHASE.READBACK, 'needs_review', true, { error: e?.message, code: e?.code, reason: 'readback_failed' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.READBACK, status: 'needs_review', terminal: true, ok: false, error: e?.message, code: e?.code, reason: 'readback_failed' }
    }
    await record(item, PO_PHASE.READBACK, 'readback_verified', false, { irs_po_no: readback.irs_po_no })

    // —— 4.5) mapping 回写（po_mapping_ack）：把 IRS PO 号写回 tj_gr_po_mappings，
    // 网站 receipt_release 才能不卡 waiting_mapping、GR 接上。upsert 幂等，失败转 needs_review。——
    try {
      const mappingPayload = buildPoMappingAckPayload(item, { irsPoNo: readback.irs_po_no })
      await record(item, PO_PHASE.READBACK, 'mapping_ack_attempted', false, { irs_po_no: readback.irs_po_no })
      await mappingAck.send(mappingPayload)
      await record(item, PO_PHASE.READBACK, 'mapping_ack_done', false, { irs_po_no: readback.irs_po_no })
    } catch (e) {
      await record(item, PO_PHASE.READBACK, 'needs_review', true, { error: e?.message, code: e?.code, reason: 'mapping_ack_failed' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.READBACK, status: 'needs_review', terminal: true, ok: false, error: e?.message, code: e?.code, reason: 'mapping_ack_failed' }
    }

    // —— 5) Website ACK（真实 RPC tj_po_ack_ingest；先落 ACK Intent，再发一次）——
    let ackPayload
    try {
      ackPayload = buildPoAckPayload(item, { irsPoNo: readback.irs_po_no })
    } catch (e) {
      await record(item, PO_PHASE.ACK, 'needs_review', true, { error: e?.message, code: e?.code, reason: 'ack_payload_invalid' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.ACK, status: 'needs_review', terminal: true, ok: false, error: e?.message, code: e?.code, reason: 'ack_payload_invalid' }
    }
    await record(item, PO_PHASE.ACK, 'ack_attempted', false, { event_id: ackPayload.event_id })
    let ackRes
    try {
      ackRes = verifyPoAckReceipt(await ack.send(ackPayload), item, ackPayload)
    } catch (e) {
      await record(item, PO_PHASE.ACK, 'needs_review', true, { error: e?.message, code: e?.code, reason: 'ack_ambiguous' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.ACK, status: 'needs_review', terminal: true, ok: false, error: e?.message, code: e?.code, reason: 'ack_ambiguous' }
    }
    if (ackRes.rejected) {
      await record(item, PO_PHASE.ACK, 'needs_review', true, { code: ackRes.code, reason: 'ack_rejected' })
      return { task_id: item.task_id, po_id: item.po_id, phase: PO_PHASE.ACK, status: 'needs_review', terminal: true, ok: false, code: ackRes.code, reason: 'ack_rejected' }
    }
    await record(item, PO_PHASE.ACK, 'ack_accepted', false, { replayed: ackRes.replayed })
    await record(item, PO_PHASE.VERIFIED, 'verified', true, { irs_po_no: readback.irs_po_no, replayed: ackRes.replayed })
    return {
      task_id: item.task_id,
      po_id: item.po_id,
      phase: PO_PHASE.VERIFIED,
      status: 'verified',
      terminal: true,
      ok: true,
      irs_po_no: readback.irs_po_no,
      replayed: ackRes.replayed,
    }
  }

  return { processItem, capabilities, validateItem: validatePoItem }
}
