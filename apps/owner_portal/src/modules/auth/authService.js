import { apiRequest } from '../../services/apiClient.js'
import { ownerSession, saveSession, snapshot } from './session.js'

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
