import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { changeManagerLifecycle } = await import('../src/modules/managers/services/managerService.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const calls = []
let response
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  calls.length = 0
  response = { id }
  globalThis.fetch = async (url, options) => {
    calls.push([url.slice(process.env.EXPO_PUBLIC_API_URL.length), JSON.parse(options.body)])
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    assert.equal(options.method, 'PATCH')
    assert.equal(options.cache, 'no-store')
    return response instanceof Response ? response : Response.json({ success: true, data: response })
  }
})

test('lifecycle uses employee ID and only termination sends a reason', async () => {
  for (const action of ['deactivate', 'reactivate', 'terminate']) {
    assert.equal(await changeManagerLifecycle(id, action, '  Departure  '), undefined)
  }
  assert.deepEqual(calls, [
    ['/manager/' + id + '/deactivate', {}],
    ['/manager/' + id + '/reactivate', {}],
    ['/employees/' + id + '/terminate', { reason: 'Departure' }],
  ])
})

test('requires valid ID, allowed action and nonblank termination reason up to 1000 characters', async () => {
  for (const reason of ['', '   ', 'a'.repeat(1001), 'a\0b']) {
    await assert.rejects(changeManagerLifecycle(id, 'terminate', reason), /reason/)
  }
  for (const action of ['delete', 'lock', 'unlock', 'rehire']) {
    await assert.rejects(changeManagerLifecycle(id, action), /action/)
  }
  await assert.rejects(changeManagerLifecycle('bad', 'reset-password'), /ID/)
  assert.equal(calls.length, 0)
  await changeManagerLifecycle(id, 'terminate', 'a'.repeat(1000))
  assert.equal(calls.length, 1)
})

test('reset and provisioned reactivation return only fresh credential fields', async () => {
  const credentials = {
    temporaryPassword: 'test-only', temporaryPasswordExpiresAt: new Date(Date.now() + 60000).toISOString(),
    mustChangePassword: true,
  }
  response = { id, ...credentials, password_hash: 'excluded', salary: 'excluded' }
  for (const action of ['reset-password', 'reactivate']) {
    assert.deepEqual(await changeManagerLifecycle(id, action), credentials)
  }
  assert.deepEqual(calls[0], ['/manager/' + id + '/reset-password', {}])
  assert.equal(await changeManagerLifecycle(id, 'deactivate'), undefined)
  for (const invalid of [{ temporaryPasswordExpiresAt: 'invalid' }, { temporaryPasswordExpiresAt: new Date(0).toISOString() },
    { mustChangePassword: false }, { temporaryPassword: '' }]) {
    response = { id, ...credentials, ...invalid }
    await assert.rejects(changeManagerLifecycle(id, 'reset-password'), /no usable password/)
  }
})

test('handles lifecycle restrictions, protects server details and preserves centralized expiry', async () => {
  for (const [status, message, pattern] of [
    [400, 'Login email required', /email/], [403, 'private', /permission/],
    [404, 'Branch unavailable', /branch/], [404, 'Active designation unavailable', /designation/],
    [409, 'Account unavailable', /locked/], [409, 'Rehire required', /rehire/],
    [409, 'Active manager limit exceeded', /limit/], [409, 'Invalid employment transition', /conflicts/],
    [422, 'below_minimum', /minimum/], [500, 'private', /confirm/], [401, 'Unauthorized', /Unauthorized/],
  ]) {
    response = Response.json({ success: false, message }, { status })
    await assert.rejects(changeManagerLifecycle(id, 'reactivate'), error =>
      error.status === status && pattern.test(error.message) && !error.message.includes('private'))
    assert.equal(!!snapshot().session, status !== 401)
  }
})
