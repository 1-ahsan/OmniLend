import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { capacityStatus, capacityResetPayload } = await import('../src/modules/organizationPolicies/managerCapacity.js')
const { listCapacity, resetCapacity, resetError } = await import('../src/modules/organizationPolicies/services/managerCapacityService.js')

const id = n => '00000000-0000-0000-0000-00000000000' + n
const tenant = id(1), branch = id(2)
const owner = { user: { accountType: 'tenant_owner', tenantId: tenant, permissions: ['manager-limit:view', 'manager-limit:manage', 'manager:view'] }, accessToken: 'owner', expiresAt: Date.now() + 60000 }
const base = '/api/organization-policies/manager-limits'
const now = '2026-12-20T00:00:00Z', later = '2090-01-01T00:00:00Z'
const system = { id: null, source: 'system', configured: false, max_active_managers: null }
const org = { id: id(3), tenant_id: tenant, branch_id: null, configured: true, source: 'tenant',
  max_active_managers: 2, effective_from: now, effective_to: null }
const local = { ...org, id: id(4), branch_id: branch, source: 'branch', max_active_managers: 4, effective_to: later }
const future = { ...local, id: id(5), effective_from: later, effective_to: null }
const cancelled = { ...future, effective_to: later, cancelled_at: now, original_effective_to: null }
const effective = policy => ({ source: policy.source, configured: policy.configured, policy, effectiveAt: now })
const result = policy => ({ ...effective(policy), changed: true, cancelledPolicyIds: [] })
let reply, calls, status
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession(owner)
  calls = []
  status = 200
  reply = result(system)
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer owner')
    calls.push([options.method ?? 'GET', url.replace('https://test.invalid', ''), options.body && JSON.parse(options.body)])
    return Response.json(status === 200 ? { success: true, data: reply } : { message: reply }, { status })
  }
})

test('organization and branch resets use only the selected UUID and authoritative resolution', async () => {
  const cleared = await resetCapacity('default', effective(org))
  assert.equal(cleared.source, 'system')
  assert.equal(cleared.policy.max_active_managers, null)
  assert.deepEqual(calls[0], ['PATCH', base + '/' + org.id + '/reset', { scheduled: 'preserve' }])
  reply = result(org)
  const inherited = await resetCapacity(branch, effective(local), { reason: ' Review ', effectiveFrom: later, tenantId: id(7) })
  assert.equal(inherited.label, 'Inherited organization default')
  assert.deepEqual(calls[1], ['PATCH', base + '/' + local.id + '/reset', { scheduled: 'preserve', reason: 'Review' }])
  reply = { ...result(system), changed: false }
  const retry = await resetCapacity(branch, effective(local), { reason: 'Review' })
  assert.equal(retry.changed, false)
  assert.equal(retry.source, 'system')
})

test('cancellation requires explicit confirmation and accepts only valid reason and mode', async () => {
  for (const draft of [{ scheduled: 'cancel' }, { scheduled: 'unknown' }, { reason: ' ' }, { reason: 'a\0' },
    { reason: 'x'.repeat(501) }, { reason: null }]) await assert.rejects(resetCapacity(branch, effective(local), draft))
  assert.equal(calls.length, 0)
  assert.equal(capacityResetPayload({ reason: 'x'.repeat(500) }).reason.length, 500)
  reply = { ...result(org), cancelledPolicyIds: [future.id] }
  assert.deepEqual((await resetCapacity(branch, effective(local), { scheduled: 'cancel' }, true)).cancelledPolicyIds, [future.id])
  assert.deepEqual(calls[0][2], { scheduled: 'cancel' })
})

test('synthetic, inherited, foreign, expired and scheduled versions cannot be reset', async () => {
  for (const policy of [system, org, future, cancelled, { ...local, tenant_id: id(8) },
    { ...local, branch_id: id(9) }, { ...local, reset_mode: 'preserve' },
    { ...local, effective_from: '2020-01-01T00:00:00Z', effective_to: now }]) {
    await assert.rejects(resetCapacity(branch, effective(policy)))
  }
  await assert.rejects(resetCapacity('all', effective(org)))
  await saveSession({ ...owner, user: { ...owner.user, permissions: ['manager-limit:view'] } })
  await assert.rejects(resetCapacity('default', effective(org)), { status: 403 })
  assert.equal(calls.length, 0)
})

test('capacity conflicts preserve staffing and never trigger secondary writes', async () => {
  status = 409
  reply = 'Branch ' + branch + ' has 3 active managers. Limit: 2.'
  await assert.rejects(resetCapacity(branch, effective(local)), err => /3 active managers.*limit of 2/.test(resetError(err)))
  reply = 'Different reset mode'
  await assert.rejects(resetCapacity(branch, effective(local)), err => /previous reset/.test(resetError(err)))
  for (status of [403, 404, 500]) await assert.rejects(resetCapacity(branch, effective(local)), { status })
  assert.equal(calls.length, 5)
  assert.ok(calls.every(([method, path]) => method === 'PATCH' && path === base + '/' + local.id + '/reset'))
})

test('malformed reset responses never produce synthetic success', async () => {
  for (reply of [null, effective(system), { ...result(system), policy: null }, { ...result(system), changed: 1 },
    { ...result(system), cancelledPolicyIds: [id(6)] }, { ...result(system), cancelledPolicyIds: [null] }]) {
    await assert.rejects(resetCapacity(branch, effective(local)))
  }
})

test('history retains cancellation and reset metadata with exact scope filters and page numbers', async () => {
  reply = { page: 2, limit: 1, items: [cancelled] }
  assert.deepEqual((await listCapacity({ scope: branch, page: 2, limit: 1, history: true })).items, [cancelled])
  assert.equal(calls[0][1], base + '?page=2&limit=1&branchId=' + branch + '&history=true')
  await assert.rejects(listCapacity({ scope: branch, page: 2, limit: 1 }))
  const ended = { ...org, reset_mode: 'cancel', effective_to: later, original_effective_to: null }
  reply = { page: 1, limit: 20, items: [ended] }
  assert.deepEqual((await listCapacity({ scope: 'default', history: true })).items, [ended])
  assert.equal(calls.at(-1)[1], base + '?page=1&limit=20&default=true&history=true')
  for (const item of [system, { ...future, effective_to: later }, { ...cancelled, effective_to: null },
    { ...ended, original_effective_to: 'broken' }]) {
    reply.items = [item]
    await assert.rejects(listCapacity({ history: true }))
  }
})

test('version status uses the server clock and half-open intervals', () => {
  assert.equal(capacityStatus(local, now), 'Current')
  assert.equal(capacityStatus(local, later), 'Expired')
  assert.equal(capacityStatus(future, now), 'Scheduled')
  assert.equal(capacityStatus(future, later), 'Current')
  assert.equal(capacityStatus(cancelled, now), 'Cancelled')
  assert.equal(capacityStatus(local, undefined), 'Status unavailable')
})
