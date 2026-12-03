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

/**
 * 把 SQL 读回的 datetime（如 2026-11-24T00:00:00.0000000）归一化成纯日期 YYYY-MM-DD，
 * 与网站快照 approved_event_snapshot 的 date 字段（tj_gr_date_text 产出 YYYY-MM-DD）逐字节对齐。
 * 非日期或空值原样返回（空串留给 verify 判「收货日期必填」fail-closed）。
 */
function dateOnly(v) {
  const s = String(v ?? '')
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s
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
      // 字段语义（2026-11-26 用户纠正定案）：
      //   * IRS 的 Invoice Date（GRH_InvoiceDate）= 网站「收货日期 receive_date」→ 映射到 receive_date；
      //   * Post Date（GRH_PostDate）写死（几号开 IRS 就几号），不做比对；
      //   * 网站发票日期 invoice_date 不填（IRS 无对应独立字段）→ evidence.invoice_date 恒 null。
      receive_date: dateOnly(rows[0]?.GRH_InvoiceDate),
      invoice_date: null,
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
    // bridge 的 sql 通道对「文档未找到」返回 ok=false + code=4，但仍带 sql_result（row_count=0）。
    // 对 PO 而言零行是合法结果（预先存在检查用）；只有 sql_result 缺失才是通道错误。
    const sql = bridgeResp?.sql_result
    if (!sql) {
      if (bridgeResp?.ok !== true) {
        throw new Error(`PAD_IPC_READBACK_PO_BRIDGE_ERROR: ${bridgeResp?.error || 'unknown'}`)
      }
      throw new Error('PAD_IPC_READBACK_PO_EMPTY_SQL: bridge 未返回 sql_result')
    }

    const rows = Array.isArray(sql.rows) ? sql.rows : []
    const rawDocNos = Array.isArray(sql.match?.distinct_doc_nos) ? sql.match.distinct_doc_nos : null

    // 零行是明确证据：返回空数组（不给任何输入回填），由上层判定「IRS 尚无此单」。
    if (rows.length === 0) {
      return {
        bridge_ok: true,
        po_ref: null,
        irs_po_no: null,
        doc_nos: [],
        row_count: 0,
        expected_line_count: lineCount,
        evidence_ref: `sql-post-readback-po-${sql.generated_at ?? Date.now()}`,
        source: 'bridge-sql-post-readback-po',
        saved_at: sql.generated_at ?? isoNow(),
        supplier_code: null,
        lines: [],
      }
    }

    // 全部 SQL 行必须自带 POH_DocNo / POH_Reference / POH_ACCTCODE：
    // 缺字段意味着无法把行绑定到真实单据 -> 直接拒绝，绝不拿输入 mapping 回填。
    const header = rows.map((r, i) => {
      const docNo = String(r.POH_DocNo ?? '').trim()
      const poRefRow = String(r.POH_Reference ?? '').trim()
      const acct = String(r.POH_ACCTCODE ?? '').trim()
      if (!docNo || !poRefRow || !acct) {
        throw new Error(
          `PAD_IPC_READBACK_PO_HEADER: 第 ${i + 1} 行缺 POH_DocNo/POH_Reference/POH_ACCTCODE（拒绝用输入回填）`,
        )
      }
      return { docNo, poRef: poRefRow, acct }
    })
    const docNos = [...new Set(header.map((h) => h.docNo))]
    const poRefs = [...new Set(header.map((h) => h.poRef))]
    const accts = [...new Set(header.map((h) => h.acct))]

    // bridge 的 match 汇总与逐行实际值必须一致；不一致说明证据不可信。
    if (rawDocNos) {
      const declared = [...new Set(rawDocNos.map((x) => String(x).trim()).filter(Boolean))].sort()
      const actual = [...docNos].sort()
      if (JSON.stringify(declared) !== JSON.stringify(actual)) {
        throw new Error(
          `PAD_IPC_READBACK_PO_DOCS: bridge match.distinct_doc_nos=${JSON.stringify(declared)} 与 SQL 行单号=${JSON.stringify(actual)} 不一致`,
        )
      }
    }

    // 只有全行唯一时才给出单个值；多值保持 null，绝不取首行猜一个。
    const docNo = docNos.length === 1 ? docNos[0] : null
    const poRefOut = poRefs.length === 1 ? poRefs[0] : null
    const acctOut = accts.length === 1 ? accts[0] : null

    // 只映射真实返回的明细行；缺失的行绝不回填期望输入（否则会把「没查到」伪装成「核对通过」）。
    // 每行保留自身 header 字段，由 po-worker-core.verifyPoReadBackEvidence 逐行核对一致性。
    const lines = rows.map((r, i) => ({
      line_id: null,
      item_code: String(r.POD_ItemNo ?? ''),
      description: r.POD_Description == null ? null : String(r.POD_Description),
      uom: String(r.POD_UOM ?? ''),
      qty: r.POD_Quantity == null ? null : String(r.POD_Quantity),
      unit_price: r.POD_Price == null ? null : String(r.POD_Price),
      doc_no: header[i].docNo,
      po_ref: header[i].poRef,
      acct_code: header[i].acct,
    }))

    return {
      bridge_ok: true,
      po_ref: poRefOut,
      irs_po_no: docNo,
      doc_nos: docNos,
      row_count: rows.length,
      expected_line_count: lineCount,
      evidence_ref: `sql-post-readback-po-${sql.generated_at ?? Date.now()}`,
      source: 'bridge-sql-post-readback-po',
      saved_at: sql.generated_at ?? isoNow(),
      supplier_code: acctOut,
      lines,
    }
  }

  /**
   * 读 IRS 当前登录账户（经 bridge 只读通道，不碰 PAD/IRS 界面）。
   * 返回 true 仅当确认为机器人账户 BOTP；读不到/桥不可达/非 BOTP → false（fail-closed）。
   * worker 在 claim 前调用：非 true 一律不领取（waiting_account），绝不干扰店员正常使用。
   */
  async function isBotpLoggedIn() {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    let r
    try {
      r = await fetch(bridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ args: ['irs_user'] }),
        signal: controller.signal,
      })
    } catch {
      return false
    } finally {
      clearTimeout(timer)
    }
    let resp = null
    try { resp = await r.json() } catch { return false }
    if (resp?.ok !== true) return false
    // 判定依据：主窗口标题栏文本含 BOTP（大小写不敏感）。标题不含用户时 fail-closed → false。
    const title = String(resp.title ?? resp.out ?? '').toUpperCase()
    return title.includes('BOTP')
  }

  return { isConnected, isReady, isBotpLoggedIn, saveEntry, commitSave, readBack, readBackPo }
}

/**
 * 只读探测 bridge 是否部署了 post_readback_po 通道（能力检查，不是配置开关）。
 * 用不存在的引用 PO-000000 查一次：通道存在 → 返回 sql_result（非 null）；未知模式/桥不可达 → false。
 * 注意：探测用不存在的 PO，bridge 会以 code=4（文档未找到）返回，但仍带 sql_result；故以 sql_result 非空判通道存在，不要求 ok===true。
 * 绝不写库、绝不保存；worker 在 PO 保存之前用它决定是否允许动作。
 */
export async function probePoReadbackChannel({ bridgeUrl = DEFAULT_BRIDGE_URL, fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await fetchImpl(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ args: ['sql', 'post_readback_po', 'PO-000000', '0000', '1'] }),
      signal: controller.signal,
    })
    const body = await r.json().catch(() => null)
    return body?.sql_result != null
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
