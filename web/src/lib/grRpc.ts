import { getLang, t } from '@/i18n'
// tj_gr_api 低层调用：PostgREST RPC（p_action / p_data），返回直接 JSON；错误由服务端 raise。
// 只允许在预览 schema（tj_preview）使用：生产环境没有可信身份，GR 入口与 RPC 一律硬禁用。
import { IS_PREVIEW_SCHEMA, supabase } from './supabaseClient'

export const GR_API_FUNCTION = 'tj_gr_api'

/** 生产 public 环境不发任何新 RPC（生产旧界面/旧 API 保持可用，不被暗改） */
export function assertGrRpcEnabled(): void {
  if (!IS_PREVIEW_SCHEMA) {
    throw new Error(
      t('gr.err.rpc_preview_only'),
    )
  }
}

/** 合同错误码 → 界面提示（docs/gr-contract.md §1.2；服务端 message 是 JSON 文本） */
const GR_ERROR_HINTS: Record<string, string> = {
  GR_AUTH_REQUIRED: t('gr.err.auth_required'),
  GR_FORBIDDEN: t('gr.err.forbidden'),
  GR_NOT_MEMBER: t('gr.err.not_member'),
  GR_NOT_FOUND: t('gr.err.not_found'),
  GR_REVISION_CONFLICT: t('gr.err.revision_conflict'),
  GR_STATE: t('gr.err.state'),
  GR_VALIDATION: t('gr.err.validation'),
  GR_INVALID_DECIMAL: t('gr.err.invalid_decimal'),
  GR_DECIMAL_SCALE: t('gr.err.decimal_scale'),
  GR_QTY_MISMATCH: t('gr.err.qty_mismatch'),
  GR_SOURCE_MISMATCH: t('gr.err.source_mismatch'),
  GR_QTY_EXCEEDED: t('gr.err.qty_exceeded'),
  GR_EXCEPTION_NOT_ALLOWED: t('gr.err.exception_not_allowed'),
  GR_MAPPING_REQUIRED: t('gr.err.mapping_required'),
  GR_EXTRA_ASSIGNMENT_REQUIRED:
    t('gr.err.extra_assignment'),
  GR_TASK_STALE: t('gr.err.task_stale'),
  GR_CALLBACK_CONFLICT: t('gr.err.callback_conflict'),
  GR_CALLBACK_OUT_OF_ORDER: t('gr.err.callback_order'),
  GR_PUSH_BLOCKED: t('gr.err.push_blocked'),
  GR_IDEMPOTENCY_CONFLICT: t('gr.err.idempotency'),
  GR_ITEM_DUPLICATE: t('newitem.err.duplicate_short'),
  GR_ITEM_NAME_TOO_LONG: t('newitem.err.name_long_short'),
  GR_ITEM_BELOW_COST: t('newitem.err.below_cost'),
}

/** PostgREST/Supabase 错误转成操作员能看懂的中文，不吞掉服务端原因 */
export class GrApiError extends Error {
  code: string
  detail: unknown

  constructor(code: string, message: string, detail: unknown) {
    super(message)
    this.name = 'GrApiError'
    this.code = code
    this.detail = detail
  }
}

function describeGrError(
  action: string,
  error: { message?: string; code?: string; details?: string },
): GrApiError {
  const rawMessage = error.message ?? ''
  let parsed: { code?: string; message?: string; detail?: unknown } | null = null
  try {
    const candidate = JSON.parse(rawMessage)
    if (candidate && typeof candidate === 'object') parsed = candidate
  } catch {
    /* message 不是 JSON：按纯文本处理 */
  }
  const code = String(parsed?.code ?? error.code ?? '')
  const msg = String(parsed?.message ?? rawMessage)
  const detail = parsed?.detail ?? error.details ?? null

  if (!parsed && /PGRST202|Could not find the function|does not exist/i.test(rawMessage)) {
    return new GrApiError(
      'GR_RPC_MISSING',
      t('gr.err.not_deployed', { fn: GR_API_FUNCTION, action }),
      null,
    )
  }
  const hint = GR_ERROR_HINTS[code]
  // 服务端原文是中文：英文界面不拼进提示里
  const en = getLang() === 'en'
  const shown = (s: string) => !en || !/[\u3000-\u9fff\uff00-\uffef]/.test(s)
  const raw =
    detail === null || detail === undefined ? '' : typeof detail === 'string' ? detail : JSON.stringify(detail)
  const detailText = raw && shown(raw) ? (en ? ` (${raw})` : `（${raw}）`) : ''
  const message = hint ?? t('gr.err.request_rejected', { action })
  return new GrApiError(
    code || 'GR_RPC_ERROR',
    (msg && msg !== hint && shown(msg) ? t('gr.api.err.request_rejected', { hint: message, msg }) : message) + detailText,
    detail,
  )
}

/** 统一 RPC 调用入口：参数名固定 p_action / p_data */
export async function callGrApi<T = unknown>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  assertGrRpcEnabled()
  const { data: result, error } = await supabase.rpc(GR_API_FUNCTION, {
    p_action: action,
    p_data: data,
  })
  if (error) throw describeGrError(action, error)
  return result as T
}
