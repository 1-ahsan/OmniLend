import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { changeAssignment, loadManagers, transferTime } = await import('../src/modules/managers/services/managerService.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const branch = id.replace(/1$/, '2')
const transfer = id.replace(/1$/, '3')
const path = '/employees/' + id
let calls
let routes
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  calls = []
  routes = {}
  globalThis.fetch = async (url, options) => {
    const endpoint = url.slice(process.env.EXPO_PUBLIC_API_URL.length)
    calls.push([endpoint, options.method, options.body && JSON.parse(options.body)])
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    const data = routes[endpoint]
    const status = typeof data === 'number' ? data : options.method === 'POST' ? 201 : 200
    return Response.json({ success: status < 400, data, message: 'Active manager limit exceeded' }, { status })
  }
})

test('assignment, transfer and cancellation use exact employee endpoints and body allowlists', async () => {
  await changeAssignment(id, 'assign', branch)
  await changeAssignment(id, 'schedule', branch, '  Rotation  ')
  await changeAssignment(id, 'cancel', transfer)
  assert.deepEqual(calls, [
    [path + '/assign-branch', 'PATCH', { branchId: branch }],
    [path + '/transfers', 'POST', { destinationBranchId: branch, reason: 'Rotation' }],
    [path + '/transfers/' + transfer + '/cancel', 'PATCH', {}],
  ])
})

test('invalid IDs, unsupported removal and bad reasons never reach transport', async () => {
  for (const args of [['bad', 'assign', branch], [id, 'cancel', 'bad'], [id, 'remove', branch],
    [id, 'schedule', branch, ' '], [id, 'schedule', branch, 'a'.repeat(1001)], [id, 'assign', null]]) {
    await assert.rejects(changeAssignment(...args))
  }
  assert.equal(calls.length, 0)
})

test('time display uses the effective tenant policy, fallback zone or explicit UTC', () => {
  const instant = '2026-05-01T04:00:00.000Z'
  const policies = [{ effective_from: '2026-05-01', timezone: 'America/New_York' },
    { effective_from: '2026-01-01', effective_to: '2026-05-01', timezone: 'UTC' }]
  assert.equal(transferTime(instant, policies), '2026-05-01 · 00:00:00 · America/New_York')
  assert.equal(transferTime('2025-01-01T19:00:00Z', []), '2025-01-02 · 00:00:00 · Asia/Karachi')
  assert.match(transferTime(instant), /04:00:00 GMT/)
})

test('overdue pending and failed transfers never replace current branch or infer sign-in access', async () => {
  routes['/manager/' + id] = { id, role: 'manager', name: 'Sam', branch_id: branch, login_eligible: false, account_status: 'active' }
  routes['/branch'] = [{ id: branch, branch_name: 'North', status: 'active', code: 'N' }]
  routes[path + '/transfers'] = ['pending', 'failed'].map(status => ({
    id: transfer, status, source_branch_id: branch, destination_branch_id: id, effective_at: '2020-01-01T00:00:00Z',
    failure_reason: status === 'failed' ? 'Branch unavailable' : null,
  }))
  routes['/organization-policies/attendance-policies?history=true&limit=100&page=1'] = 403
  const data = await loadManagers(id)
  assert.equal(data.rows[0].branch.name, 'North')
  assert.equal(data.rows[0].loginEligible, false)
  assert.equal(data.transfers[0].status, 'pending')
  assert.equal(data.transfers[0].destination.name, 'Branch unavailable')
  assert.match(data.transfers[0].effectiveLabel, /GMT/)
  assert.equal(data.transfers[1].failure, 'Branch unavailable')
  routes[path + '/transfers'] = 403
  const restricted = await loadManagers(id)
  assert.equal(restricted.transfers, null)
  assert.match(restricted.warning, /restricted/)
})

test('assignment failures preserve authorization and expire only on 401', async () => {
  for (const [status, message] of [[400, /Check/], [403, /permission/], [404, /available/],
    [409, /capacity/], [422, /salary/], [500, /confirm/], [401, /./]]) {
    routes[path + '/assign-branch'] = status
    await assert.rejects(changeAssignment(id, 'assign', branch), error => error.status === status && message.test(error.message))
    assert.equal(!!snapshot().session, status !== 401)
  }
})
