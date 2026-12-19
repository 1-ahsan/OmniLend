import { restoreSession } from '../modules/auth/session'

const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

export async function apiRequest(path, { token = restoreSession()?.accessToken, body, ...options } = {}) {
  const headers = new Headers(options.headers)
  if (token) headers.set('Authorization', 'Bearer ' + token)
  if (body) headers.set('Content-Type', 'application/json')

  const response = await fetch(base + path, {
    ...options, headers, body: JSON.stringify(body),
  }).catch(() => { throw new Error('Unable to reach the server. Try again.') })

  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.success) {
    if (response.status === 401 && token) {
      window.dispatchEvent(new CustomEvent('owner:unauthorized', { detail: token }))
    }
    const message = response.status === 403
      ? 'You do not have permission to perform this action.'
      : result?.message || 'Request failed. Try again.'
    const error = new Error(message)
    error.status = response.status
    throw error
  }
  return result.data
}
