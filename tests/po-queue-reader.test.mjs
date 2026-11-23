// PO 队列读取器：把推送器写出的真实 XLSX（PO_Lines 7 列）解析成本地条目。
// 用真实 buildPoLineRows/buildWorkbook 生成夹具（与生产推送同一份列定义）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import os from 'node:os'
import ExcelJS from 'exceljs'
import path from 'node:path'
import { buildWorkbook } from '../web/src/lib/core/xlsx.js'
import { buildPoLineRows, EXPORT_MODE_COMBINED } from '../web/src/lib/core/po-lines.js'
import { readPoQueueFile } from '../scripts/windows/gr-worker/po-queue-reader.mjs'

const HEADER = { po_id: 'PO-123456', supplier_code: '4000/C17', supplier_name: 'AMJ', website_po_date: '2026-11-20' }
const LINES = [
  { line_no: 1, item_code: '00101', description: 'HINGE', uom: 'UNIT', qty: '2', unit_price: '2.50' },
  { line_no: 2, item_code: '1010001000004', description: 'BOLT', uom: 'BOX', qty: '3', unit_price: '12.60' },
]

async function writeXlsx({ header = HEADER, lines = LINES, mode, dir, name = 'PO-123456.xlsx', sheet = 'PO_Lines' } = {}) {
  const spec = buildPoLineRows(header, lines, mode ? { mode } : undefined)
  const blob = await buildWorkbook([{ name: sheet, columns: spec.columns, rows: spec.rows }])
  const buf = Buffer.from(await blob.arrayBuffer())
  const target = path.join(dir ?? mkdtempSync(path.join(os.tmpdir(), 'po-queue-')), name)
  writeFileSync(target, buf)
  return { target, buf }
}

test('readPoQueueFile：真实 7 列 XLSX → 条目（文件字节 sha、编码前导零、十进制字符串）', async () => {
  const { target, buf } = await writeXlsx()
  const item = await readPoQueueFile(target)
  assert.equal(item.schema, 'tj.po.queue.xlsx.v1')
  assert.equal(item.po_id, 'PO-123456')
  assert.equal(item.file_name, 'PO-123456.xlsx')
  assert.equal(item.xlsx_sha256, createHash('sha256').update(buf).digest('hex'))
  assert.equal(item.supplier_code, '4000/C17')
  assert.equal(item.supplier_name, 'AMJ')
  assert.equal(item.lines.length, 2)
  assert.equal(item.lines[0].item_code, '00101') // 前导零必须保留
  assert.equal(item.lines[0].qty, '2')
  assert.equal(item.lines[1].unit_price, '12.6')
  assert.equal(item.lines[1].uom, 'BOX')
})

test('readPoQueueFile：合并单 8 列/非法文件名/缺工作表/空行 → 拒绝', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'po-queue-'))
  const combined = await writeXlsx({ dir, mode: EXPORT_MODE_COMBINED })
  await assert.rejects(() => readPoQueueFile(combined.target), (e) => e.code === 'PO_QUEUE_SCHEMA')

  const badName = await writeXlsx({ dir, name: 'PO26000778.xlsx' })
  await assert.rejects(() => readPoQueueFile(badName.target), (e) => e.code === 'PO_QUEUE_FILE_NAME')

  const badSheet = await writeXlsx({ dir, sheet: 'Sheet1' })
  await assert.rejects(() => readPoQueueFile(badSheet.target), (e) => e.code === 'PO_QUEUE_SHEET')

  const empty = await writeXlsx({ dir, lines: [] })
  await assert.rejects(() => readPoQueueFile(empty.target), (e) => e.code === 'PO_QUEUE_EMPTY')
})

test('readPoQueueFile：非法数量/同表第二供应商 → 拒绝（不猜、不取首行）', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'po-queue-'))
  // 合法生成后篡改单元格，模拟损坏文件（生成器本身会拒绝非法 qty）
  const badQty = await writeXlsx({ dir })
  let wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(badQty.target)
  wb.getWorksheet('PO_Lines').getCell('F2').value = 'abc'
  await wb.xlsx.writeFile(badQty.target)
  await assert.rejects(() => readPoQueueFile(badQty.target), (e) => e.code === 'PO_QUEUE_ROW')

  const mixed = await writeXlsx({ dir })
  wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(mixed.target)
  wb.getWorksheet('PO_Lines').getCell('B2').value = 'ANOTHER SUPPLIER'
  await wb.xlsx.writeFile(mixed.target)
  await assert.rejects(() => readPoQueueFile(mixed.target), (e) => e.code === 'PO_QUEUE_ROW')
})

test('readPoQueueFile：Item Code 必须是文本单元格（数值化会导致前导零丢失）→ 拒绝', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'po-queue-'))
  const f = await writeXlsx({ dir })
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(f.target)
  wb.getWorksheet('PO_Lines').getCell('C2').value = 101 // 数值化 = 丢失 '00101' 的前导零
  await wb.xlsx.writeFile(f.target)
  await assert.rejects(() => readPoQueueFile(f.target), (e) => e.code === 'PO_QUEUE_ROW')
})
