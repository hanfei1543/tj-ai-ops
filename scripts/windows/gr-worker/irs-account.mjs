// IRS 当前登录账户检测（只读）：截 IRS 主窗口图，在左下角状态栏「User」框里匹配 BOTP 字形。
// 为什么用像素：IRS 状态栏是 DevExpress 自绘控件，UIA 只暴露标题「User」，不暴露账户值；
// 主窗口标题是公司名（THIONG JOO…），也不含账户。2026-12-03 实测两次截图像素完全一致，字形可确定匹配。
// 只用桥已有白名单只读命令：list-windows、screenshot。不点击、不聚焦、不改界面。
// 任何异常（桥断、窗口最小化、截不到、字形不符）一律返回 false（fail-closed → worker 不 claim）。
import { inflateSync } from 'node:zlib'

// BOTP 字形（暗像素=#），取自 IRS 机 2026-12-03 实测截图（R+G+B < 300 视为暗）。
export const BOTP_GLYPH = [
  '####....###..###########.',
  '#...#..#...#....#...#...#',
  '#...#.#.....#...#...#...#',
  '####..#.....#...#...#...#',
  '#...#.#.....#...#...####.',
  '#...#.#.....#...#...#....',
  '#...#..#...#....#...#....',
  '####....###.....#...#....',
]
const DARK_SUM = 300
// 搜索区：截图底部 STRIP_H 行、左侧 STRIP_W 列（状态栏 User 框在最左侧）。
const STRIP_H = 30
const STRIP_W = 260
// 字形左右各 MARGIN 列内不得有暗像素（允许抗锯齿灰边），防止把 BOTP2 / XBOTP 之类误判为 BOTP。
// 实测字间距 1~2 列，后续若有字符其暗像素必落在 4 列内。
const MARGIN = 4

/** 解 PNG（8 位 RGB/RGBA，非隔行）→ { width, height, channels, data }。只用 node 标准库。 */
export function decodePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]
  for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error('not a png')
  let pos = 8
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const body = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4)
      bitDepth = body[8]; colorType = body[9]; interlace = body[12]
    } else if (type === 'IDAT') idat.push(body)
    else if (type === 'IEND') break
    pos += 12 + len
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
    throw new Error(`unsupported png (depth=${bitDepth} color=${colorType} interlace=${interlace})`)
  }
  const ch = colorType === 6 ? 4 : 3
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * ch
  const out = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const src = y * (stride + 1) + 1
    const dst = y * stride
    for (let x = 0; x < stride; x++) {
      const r = raw[src + x]
      const a = x >= ch ? out[dst + x - ch] : 0
      const b = y > 0 ? out[dst - stride + x] : 0
      const c = x >= ch && y > 0 ? out[dst - stride + x - ch] : 0
      let v
      if (f === 0) v = r
      else if (f === 1) v = r + a
      else if (f === 2) v = r + b
      else if (f === 3) v = r + ((a + b) >> 1)
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
        v = r + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)
      } else throw new Error('bad png filter ' + f)
      out[dst + x] = v & 255
    }
  }
  return { width, height, channels: ch, data: out }
}

/** 在解好的图里找 BOTP 字形（状态栏左下区域），找到且两侧留白 → true。 */
export function hasBotpGlyph(img, glyph = BOTP_GLYPH) {
  const { width, height, channels, data } = img
  const gh = glyph.length, gw = glyph[0].length
  const sum = (x, y) => {
    const i = (y * width + x) * channels
    return data[i] + data[i + 1] + data[i + 2]
  }
  const y0 = Math.max(0, height - STRIP_H)
  const xMax = Math.min(width, STRIP_W)
  for (let y = y0; y + gh <= height; y++) {
    for (let x = MARGIN; x + gw + MARGIN <= xMax; x++) {
      let ok = true
      for (let gy = 0; gy < gh && ok; gy++) {
        const row = glyph[gy]
        for (let gx = 0; gx < gw; gx++) {
          const dark = sum(x + gx, y + gy) < DARK_SUM
          if (dark !== (row[gx] === '#')) { ok = false; break }
        }
      }
      if (!ok) continue
      // 两侧留白：字形行范围内，左右 MARGIN 列都不得出现暗像素。
      for (let gy = 0; gy < gh && ok; gy++) {
        for (let m = 1; m <= MARGIN; m++) {
          if (sum(x - m, y + gy) < DARK_SUM || sum(x + gw - 1 + m, y + gy) < DARK_SUM) { ok = false; break }
        }
      }
      if (ok) return true
    }
  }
  return false
}

async function bridgeArgs(bridgeUrl, fetchImpl, args, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await fetchImpl(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args }),
      signal: controller.signal,
    })
    const env = await r.json()
    if (env?.ok !== true) return null
    const inner = typeof env.out === 'string' ? JSON.parse(env.out) : env.out
    return inner?.ok === true ? inner.data : null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 经桥读 IRS 当前账户是否为 BOTP。返回 true 仅当：找到未最小化的 irsPOS 主窗口、截图成功、状态栏匹配 BOTP 字形。
 * 其他一律 false（含异常）。
 */
export async function isBotpLoggedInViaBridge({ bridgeUrl, fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  try {
    const wins = await bridgeArgs(bridgeUrl, fetchImpl, ['list-windows', '--app', 'irsPOS.exe'], timeoutMs)
    if (!Array.isArray(wins)) return false
    // 登录框还在（Log Off 后主窗口不关，状态栏可能仍显示上一个账户）→ 视为未登录。
    if (wins.some((w) => /-\s*Login\s*$/i.test(String(w?.title || '')))) return false
    const cands = wins.filter((w) => w && w.minimized !== true && w.visible !== false)
    // 主窗口标题=公司名；优先选它，其余窗口（子窗口/对话框）不看。
    const main = cands.find((w) => /THIONG JOO/i.test(String(w.title || ''))) || null
    if (!main?.id) return false
    const shot = await bridgeArgs(bridgeUrl, fetchImpl, ['screenshot', '--window-id', String(main.id)], timeoutMs)
    const b64 = typeof shot?.data === 'string' ? shot.data.split(',').pop() : null
    if (!b64) return false
    return hasBotpGlyph(decodePng(Buffer.from(b64, 'base64')))
  } catch {
    return false
  }
}
