import { apiRequest } from '../../services/apiClient.js'
import { expire, ownerSession, saveSession, snapshot } from './session.js'

export async function authenticate(email, password) {
  const token = snapshot().session?.accessToken
  const data = await apiRequest(token ? '/auth/replace-password' : '/auth/login', {
    method: 'POST',
    token: token ?? null,
    body: token ? { newPassword: password } : { email: email.trim(), password },
  })
  if (snapshot().session?.accessToken !== token) return
  const session = ownerSession(data)
  if (!session) throw new Error('A valid tenant owner account is required.')
  await saveSession(session)
}

export function passwordIssue(currentPassword, newPassword, confirmation) {
  if (!currentPassword || !newPassword || !confirmation) return 'Complete all three password fields.'
  if (newPassword !== confirmation) return 'The new passwords do not match.'
  if (newPassword === currentPassword) return 'Choose a password different from the current one.'
  const characters = Array.from(newPassword)
  const bytes = characters.reduce((count, character) => {
    const code = character.codePointAt(0)
    return count + (code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4)
  }, 0)
  if (characters.length < 12 || bytes > 72 || !/\p{L}/u.test(newPassword) || !/[\p{Nd}\p{P}\p{S}]/u.test(newPassword)) {
    return 'Use at least 12 characters with letters and a digit, punctuation or symbol, up to 72 bytes.'
  }
  return ''
}

const changing = new WeakSet()

export async function changePassword(currentPassword, newPassword, confirmation) {
  const original = snapshot().session
  if (original?.user?.accountType !== 'tenant_owner' || !original.user.tenantId ||
      original.mustChangePassword || !original.accessToken) throw new Error('Sign in to change your password.')
  const issue = passwordIssue(currentPassword, newPassword, confirmation)
  if (issue) throw new Error(issue)
  if (changing.has(original)) throw new Error('A password change is already in progress.')
  changing.add(original)
  try {
    const data = await apiRequest('/auth/change-password', {
      method: 'POST', body: { currentPassword, newPassword },
    })
    if (snapshot().session !== original) return false
    const updated = ownerSession(data)
    if (!updated || updated.mustChangePassword || updated.user.id !== original.user.id ||
        updated.user.tenantId !== original.user.tenantId || updated.accessToken === original.accessToken ||
        !Array.isArray(data.permissions)) throw new Error('Unverified replacement credentials.')
    await saveSession(updated)
    return snapshot().session === updated
  } catch (error) {
    if (error.status === 400) throw new Error('Check the password requirements and choose a different password.')
    if (error.status === 403) throw new Error('Password change is unavailable for this session.')
    if (snapshot().session === original) await expire(original.accessToken)
    throw new Error('Password change could not be confirmed. Sign in again.')
  } finally {
    changing.delete(original)
  }
}
