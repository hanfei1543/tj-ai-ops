import { t } from '@/i18n'
// 统一收货可信身份：Supabase Auth password 登录（仅预览工作流）。
// 角色来自 tj_gr_api('session') 的服务端结果，前端不维护角色表、不硬编码凭据。
import { useCallback, useEffect, useState } from 'react'
import { IS_PREVIEW_SCHEMA, supabase } from './supabaseClient'
import { getSessionInfo } from './tjGrApi'
import { normalizeRoles } from './core/gr-form.js'
import type { GrRole } from '@/types/tjGr'

export interface GrIdentity {
  userId: string
  email: string
  displayName: string
  roles: GrRole[]
}

export const GR_AUTH_AVAILABLE = IS_PREVIEW_SCHEMA

function displayNameOf(user: {
  email?: string | null
  user_metadata?: Record<string, unknown> | null
}): string {
  const meta = user.user_metadata ?? {}
  const fromMeta = [meta.username, meta.full_name, meta.name, meta.display_name].find(
    (v) => typeof v === 'string' && v.trim(),
  ) as string | undefined
  if (fromMeta) return fromMeta.trim()
  const email = user.email ?? ''
  return email.includes('@') ? email.split('@')[0] : email
}

/** 员工用户名 → 内部邮箱（大小写不敏感登录；显示名保留大小写，见 displayNameOf） */
const USERNAME_DOMAIN = 'tj-preview.internal'

export function usernameToEmail(username: string): string {
  const u = username.trim().toLowerCase()
  return u ? `${u}@${USERNAME_DOMAIN}` : ''
}

/** 用户名+密码登录（Supabase Auth）。仅预览环境启用；用户名大小写不敏感 */
export async function signInWithUsername(username: string, password: string): Promise<void> {
  if (!IS_PREVIEW_SCHEMA) {
    throw new Error(t('auth.err.preview_only'))
  }
  const email = usernameToEmail(username)
  if (!email || !password) throw new Error(t('auth.err.missing_credentials'))
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new Error(t('auth.err.login', { msg: error.message }))
}

export async function signOutGr(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  if (error) throw new Error(t('auth.err.logout', { msg: error.message }))
}

/** 读取当前 auth session + 服务端角色；没有登录返回 null */
export async function loadGrIdentity(): Promise<GrIdentity | null> {
  if (!IS_PREVIEW_SCHEMA) return null
  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error(t('auth.err.session', { msg: error.message }))
  const user = data.session?.user
  if (!user) return null

  const info = await getSessionInfo()
  return {
    userId: user.id,
    email: user.email ?? '',
    displayName: displayNameOf(user),
    roles: normalizeRoles(info.roles) as GrRole[],
  }
}

/**
 * 页面用 hook：加载身份、订阅 auth 变化、可手动 refresh。
 * 权限真正由服务器强制，这里只用于显示按钮与文案。
 */
export function useGrIdentity() {
  const [identity, setIdentity] = useState<GrIdentity | null>(null)
  const [loading, setLoading] = useState(IS_PREVIEW_SCHEMA)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!IS_PREVIEW_SCHEMA) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      setIdentity(await loadGrIdentity())
    } catch (e) {
      setError(e instanceof Error ? e.message : t('auth.err.identity'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const { data } = supabase.auth.onAuthStateChange(() => {
      void refresh()
    })
    return () => data.subscription.unsubscribe()
  }, [refresh])

  return { identity, loading, error, refresh }
}
