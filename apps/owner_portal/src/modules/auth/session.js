import { startDraftSession } from '../../drafts/store.js'
import { toByteArray } from 'base64-js'
import * as storage from 'expo-secure-store'

const key = 'omnilend.owner'
const listeners = new Set()
let state = { ready: false, session: null, notice: '' }
let pending = Promise.resolve()

export const snapshot = () => state
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function publish(session, notice = '') {
  startDraftSession(session?.user)
  state = { ready: true, session, notice }
  listeners.forEach(listener => listener())
}

export function ownerSession(data) {
  const { accessToken, user, mustChangePassword } = data ?? {}
  if (user?.accountType !== 'tenant_owner' || !user.tenantId || !user.id) return null
  let claims
  try {
    const parts = accessToken.split('.')
    if (parts.length !== 3 || parts.some(part => !part)) return null
    const payload = parts[1]
    const bytes = toByteArray(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))
    claims = JSON.parse(String.fromCharCode(...bytes))
  } catch {
    return null
  }
  if (!Number.isFinite(claims?.exp) || claims.exp * 1000 <= Date.now() ||
      claims.id !== user.id || claims.tenantId !== user.tenantId ||
      claims.accountType !== user.accountType ||
      (claims.purpose && !['access', 'replace_password'].includes(claims.purpose))) return null

  const grants = Object.hasOwn(data, 'permissions') ? data.permissions : user.permissions
  const permissions = Array.isArray(grants) && grants.every(code => typeof code === 'string') ? grants : []
  return {
    accessToken, user: { ...user, permissions }, expiresAt: claims.exp * 1000,
    mustChangePassword: Boolean(mustChangePassword || user.mustChangePassword ||
      claims.purpose === 'replace_password'),
  }
}

export async function restoreSession() {
  try {
    const raw = await storage.getItemAsync(key)
    if (!raw) return publish(null)
    const saved = JSON.parse(raw)
    const session = ownerSession(saved)
    if (session && (session.mustChangePassword || Array.isArray(saved.user.permissions) ||
        Array.isArray(saved.permissions))) return publish(session)
    await storage.deleteItemAsync(key)
    publish(null, 'Your session expired. Sign in again.')
  } catch {
    publish(null, 'Could not restore your session. Sign in again.')
  }
}

export async function saveSession(session) {
  const write = pending.then(() => storage.setItemAsync(key, JSON.stringify(session)))
  pending = write.catch(() => {})
  try {
    const current = pending
    await write
    if (current === pending) publish(session)
  } catch {
    throw new Error('Could not save your session securely. Try again.')
  }
}

export function logout(notice = '') {
  publish(null, notice)
  pending = pending.then(() => storage.deleteItemAsync(key))
    .catch(() => publish(null, 'Could not clear secure storage. Clear app data before sharing this device.'))
  return pending
}

export function expire(token) {
  if (token && snapshot().session?.accessToken === token) {
    return logout('Your session expired. Sign in again.')
  }
}

export function checkExpiry() {
  const session = snapshot().session
  if (session && session.expiresAt <= Date.now()) return expire(session.accessToken)
}
