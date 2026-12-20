import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { canManageSalary, versionActions, resetPayload, successorPayload } =
  await import('../src/modules/organizationPolicies/salaryPolicy.js')
const { listPolicies, policyDetails, publishPolicy, resetPolicy } =
  await import('../src/modules/organizationPolicies/services/salaryService.js')

const id = n => '00000000-0000-0000-0000-00000000000' + n
const base = '/api/organization-policies/salary-policies'
const now = '2026-07-01T10:00:00Z'
const later = '2027-02-28T19:00:00Z'
const tenant = { id: id(1), designation_id: null, min_salary: '1.00', max_salary: '100.00',
  effective_from: '2026-01-01T00:00:00Z', effective_to: null, created_at: now }
const specific = { ...tenant, id: id(2), designation_id: id(3) }
const future = { ...tenant, id: id(4), effective_from: later }
const cancelled = { ...future, cancelled_at: now, effective_to: later, original_effective_to: null }
const system = { id: null, source: 'system', configured: false, min_salary: '0.00', max_salary: null }
const form = { timing: 'now', minSalary: '0', maxSalary: '9999999999.99', designationId: id(8), tenantId: id(9) }
const wrap = (policy, effectiveAt = now) => ({ source: policy.source ?? (policy.designation_id ? 'designation' : 'tenant'),
  configured: policy.id !== null, policy, effectiveAt })
const current = row => ({ ...wrap(row), row })
const owner = { user: { accountType: 'tenant_owner', permissions: ['salary-policy:manage'] },
  accessToken: 'owner', expiresAt: Date.now() + 600000 }
let calls, respond

beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession(owner)
  calls = []
  globalThis.fetch = async (url, options) => {
    const { pathname, search } = new URL(url)
    const method = options.method ?? 'GET'
    const body = options.body && JSON.parse(options.body)
    calls.push([method, pathname + search, body])
    const data = respond(method, pathname, search)
    return typeof data === 'number' ? Response.json({ message: 'Conflict' }, { status: data })
      : Response.json({ success: true, data })
  }
})

test('immediate and dated successors submit only bounds and optional tenant date', async () => {
  for (const [row, scheduled] of [[tenant, false], [specific, true]]) {
    const draft = scheduled ? { ...form, timing: 'date', date: '2027-03-01', timezone: 'Asia/Karachi' } : form
    respond = (method, path) => path.includes('attendance') ? { policy: { timezone: draft.timezone } }
      : method === 'GET' ? wrap(row, scheduled ? later : now)
        : { ...row, id: id(5), effective_from: scheduled ? later : now, min_salary: '0.00', max_salary: form.maxSalary }
    assert.equal((await publishPolicy(row, draft)).id, id(5))
    assert.deepEqual(calls.at(-1), ['PUT', base + '/' + row.id, { minSalary: '0', maxSalary: form.maxSalary,
      ...(scheduled && { effectiveFrom: draft.date }) }])
    if (scheduled) assert.equal(calls.at(-2)[1], base + '/effective?designationId=' + row.designation_id + '&at=2027-03-01')
  }
})

test('immutable closed versions, synthetic defaults and cancelled rows cannot be published or reset', async () => {
  const expired = { ...tenant, effective_to: now }
  for (const row of [system, expired, cancelled]) {
    await assert.rejects(publishPolicy(row, form))
    await assert.rejects(resetPolicy(row, current(row), {}))
  }
  assert.equal(calls.length, 0)
  const bounded = { ...tenant, effective_to: later }
  assert.deepEqual(versionActions(bounded, current(bounded)), { publish: false, reset: true, scheduled: false })
  assert.deepEqual(versionActions(future, current(tenant)), { publish: true, reset: false, scheduled: true })
  await assert.rejects(resetPolicy(future, current(tenant), {}))
  await assert.rejects(publishPolicy(bounded, form))
  assert.equal(calls.length, 0)
})

