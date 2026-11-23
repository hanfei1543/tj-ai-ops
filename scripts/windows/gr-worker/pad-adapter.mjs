// PAD（Power Automate Desktop）适配器 —— MANUAL 模式双向 IPC 客户端。
//
// 运行模型（避免死锁）：
//   * Node Worker（本进程）常驻轮询 Queue；人工在 PAD Console 点 Run 启动 PAD Main flow。
//   * PAD Main flow 进入「请求-响应循环」：轮询 IPC/req/，执行，写 IPC/resp/，并刷新心跳。
//   * Worker 需要 PAD 时写 req 文件，轮询 resp 文件直到超时——双方只经文件系统异步交互，
//     绝不互相同步等待（Worker 不等 PAD 的锁，PAD 也不等 Worker）。
//
// 四接口：
//   1. isReady()              心跳文件新鲜（PAD Main flow 正在响应循环）才 true。
//   2. saveEntry(task)        写 req(action=saveEntry)，等 PAD 录入草稿，返回 draft。
//   3. commitSave(task,draft) 写 req(action=commitSave)，等 PAD 实际 Save 一次，返回三态结果。
//   4. readBack(task)         不经过 PAD：直接经 bridge 受控 SQL 通道做独立回查，返回 evidence。
//
// 安全语义（对齐 worker-core 七步状态机）：
//   * saveEntry/readBack 抛错 → Worker 转 draft_failed / needs_review。
//   * commitSave 超时/断线/结果不明 → 抛错 → Worker 转 needs_review，绝不重试（重复提交=重复过账）。
//   * isReady()===false → Worker 不 claim（不污染 DB），任务留 Pending。
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, renameSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const DEFAULT_IPC_DIR = 'C:\\Users\\Administrator\\Desktop\\operation\\GR_Queue\\IPC'
const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:9000'

