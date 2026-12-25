import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

let stored
mock.module('expo-secure-store', { namedExports: {
  getItemAsync: async () => stored,
  setItemAsync: async (_, value) => { stored = value },
  deleteItemAsync: async () => { stored = null },
} })
const { restoreSession, logout, snapshot, checkExpiry, expire } = await import('../src/modules/auth/session.js')
const { authenticate } = await import('../src/modules/auth/authService.js')
const { apiRequest } = await import('../src/services/apiClient.js')
const { validId } = await import('../src/modules/branches/services/branchService.js')

process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api/'
const session = () => snapshot().session
function credentials(accountType = 'tenant_owner', purpose = 'access', seconds = 900) {
  const user = { id: 'u', tenantId: 't', accountType }
  const payload = { ...user, exp: Date.now() / 1000 + seconds, purpose }
  const accessToken = 'test.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.test'
  return { user, accessToken, mustChangePassword: purpose === 'replace_password' }
}

let request
function reply(data, status = 200) {
  globalThis.fetch = async (url, options) => {
    request = { url, auth: options.headers.get('Authorization'), body: JSON.parse(options.body || '{}') }
    return Response.json({ success: status === 200, data }, { status })
  }
}
async function login(data = credentials()) {
  reply(data)
  await authenticate(' owner@example.invalid ', 'test')
}

beforeEach(async () => { await logout() })

test('owner login, bearer, launch restore and logout', async () => {
  await login()
  assert.equal(request.url, 'https://test.invalid/api/auth/login')
  assert.equal(request.auth, null)
  assert.deepEqual(request.body, { email: 'owner@example.invalid', password: 'test' })
  const saved = stored
  assert.equal(JSON.parse(saved).password, undefined)
  await logout()
  assert.equal(stored, null)
  stored = saved
  await restoreSession()
  await apiRequest('/branch')
  assert.equal(request.auth, 'Bearer ' + JSON.parse(saved).accessToken)
  await logout()
  await assert.rejects(apiRequest('/branch'), /Sign in/)
})

test('non-owners and mismatched user rejected', async () => {
  for (const role of ['tenant_user', 'tenant_manager', 'platform_admin', 'data_operator']) {
    await assert.rejects(login(credentials(role)), /owner account/)
  }
  const data = credentials()
  data.user.tenantId = 'different'
  await assert.rejects(login(data), /owner account/)
  assert.equal(stored, null)
})

test('restricted session survives launch and can only replace password', async () => {
  await login(credentials('tenant_owner', 'replace_password'))
  const restricted = session().accessToken
  await restoreSession()
  assert.equal(session().mustChangePassword, true)
  await assert.rejects(apiRequest('/branch'), /Sign in/)
  reply(credentials())
  await authenticate('', 'replacement-test')
  assert.equal(request.url, 'https://test.invalid/api/auth/replace-password')
  assert.equal(request.auth, 'Bearer ' + restricted)
  assert.deepEqual(request.body, { newPassword: 'replacement-test' })
  assert.equal(session().mustChangePassword, false)
  expire(restricted)
  assert.ok(session())
})

test('403 keeps session, authenticated 401 clears it', async () => {
  await login()
  reply(null, 403)
  await assert.rejects(apiRequest('/branch'), /permission/)
  assert.ok(session())
  reply(null, 401)
  await assert.rejects(apiRequest('/branch'), { status: 401 })
  assert.equal(session(), null)
})

test('expired and malformed sessions cannot restore', async () => {
  for (const value of [credentials('tenant_owner', 'access', -1), { user: {} }]) {
    stored = JSON.stringify(value)
    await restoreSession()
    assert.equal(session(), null)
  }
})

test('expiry while running clears secure storage', async t => {
  await login()
  t.mock.method(Date, 'now', () => session().expiresAt + 1)
  await checkExpiry()
  assert.equal(stored, null)
  assert.equal(session(), null)
})

test('preserved branch UUID validation', () => {
  assert.equal(validId('00000000-0000-0000-0000-000000000000'), true)
  assert.equal(validId('bad'), false)
})

test('malformed stored JSON and missing server configuration fail closed', async () => {
  stored = '{'
  await restoreSession()
  assert.equal(session(), null)
  const url = process.env.EXPO_PUBLIC_API_URL
  delete process.env.EXPO_PUBLIC_API_URL
  try {
    await assert.rejects(login(), /EXPO_PUBLIC_API_URL/)
  } finally {
    process.env.EXPO_PUBLIC_API_URL = url
  }
})