test('invalid limits, calendar boundaries, reset mode and reason are rejected', () => {
  for (const fields of [{ minSalary: '-1' }, { maxSalary: '10000000000' }, { minSalary: '0.001' },
    { maxSalary: null }, { timing: 'date', date: '2027-02-29' }]) assert.throws(() => successorPayload({ ...form, ...fields }))
  for (const args of [{ scheduled: 'unknown' }, { reason: '  ' }, { reason: 'x'.repeat(501) }]) {
    assert.throws(() => resetPayload(args))
  }
  assert.equal(resetPayload({ reason: 'x'.repeat(500) }).reason.length, 500)
})

test('preserve is the default and repeated reset uses the latest authoritative fallback', async () => {
  for (const [row, fallback, changed] of [[tenant, system, true], [specific, tenant, true], [specific, system, false]]) {
    respond = () => ({ ...wrap(fallback), changed, cancelledPolicyIds: [] })
    const result = await resetPolicy(row, current(row), { effectiveFrom: later })
    assert.deepEqual(calls.at(-1), ['PATCH', base + '/' + row.id + '/reset', { scheduled: 'preserve' }])
    assert.equal(result.row.id, fallback.id)
    assert.equal(result.changed, changed)
    assert.equal(result.label, fallback.id ? 'Inherited tenant default' : 'System default')
  }
})

test('cancelling later versions requires explicit confirmation and returns their IDs', async () => {
  const options = { scheduled: 'cancel', reason: ' Review ', designationId: specific.designation_id }
  await assert.rejects(resetPolicy(tenant, current(tenant), options))
  assert.equal(calls.length, 0)
  respond = () => ({ ...wrap(system), changed: true, cancelledPolicyIds: [future.id] })
  const result = await resetPolicy(tenant, current(tenant), options, true)
  assert.deepEqual(result.cancelledPolicyIds, [future.id])
  assert.deepEqual(calls[0][2], { scheduled: 'cancel', reason: 'Review' })
  respond = () => ({ ...wrap(system), policy: null, changed: true, cancelledPolicyIds: [] })
  await assert.rejects(resetPolicy(tenant, current(tenant), {}))
})

test('stale preflight, concurrent writes and forbidden operations never trigger fallback writes', async () => {
  respond = () => wrap({ ...tenant, effective_to: later })
  await assert.rejects(publishPolicy(tenant, form), { status: 409 })
  assert.equal(calls.length, 1)
  for (const status of [403, 404, 409, 500]) {
    respond = method => method === 'GET' ? wrap(tenant) : status
    await assert.rejects(publishPolicy(tenant, form), { status })
    await assert.rejects(resetPolicy(tenant, current(tenant), {}), { status })
  }
  assert.equal(calls.filter(([method]) => method !== 'GET').length, 8)
  for (const user of [{ accountType: 'manager' }, { accountType: 'tenant_owner', permissions: [] }]) {
    await saveSession({ ...owner, user })
    assert.equal(canManageSalary({ user }), false)
    await assert.rejects(publishPolicy(tenant, form), { status: 403 })
    await assert.rejects(resetPolicy(tenant, current(tenant), {}), { status: 403 })
  }
  assert.equal(calls.length, 13)
})

test('history pages keep scope, cancelled intervals and scheduled successors distinct', async () => {
  respond = () => ({ items: [cancelled], page: 2, limit: 10 })
  assert.deepEqual((await listPolicies({ history: true, page: 2, limit: 10, designationId: id(3) })).items, [cancelled])
  assert.equal(calls[0][1], base + '?page=2&limit=10&designationId=' + id(3) + '&history=true')
  const bounded = { ...tenant, effective_to: later }
  respond = (_, path) => path === base ? { items: [bounded, future, { ...cancelled, id: id(6) }], page: 1, limit: 100 }
    : path.endsWith('/effective') ? wrap(bounded) : bounded
  const result = await policyDetails(tenant.id, new AbortController().signal)
  assert.deepEqual(result.scheduled, [future])
  assert.equal(calls.at(-1)[1], base + '?page=1&limit=100&default=true&history=true')
})