function isoNow() {
  return new Date().toISOString()
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

/** 原子写：先写 .part 再改名，避免 PAD 读到半写文件。 */
function writeAtomic(file, text) {
  const tmp = `${file}.part-${randomUUID()}`
  writeFileSync(tmp, text)
  try { rmSync(file, { force: true }) } catch {}
  renameSync(tmp, file)
}

export function createPadAdapter(config = {}) {
  // config.connected 只反映环境开关 TJ_GR_PAD_CONNECTED；真实就绪由 isReady() 决定。
  const connected = config.connected === true
  const ipcDir = config.ipcDir || DEFAULT_IPC_DIR
  const reqDir = path.join(ipcDir, 'req')
  const respDir = path.join(ipcDir, 'resp')
  const heartbeatFile = path.join(ipcDir, 'heartbeat.json')
  const requestTimeoutMs = Number(config.requestTimeoutMs || 120000)
  const heartbeatMaxAgeMs = Number(config.heartbeatMaxAgeMs || 300000) // PAD 执行长操作期间心跳允许 5 分钟
  const pollMs = Number(config.pollMs || 500)
  const bridgeUrl = config.bridgeUrl || DEFAULT_BRIDGE_URL

  function isConnected() {
    return connected
  }

  function readHeartbeat() {
    try {
      return JSON.parse(readFileSync(heartbeatFile, 'utf8'))
    } catch {
      return null
    }
  }

  /** PAD Main flow 是否在响应循环（心跳新鲜）。同步返回，供 worker-core 直接判 claim。 */
  function isReady() {
    if (!connected) return false
    const hb = readHeartbeat()
    if (!hb || !hb.updated_at) return false
    const age = Date.now() - new Date(hb.updated_at).getTime()
    return Number.isFinite(age) && age >= 0 && age < heartbeatMaxAgeMs
  }

  function ensureDirs() {
    mkdirSync(reqDir, { recursive: true })
    mkdirSync(respDir, { recursive: true })
  }

  /**
   * 经 IPC 向 PAD 发一个请求并等待响应。
   * 返回 resp.result（ok=true）或抛错（明确失败 / 超时=结果不明）。
   */
  async function request(action, taskPayload, draft) {
    ensureDirs()
    const requestId = randomUUID()
    const taskId = taskPayload?.task?.id ?? taskPayload?.task_id ?? null
    const reqPath = path.join(reqDir, `req-${requestId}.json`)
    const respPath = path.join(respDir, `resp-${requestId}.json`)
    const req = {
      schema: 'tj.gr.pad_ipc.v1',
      request_id: requestId,
      task_id: taskId,
      action,
      payload: taskPayload ?? null,
      ...(draft !== undefined && draft !== null ? { draft } : {}),
      created_at: isoNow(),
    }
    writeAtomic(reqPath, JSON.stringify(req))

    const deadline = Date.now() + requestTimeoutMs
    while (Date.now() < deadline) {
      if (existsSync(respPath)) {
        let resp
        try {
          resp = JSON.parse(readFileSync(respPath, 'utf8'))
        } catch (e) {
          throw new Error(`PAD_IPC_BAD_RESPONSE: ${e.message}`)
        }
        try { rmSync(reqPath, { force: true }) } catch {}
        try { rmSync(respPath, { force: true }) } catch {}
        if (resp.ok === true) return resp.result
        throw new Error(`PAD_IPC_${action}_FAILED: ${resp.error || 'unknown error'}`)
      }
      await sleep(pollMs)
    }
    // 超时：结果不明 → 抛错（commitSave 由 worker 转 needs_review，绝不重试）
    throw new Error(`PAD_IPC_TIMEOUT: ${action} (request_id=${requestId}, task_id=${taskId})`)
  }

  /** 未保存录入（草稿）：PAD 录入 IRS 界面但不 Save。 */
  async function saveEntry(task) {
    return request('saveEntry', task, null)
  }

  /** 实际 Save 一次：只能一次。返回三态：{saved:true,...} / {saved:false,error} / 抛错(结果不明)。 */
  async function commitSave(task, draft) {
    return request('commitSave', task, draft)
  }

  /**
   * 独立回查（不经过 PAD）：经 bridge 受控 SQL 通道 post_readback 读回真实 GRN，
   * 再按 worker-core 要求的 evidence 字段映射（逐行对齐 scope.lines）。
   */
  async function readBack(task) {
    const mapping = task?.mapping ?? {}
    const snapshot = task?.approved_event_snapshot ?? {}
    const scopeLines = task?.scope?.lines ?? []
    const poNo = String(mapping.irs_po_no ?? task?.task?.irs_po_no ?? '')
    const acctCode = String(snapshot.supplier_code ?? '')
    const lineCount = scopeLines.length
    if (!poNo) throw new Error('PAD_IPC_READBACK_NO_PO: payload 缺 irs_po_no')

    let bridgeResp
    try {
      const r = await fetch(bridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ args: ['sql', 'post_readback', poNo, acctCode, String(lineCount)] }),
      })
      bridgeResp = await r.json()
    } catch (e) {
      throw new Error(`PAD_IPC_READBACK_BRIDGE_FAIL: ${e?.message || e}`)
    }
    if (bridgeResp?.ok !== true) {
      throw new Error(`PAD_IPC_READBACK_BRIDGE_ERROR: ${bridgeResp?.error || 'unknown'}`)
    }
    const sql = bridgeResp.sql_result
    if (!sql) throw new Error('PAD_IPC_READBACK_EMPTY_SQL: bridge 未返回 sql_result')

    const rows = Array.isArray(sql.rows) ? sql.rows : []
    const docNo = String((sql.match?.distinct_doc_nos ?? [])[0] ?? rows[0]?.GRH_DocNo ?? '').trim()

    const lines = scopeLines.map((sl) => {
      const row = rows.find((r) => String(r.GRD_ItemNo ?? '') === String(sl.item_code ?? ''))
      return {
        line_id: sl.line_id,
        line_no: sl.line_no,
        item_code: sl.item_code,
        description: sl.description ?? null,
        uom: row ? String(row.GRD_UOM ?? '') : String(sl.uom ?? ''),
        qty: row ? String(row.GRD_Quantity ?? '') : String(sl.accepted_qty ?? ''),
        unit_price: row ? String(row.GRD_Price ?? '') : String(sl.unit_price ?? ''),
        sources: (sl.sources ?? []).map((s) => ({
          po_header_id: s.po_header_id ?? null,
          po_line_id: s.po_line_id,
          ordered_qty: String(s.ordered_qty ?? ''),
          accepted_qty: String(s.accepted_qty ?? ''),
        })),
      }
    })

    return {
      bridge_ok: true,
      irs_po_no: poNo,
      irs_grn_no: docNo,
      evidence_ref: `sql-post-readback-${sql.generated_at ?? Date.now()}`,
      source: 'bridge-sql-post-readback',
      saved_at: sql.generated_at ?? isoNow(),
      receive_date: rows[0]?.GRH_PostDate ?? '',
      invoice_date: rows[0]?.GRH_InvoiceDate ?? '',
      irs_invoice_no: rows[0]?.GRH_Reference ?? '',
      supplier_code: rows[0]?.GRH_ACCTCODE ?? acctCode,
      invoice_no: snapshot.invoice_no ?? null,
      delivery_order_no: snapshot.delivery_order_no ?? null,
      lines,
    }
  }

  /**
   * PO 独立回查（不经过 PAD）：经 bridge 受控 SQL 通道 post_readback_po 读回真实 PO，
   * 返回 IRS PO Number（POH_DocNo）+ 明细行（按 scope.lines 逐行镜像）。
   * 与 readBack（GRN 版）对称：走已部署的 post_readback_po 通道，字段名映射 POD/POH。
   */
  async function readBackPo(task) {
    const mapping = task?.mapping ?? {}
    const snapshot = task?.approved_event_snapshot ?? {}
    const poRef = String(mapping.po_ref ?? task?.task?.po_ref ?? snapshot?.po_ref ?? '')
    const acctCode = String(snapshot?.supplier_code ?? mapping?.supplier_code ?? '')
    const scopeLines = task?.scope?.lines ?? task?.lines ?? []
    const lineCount = scopeLines.length
    if (!poRef) throw new Error('PAD_IPC_READBACK_PO_NO_REF: payload 缺 po_ref')

    let bridgeResp
    try {
      const r = await fetch(bridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ args: ['sql', 'post_readback_po', poRef, acctCode, String(lineCount)] }),
      })
      bridgeResp = await r.json()
    } catch (e) {
      throw new Error(`PAD_IPC_READBACK_PO_BRIDGE_FAIL: ${e?.message || e}`)
    }
    if (bridgeResp?.ok !== true) {
      throw new Error(`PAD_IPC_READBACK_PO_BRIDGE_ERROR: ${bridgeResp?.error || 'unknown'}`)
    }
    const sql = bridgeResp.sql_result
    if (!sql) throw new Error('PAD_IPC_READBACK_PO_EMPTY_SQL: bridge 未返回 sql_result')

    const rows = Array.isArray(sql.rows) ? sql.rows : []
    const docNo = String((sql.match?.distinct_doc_nos ?? [])[0] ?? rows[0]?.POH_DocNo ?? '').trim()

    const lines = scopeLines.map((sl) => {
      const row = rows.find((r) => String(r.POD_ItemNo ?? '') === String(sl.item_code ?? ''))
      return {
        line_id: sl.line_id ?? null,
        item_code: sl.item_code ?? null,
        description: row ? String(row.POD_Description ?? '') : (sl.description ?? null),
        uom: row ? String(row.POD_UOM ?? '') : String(sl.uom ?? ''),
        qty: row ? String(row.POD_Quantity ?? '') : String(sl.qty ?? ''),
        unit_price: row ? String(row.POD_Price ?? '') : String(sl.unit_price ?? ''),
      }
    })

    return {
      bridge_ok: true,
      po_ref: poRef,
      irs_po_no: docNo,
      evidence_ref: `sql-post-readback-po-${sql.generated_at ?? Date.now()}`,
      source: 'bridge-sql-post-readback-po',
      saved_at: sql.generated_at ?? isoNow(),
      supplier_code: rows[0]?.POH_ACCTCODE ?? acctCode,
      lines,
    }
  }

  return { isConnected, isReady, saveEntry, commitSave, readBack, readBackPo }
}
