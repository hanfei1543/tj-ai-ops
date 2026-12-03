// IRS 账户检测（状态栏 BOTP 字形匹配）单测：用合成 PNG，不入库任何真实截图。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { decodePng, hasBotpGlyph, isBotpLoggedInViaBridge, BOTP_GLYPH } from '../scripts/windows/gr-worker/irs-account.mjs'

const W = 300, H = 60

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
// 画布：浅蓝底 + 白框，按 marks 在 (x0,y0) 处画暗像素；用 filter 1/2/4 混合行编码以覆盖解码分支。
function makePng(draw) {
  const px = Buffer.alloc(W * H * 4)
  const set = (x, y, r, g, b) => { const i = (y * W + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255 }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(x, y, 200, 220, 240)
  for (let y = H - 20; y < H - 4; y++) for (let x = 25; x < 100; x++) set(x, y, 240, 241, 241)
  draw(set)
  const stride = W * 4
  const raw = Buffer.alloc(H * (stride + 1))
  for (let y = 0; y < H; y++) {
    const f = [0, 1, 2, 4][y % 4]
    raw[y * (stride + 1)] = f
    for (let x = 0; x < stride; x++) {
      const cur = px[y * stride + x]
      const a = x >= 4 ? px[y * stride + x - 4] : 0
      const b = y > 0 ? px[(y - 1) * stride + x] : 0
      const c = x >= 4 && y > 0 ? px[(y - 1) * stride + x - 4] : 0
      let pred = 0
      if (f === 1) pred = a
      else if (f === 2) pred = b
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      raw[y * (stride + 1) + 1 + x] = (cur - pred) & 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
function drawGlyph(set, glyph, x0, y0) {
  glyph.forEach((row, gy) => [...row].forEach((ch, gx) => { if (ch === '#') set(x0 + gx, y0 + gy, 10, 10, 10) }))
}
const Y0 = H - 16

test('decodePng 正确还原像素（多种 filter）', () => {
  const img = decodePng(makePng((set) => set(7, 3, 1, 2, 3)))
  assert.equal(img.width, W); assert.equal(img.height, H); assert.equal(img.channels, 4)
  const i = (3 * W + 7) * 4
  assert.deepEqual([...img.data.subarray(i, i + 3)], [1, 2, 3])
})

test('状态栏白框内是 BOTP → true', () => {
  assert.equal(hasBotpGlyph(decodePng(makePng((set) => drawGlyph(set, BOTP_GLYPH, 33, Y0)))), true)
})

test('BOTP 后面紧跟别的字符（如 BOTP2）→ false', () => {
  const png = makePng((set) => {
    drawGlyph(set, BOTP_GLYPH, 33, Y0)
    for (let y = Y0; y < Y0 + 8; y++) set(33 + 25 + 1, y, 10, 10, 10)
  })
  assert.equal(hasBotpGlyph(decodePng(png)), false)
})

test('其他账户（字形不同）→ false', () => {
  const other = BOTP_GLYPH.map((r, i) => (i === 3 ? r.replace('####', '#..#') : r))
  assert.equal(hasBotpGlyph(decodePng(makePng((set) => drawGlyph(set, other, 33, Y0)))), false)
})

test('BOTP 出现在状态栏区域之外（窗口上半部）→ false', () => {
  assert.equal(hasBotpGlyph(decodePng(makePng((set) => drawGlyph(set, BOTP_GLYPH, 33, 5)))), false)
})

function mockBridge({ windows, png }) {
  const calls = []
  const fetchImpl = async (_url, opts) => {
    const args = JSON.parse(opts.body).args
    calls.push(args)
    let data
    if (args[0] === 'list-windows') data = windows
    else if (args[0] === 'screenshot') data = { data: png.toString('base64'), format: 'png' }
    else return { json: async () => ({ ok: false }) }
    return { json: async () => ({ ok: true, out: JSON.stringify({ ok: true, data }) }) }
  }
  return { fetchImpl, calls }
}
const MAIN = { id: 'w-1', title: 'THIONG JOO HARDWARE & MACHINERY S/B', minimized: false, visible: true }
const botpPng = makePng((set) => drawGlyph(set, BOTP_GLYPH, 33, Y0))

test('经桥：主窗口 + BOTP → true，只调用只读命令', async () => {
  const { fetchImpl, calls } = mockBridge({ windows: [MAIN], png: botpPng })
  assert.equal(await isBotpLoggedInViaBridge({ bridgeUrl: 'x', fetchImpl }), true)
  assert.deepEqual(calls.map((a) => a[0]), ['list-windows', 'screenshot'])
  assert.deepEqual(calls[1], ['screenshot', '--window-id', 'w-1'])
})

test('经桥：IRS 主窗口最小化 → false（不截图）', async () => {
  const { fetchImpl, calls } = mockBridge({ windows: [{ ...MAIN, minimized: true }], png: botpPng })
  assert.equal(await isBotpLoggedInViaBridge({ bridgeUrl: 'x', fetchImpl }), false)
  assert.equal(calls.length, 1)
})

test('经桥：没有主窗口（只有子窗口/未开 IRS）→ false', async () => {
  const { fetchImpl } = mockBridge({ windows: [{ id: 'w-2', title: 'Goods Received Note', minimized: false }], png: botpPng })
  assert.equal(await isBotpLoggedInViaBridge({ bridgeUrl: 'x', fetchImpl }), false)
})

test('经桥：桥抛错 → false（fail-closed）', async () => {
  const fetchImpl = async () => { throw new Error('ECONNREFUSED') }
  assert.equal(await isBotpLoggedInViaBridge({ bridgeUrl: 'x', fetchImpl }), false)
})

test('经桥：有登录框（Log Off 后）→ false，即便状态栏仍画着 BOTP', async () => {
  const { fetchImpl } = mockBridge({ windows: [MAIN, { id: 'w-L', title: 'THIONG JOO HARDWARE & MACHINERY S/B - Login', minimized: false }], png: botpPng })
  assert.equal(await isBotpLoggedInViaBridge({ bridgeUrl: 'x', fetchImpl }), false)
})
