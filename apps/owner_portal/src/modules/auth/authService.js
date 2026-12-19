import { apiRequest } from '../../services/apiClient'
import { ownerSession } from './session'

export async function authenticate(form, token) {
  const password = form.get('password')
  const data = await apiRequest(token ? '/auth/replace-password' : '/auth/login', {
    method: 'POST',
    token: token ?? null,
    body: token ? { newPassword: password } : { email: form.get('email').trim(), password },
  })
  const session = ownerSession(data)
  if (!session) throw new Error('A valid tenant owner account is required.')
  return session
}
