// PO 队列读取器 —— 从 VPS 推送器写出的**真实 XLSX**（worksheet PO_Lines，7 列）生成条目。
//
// 这不是合成信封：读取的就是 scripts/lib/po-push-core.mjs -> bridge write 落盘的同一份文件字节，
// xlsx_sha256 直接对该文件字节做 sha256（Stage25 ACK 的 source_sha256 口径）。
//
// 口径（与 web/src/lib/core/po-lines.js 冻结规格一致，不在本文件复制列规则）：
//   * 只接受 standard 7 列；出现第 8 列（Website PO Date）即合并单 → 永久冻结，拒绝。
//   * Item Code 原样保留（前导零安全），不做 Number 往返。
//   * Qty / Unit Price 必须是十进制字面量；指数/空值/非数值一律拒绝。
//   * 同一工作表供应商必须一致（真实推送按单生成，混入第二供应商即视为损坏）。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import ExcelJS from 'exceljs'
import { PO_LINE_BASE_COLUMNS, PO_LINE_COLUMNS_WITH_DATE } from '../../../web/src/lib/core/po-lines.js'
import { PoWorkerError, PO_ITEM_SCHEMA, isDecimalString } from './po-worker-core.mjs'

export const PO_QUEUE_SHEET = 'PO_Lines'

const fail = (code, message) => {
  throw new PoWorkerError(code, message)
}

/** 单元格文本（字符串原样、数字转字面量、富文本拼接；绝不把 item_code 数值化） */
function cellText(cell) {
  const v = cell?.value
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return String(v)
  if (Array.isArray(v?.richText)) return v.richText.map((t) => t.text ?? '').join('')
  if (v?.text !== undefined) return String(v.text)
  if (v?.result !== undefined) return String(v.result)
  return String(v)
}

function decimalCell(cell, label) {
  const v = cell?.value
  let s = null
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) fail('PO_QUEUE_ROW', `${label} 不是有限数值`)
    s = String(v)
  } else if (typeof v === 'string') {
    s = v.trim()
  }
  if (!isDecimalString(s)) fail('PO_QUEUE_ROW', `${label} 不是十进制字面量：${String(v)}`)
  return s
}

/**
 * 读取并校验一个 PO 队列 XLSX。
 * @param {string} filePath
 * @returns {Promise<object>} 本地条目（可直接交给 createPoWorker.processItem）
 */
export async function readPoQueueFile(filePath) {
  const fileName = path.basename(String(filePath))
  const m = /^(PO-\d{6})\.xlsx$/i.exec(fileName)
  if (!m) fail('PO_QUEUE_FILE_NAME', `文件名 ${fileName} 非 PO-######.xlsx（Website PO 单号）`)
  const poId = m[1].toUpperCase()

  let buf
  try {
    buf = readFileSync(filePath)
  } catch (e) {
    fail('PO_QUEUE_READ', `读取 ${fileName} 失败：${e?.message}`)
  }
  const xlsxSha256 = createHash('sha256').update(buf).digest('hex')

  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf)
  } catch (e) {
    fail('PO_QUEUE_XLSX', `${fileName} 不是有效 XLSX：${e?.message}`)
  }
  const ws = wb.getWorksheet(PO_QUEUE_SHEET)
  if (!ws) fail('PO_QUEUE_SHEET', `${fileName} 缺少工作表 ${PO_QUEUE_SHEET}`)

  const expectedHeaders = PO_LINE_BASE_COLUMNS.map((c) => c.header)
  const headerRow = ws.getRow(1)
  const gotHeaders = expectedHeaders.map((_, i) => cellText(headerRow.getCell(i + 1)))
  // 合并单 8 列（含 Website PO Date）永久冻结：出现第 8 列即拒绝
  const eighth = cellText(headerRow.getCell(expectedHeaders.length + 1))
  if (eighth || gotHeaders.length !== expectedHeaders.length) {
    fail('PO_QUEUE_SCHEMA', `${fileName} 含第 8 列（${PO_LINE_COLUMNS_WITH_DATE.at(-1).header}）：合并单推送永久冻结`)
  }
  if (JSON.stringify(gotHeaders) !== JSON.stringify(expectedHeaders)) {
    fail('PO_QUEUE_SCHEMA', `${fileName} 表头不符（期望 ${expectedHeaders.join(' | ')}，实际 ${gotHeaders.join(' | ')}）`)
  }

  const lines = []
  let supplierCode = null
  let supplierName = null
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r)
    const cells = expectedHeaders.map((_, i) => row.getCell(i + 1))
    if (cells.every((c) => cellText(c) === '')) continue // 跳过真正的空行
    const code = cellText(cells[0])
    const name = cellText(cells[1])
    const itemCode = cellText(cells[2])
    const description = cellText(cells[3])
    const uom = cellText(cells[4])
    const qty = decimalCell(cells[5], `第 ${lines.length + 1} 行 Qty`)
    const unitPrice = decimalCell(cells[6], `第 ${lines.length + 1} 行 Unit Price`)

    if (!code.trim()) fail('PO_QUEUE_ROW', `第 ${lines.length + 1} 行缺少 Supplier Code`)
    if (!name.trim()) fail('PO_QUEUE_ROW', `第 ${lines.length + 1} 行缺少 Supplier Name`)
    if (!itemCode.trim()) fail('PO_QUEUE_ROW', `第 ${lines.length + 1} 行缺少 Item Code`)
    // 货品编码必须是文本：数值单元格会把 '00101' 变成 101（静默改坏编码），绝不接受
    if (typeof cells[2].value !== 'string') {
      fail('PO_QUEUE_ROW', `第 ${lines.length + 1} 行 Item Code 非文本单元格（前导零不可恢复）`)
    }
    if (!uom.trim()) fail('PO_QUEUE_ROW', `第 ${lines.length + 1} 行缺少 UOM`)
    if (supplierCode === null) {
      supplierCode = code
      supplierName = name
    } else if (code !== supplierCode || name !== supplierName) {
      fail('PO_QUEUE_ROW', `第 ${lines.length + 1} 行供应商 ${code}/${name} 与首行 ${supplierCode}/${supplierName} 不一致`)
    }
    lines.push({
      line_no: lines.length + 1,
      item_code: itemCode,
      description,
      uom,
      qty,
      unit_price: unitPrice,
    })
  }
  if (lines.length === 0) fail('PO_QUEUE_EMPTY', `${fileName} 没有明细行`)

  return {
    schema: PO_ITEM_SCHEMA,
    po_id: poId,
    file_name: fileName,
    xlsx_sha256: xlsxSha256,
    supplier_code: supplierCode,
    supplier_name: supplierName,
    lines,
  }
}
