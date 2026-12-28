import { apiBase } from '../config/api.js'
import { checkExpiry, expire, snapshot } from '../modules/auth/session.js'

export async function apiRequest(path, { token, body, onServerDate, dataEnvelope = false, ...options } = {}) {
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
    const accepted = dataEnvelope
      ? result?.success !== false && result?.data != null
      : result?.success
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
