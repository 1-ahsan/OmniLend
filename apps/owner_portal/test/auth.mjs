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

test('top-level grants win, survive restore and fail closed when missing', async () => {
  const data = credentials()
  data.user.permissions = ['branch:view']
  await login({ ...data, permissions: ['inventory:view'] })
  await restoreSession()
  assert.deepEqual(session().user.permissions, ['inventory:view'])
  await logout()
  await login()
  assert.deepEqual(session().user.permissions, [])
})

test('concurrent 403s refresh once and never replay a write', async () => {
  const data = credentials()
  await login({ ...data, permissions: ['sale:view', 'employee:view'] })
  const methods = []
  globalThis.fetch = async (url, options) => {
    methods.push(options.method ?? 'GET')
    if (url.endsWith('/auth/me')) return Response.json({ success: true, data: { ...data.user, permissions: ['sale:view'] } })
    return Response.json({}, { status: 403 })
  }
  await Promise.all([1, 2].map(() => assert.rejects(apiRequest('/branch', { method: 'POST' }), { status: 403 })))
  assert.deepEqual(methods, ['POST', 'POST', 'GET'])
  assert.deepEqual(session().user.permissions, ['sale:view'])
})

test('a late permission refresh cannot revive a signed-out account', async () => {
  const data = credentials()
  await login({ ...data, permissions: ['sale:view'] })
  const started = Promise.withResolvers()
  const result = Promise.withResolvers()
  globalThis.fetch = async url => {
    if (!url.endsWith('/auth/me')) return Response.json({}, { status: 403 })
    started.resolve()
    return result.promise
  }
  const pending = assert.rejects(apiRequest('/branch'), { status: 403 })
  await started.promise
  await logout()
  result.resolve(Response.json({ success: true, data: { ...data.user, permissions: ['employee:view'] } }))
  await pending
  assert.equal(session(), null)
  assert.equal(stored, null)
})

test('legacy stored session without grants requires sign-in', async () => {
  stored = JSON.stringify(credentials())
  await restoreSession()
  assert.equal(session(), null)
  assert.equal(stored, null)
})

test('same grants in another order do not publish a fresh session after 403', async () => {
  const data = credentials()
  await login({ ...data, permissions: ['sale:view', 'payment:view'] })
  const current = session()
  globalThis.fetch = async url => url.endsWith('/auth/me')
    ? Response.json({ success: true, data: { ...data.user, permissions: ['payment:view', 'sale:view'] } })
    : Response.json({}, { status: 403 })
  await assert.rejects(apiRequest('/dashboard', { flat: true }), { status: 403 })
  assert.equal(session(), current)
})

test('flat mode returns unwrapped data only after successful reads', async () => {
  await login()
  const data = { businessDate: '2026-02-01' }
  globalThis.fetch = async () => Response.json(data)
  assert.deepEqual(await apiRequest('/dashboard', { flat: true }), data)
  await assert.rejects(apiRequest('/dashboard'))
  for (const status of [500, 503]) {
    globalThis.fetch = async () => Response.json(data, { status })
    await assert.rejects(apiRequest('/dashboard', { flat: true }), { status })
  }
})

test('directory and policy navigation require scoped grants', async () => {
  const { canOpenDirectory } = await import('../src/modules/auth/ownerRoutes.js')
  const actor = credentials()
  assert.equal(canOpenDirectory(actor, '/branches'), false)
  actor.user.permissions = ['branch:view', 'employee:view', 'salary-policy:view']
  assert.ok(canOpenDirectory(actor, '/branches'))
  assert.ok(canOpenDirectory(actor, '/organization-policies/salary'))
  assert.equal(canOpenDirectory(actor, '/organization-policies/bonus'), false)
  assert.equal(canOpenDirectory(actor, '/employees/salary-history'), false)
  assert.equal(canOpenDirectory({ ...actor, mustChangePassword: true }, '/branches'), false)
})

test('a foreign profile never grants access', async () => {
  const data = credentials()
  await login({ ...data, permissions: ['employee:view'] })
  globalThis.fetch = async url => url.endsWith('/auth/me')
    ? Response.json({ success: true, data: { ...data.user, tenantId: 'foreign', permissions: ['sale:view'] } })
    : Response.json({}, { status: 403 })
  await assert.rejects(apiRequest('/branch'), { status: 403 })
  assert.deepEqual(session().user.permissions, [])
})

const { changePassword, passwordIssue } = await import('../src/modules/auth/authService.js')
const sample = 'x'.repeat(12) + '1'
const change = () => changePassword('old', sample, sample)

test('ordinary change validates password requirements, confirmation and UTF-8 byte limits locally', () => {
  for (const invalid of ['x1', '1'.repeat(12), 'x'.repeat(12), 'é'.repeat(36) + '1']) {
    assert.ok(passwordIssue('old', invalid, invalid))
  }
  assert.equal(passwordIssue('old', sample, sample), '')
  const boundary = 'é'.repeat(35) + '!!'
  assert.equal(passwordIssue('old', boundary, boundary), '')
  assert.ok(passwordIssue(sample, sample, sample))
  assert.ok(passwordIssue('old', sample, sample + 'x'))
})

test('password change replaces credentials and grants, never sends confirmation or stores passwords', async () => {
  await login()
  const original = session().accessToken
  const data = credentials('tenant_owner', 'access', 1800)
  reply({ ...data, permissions: ['sale_draft:view'] })
  assert.equal(await change(), true)
  assert.equal(request.url, 'https://test.invalid/api/auth/change-password')
  assert.equal(request.auth, 'Bearer ' + original)
  assert.deepEqual(request.body, { currentPassword: 'old', newPassword: sample })
  assert.equal(session().accessToken, data.accessToken)
  assert.deepEqual(session().user.permissions, ['sale_draft:view'])
  assert.equal(stored.includes(sample), false)
  expire(original)
  assert.ok(session())
})

test('password change blocks restricted credentials, rejects malformed results and observes auth failures', async () => {
  await login(credentials('tenant_owner', 'replace_password'))
  await assert.rejects(change(), /Sign in/)
  await logout()
  await login()
  reply({}, 400)
  await assert.rejects(change(), /requirements/)
  assert.ok(session())
  reply({}, 401)
  await assert.rejects(change())
  assert.equal(session(), null)
  await login()
  reply({ ...credentials('tenant_manager'), permissions: [] })
  await assert.rejects(change())
  assert.equal(session(), null)
})

test('password change is single-flight and cannot restore a logged-out session', async () => {
  await login()
  const deferred = Promise.withResolvers()
  globalThis.fetch = mock.fn(() => deferred.promise)
  const pending = change()
  await assert.rejects(change(), /already in progress/)
  await logout()
  deferred.resolve(Response.json({ success: true, data: { ...credentials(), permissions: [] } }))
  assert.equal(await pending, false)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(session(), null)
  assert.equal(stored, null)
})
