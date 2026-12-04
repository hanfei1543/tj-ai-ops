// Night-only IRS session evidence. No screenshot, input, focus or login actions.
import { readFileSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SESSION_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../logs/irs-session.json')
const SCHEMA = 'tj.irs.session.v1'
const SOURCES = new Set(['self-login', 'operator-verified'])

function minuteOfDay(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

/** Atomic evidence write; the caller must independently verify the logged-in user. */
export function writeSessionState({ user = 'BOTP', at = new Date().toISOString(), pid,
  process_instance, source, sessionFile = SESSION_FILE } = {}) {
  if (user !== 'BOTP' || !Number.isInteger(pid) || pid <= 0 ||
      typeof process_instance !== 'string' || !process_instance ||
      !SOURCES.has(source) || !Number.isFinite(Date.parse(at))) throw new Error('Invalid IRS session evidence')
  const state = { schema: SCHEMA, user, at, pid, process_instance, source }
  mkdirSync(path.dirname(sessionFile), { recursive: true })
  const temp = `${sessionFile}.${process.pid}.tmp`
  writeFileSync(temp, JSON.stringify(state) + '\n', { mode: 0o600 })
  renameSync(temp, sessionFile)
  return state
}

/** Delete evidence, including after a login dialog was observed. Never log credentials. */
export function invalidateSessionState(reason, { sessionFile = SESSION_FILE } = {}) {
  try { unlinkSync(sessionFile) } catch (e) { if (e?.code !== 'ENOENT') throw e }
}

/** Returns the existing accountCheck contract: () => Promise<boolean>. */
export function createIrsSessionGate({ env = {}, bridgeUrl, now = () => new Date(),
  sessionFile = SESSION_FILE, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const startText = env.TJ_IRS_WINDOW_START ?? '20:00'
  const endText = env.TJ_IRS_WINDOW_END ?? '03:00'
  const start = minuteOfDay(startText), end = minuteOfDay(endText)
  const enforce = env.TJ_IRS_WINDOW_ENFORCE !== 'false'
  const maxAgeMs = Number(env.TJ_IRS_SESSION_MAX_AGE_MS ?? 12 * 60 * 60 * 1000)
  const gate = async () => {
    try {
      const date = new Date(now())
      if (!Number.isFinite(date.getTime()) || !Number.isFinite(start) || !Number.isFinite(end) ||
          start === end || !Number.isFinite(maxAgeMs) || maxAgeMs < 0) return false
      // Use the Node host's local clock. Start inclusive, end exclusive; no UTC offset.
      const minute = date.getHours() * 60 + date.getMinutes()
      const inWindow = start < end ? minute >= start && minute < end : minute >= start || minute < end
      if (enforce && !inWindow) return false
      const state = JSON.parse(readFileSync(sessionFile, 'utf8'))
      const age = date.getTime() - Date.parse(state.at)
      if (state.schema !== SCHEMA || state.user !== 'BOTP' || !SOURCES.has(state.source) ||
          !Number.isInteger(state.pid) || state.pid <= 0 || typeof state.process_instance !== 'string' ||
          !state.process_instance || !Number.isFinite(age) || age < 0 || age > maxAgeMs) return false
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      let wins
      try {
        const response = await fetchImpl(bridgeUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ args: ['list-windows', '--app', 'irsPOS.exe'] }), signal: controller.signal })
        if (!response.ok) return false
        const outer = await response.json()
        if (outer?.ok !== true) return false
        const inner = typeof outer.out === 'string' ? JSON.parse(outer.out) : outer.out
        if (inner?.ok !== true || !Array.isArray(inner.data)) return false
        wins = inner.data
      } finally { clearTimeout(timer) }
      if (wins.some((w) => /-\s*Login\s*$/i.test(String(w?.title || '')))) {
        invalidateSessionState('login-window-observed', { sessionFile })
        return false
      }
      const irsWins = wins.filter((w) => String(w?.app_name || '').toLowerCase() === 'irspos.exe')
      // Reject ambiguous multi-process IRS desktops as well as restarted processes.
      if (!irsWins.length || irsWins.some((w) => w.process_instance !== state.process_instance || w.pid !== state.pid)) return false
      return irsWins.some((w) => /THIONG JOO/i.test(String(w.title || '')) && w.id &&
        w.minimized === false && w.visible !== false)
    } catch { return false }
  }
  gate.summary = () => `local_window=${startText}->${endText} enforce=${enforce} session_max_age_ms=${maxAgeMs} keeper=enabled(reset owns close/launch/login)`
  return gate
}
