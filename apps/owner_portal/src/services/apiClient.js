import { apiBase } from '../config/api.js'
import { checkExpiry, expire, snapshot, saveSession } from '../modules/auth/session.js'

// Share refreshes only within one authenticated session. Never retry the rejected action.
const refreshes = new WeakMap()

async function refreshPermissions(session) {
  if (snapshot().session !== session) return
  if (refreshes.has(session)) return refreshes.get(session)
  const refresh = (async () => {
    const profile = await apiRequest('/auth/me', { cache: 'no-store' }).catch(() => null)
    if (!profile || snapshot().session !== session) return
    const { user } = session
    const sameOwner = profile?.id === user.id && profile?.tenantId === user.tenantId &&
      profile?.accountType === user.accountType
    const permissions = sameOwner && Array.isArray(profile.permissions) &&
      profile.permissions.every(code => typeof code === 'string') ? profile.permissions : []
    const previous = user.permissions ?? []
    if (previous.length === permissions.length && previous.every(code => permissions.includes(code)) &&
        permissions.every(code => previous.includes(code))) return
    try {
      await saveSession({ ...session, user: { ...user, permissions } })
    } catch {
      if (snapshot().session === session) expire(session.accessToken)
    }
  })().finally(() => refreshes.delete(session))
  refreshes.set(session, refresh)
  return refresh
}

export async function apiRequest(path, { token, body, onServerDate, dataEnvelope = false, flat = false, ...options } = {}) {
  checkExpiry()
  const session = snapshot().session
  if (token === undefined) {
    if (!session || session.mustChangePassword) throw new Error('Sign in to continue.')
    token = session.accessToken
  }
  const headers = new Headers(options.headers)
  if (token) headers.set('Authorization', 'Bearer ' + token)
  if (body) headers.set('Content-Type', 'application/json')

  const url = apiBase() + path
  const controller = new AbortController()
  const cancel = () => controller.abort()
  if (options.signal?.aborted) cancel()
  options.signal?.addEventListener('abort', cancel)
  const timer = setTimeout(cancel, 20000)
  try {
    const response = await fetch(url, {
      ...options, headers, signal: controller.signal, body: JSON.stringify(body),
    }).catch(() => { throw new Error('Unable to reach the server. Check your connection and try again.') })
    if (response.status === 401 && token) expire(token)
    const result = await response.json().catch(() => null)
    if (response.status === 403 && session?.user?.id && session.user.tenantId && !session.mustChangePassword &&
        session.accessToken === token && path !== '/auth/me') {
      await refreshPermissions(session)
    }
    if (flat && response.ok && result && typeof result === 'object' && !Array.isArray(result) &&
        result.success !== false && !Object.hasOwn(result, 'data')) return result
    const accepted = !flat && (dataEnvelope
      ? result?.success !== false && result?.data != null
      : result?.success)
    if (!response.ok || !accepted) {
      const message = response.status === 403
        ? 'You do not have permission to perform this action.'
        : result?.message || 'Request failed. Try again.'
      throw Object.assign(new Error(message), { status: response.status, reason: result?.message })
    }
    onServerDate?.(response.headers?.get('date'))
    return dataEnvelope ? result : result.data
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', cancel)
  }
}
