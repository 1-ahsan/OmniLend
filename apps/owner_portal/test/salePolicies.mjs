import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, logout } = await import('../src/modules/auth/session.js')
const { canOpenDirectory } = await import('../src/modules/auth/ownerRoutes.js')
const { dashboardItems } = await import('../src/modules/dashboard/dashboard.js')
const { canManageSalePolicy, effectiveSalePolicy, policyPayload, publishSalePolicy, salePolicyHistory } =
  await import('../src/modules/organizationPolicies/services/salePolicies.js')

const pricing = 'commercial-pricing'
const duration = 'installment-duration'
const grants = [pricing, duration].flatMap(key => [key + ':view', key + ':manage'])
const owner = permissions => ({ user: { accountType: 'tenant_owner', tenantId: 'tenant', permissions },
  accessToken: 'test', expiresAt: Date.now() + 600000 })
const first = '00000000-0000-0000-0000-000000000001'
const second = '00000000-0000-0000-0000-000000000002'
const rates = { minimumCashMarkupPercent: '12.50', minimumInstallmentMarkupPercent: '23.01', minimumDownPaymentPercent: '0' }
const months = { minimumMonths: '3', maximumMonths: '12' }
const range = { minimumMonths: 3, maximumMonths: 12 }
const current = policy => ({ configured: !!policy, source: policy ? 'tenant' : null, policy })
const base = '/api/organization-policies/'
const success = data => Response.json({ success: true, data })
let calls, reply

beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession(owner(grants))
  calls = []
  reply = () => { throw new Error('Unexpected request.') }
  globalThis.fetch = async (url, options) => {
    const method = options.method ?? 'GET'
    calls.push([method, new URL(url).pathname + new URL(url).search, options.body && JSON.parse(options.body)])
    if (method === 'GET') assert.equal(options.cache, 'no-store')
    return reply(method)
  }
})

test('pricing percentages remain strings and exclude unrelated fields', () => {
  assert.deepEqual(policyPayload(pricing, { ...rates, id: first, tenantId: 'foreign' }), rates)
  for (const value of ['', '-1', '1e2', '1.2.3', '12%', '1,2', 'Infinity', null, 12]) {
    assert.throws(() => policyPayload(pricing, { ...rates, minimumCashMarkupPercent: value }))
  }
})

test('durations require ordered positive safe integers, allowing one duration', () => {
  assert.deepEqual(policyPayload(duration, months), range)
  assert.deepEqual(policyPayload(duration, { minimumMonths: '3', maximumMonths: '3' }), { minimumMonths: 3, maximumMonths: 3 })
  for (const value of ['0', '-1', '2.5', '13', '3e1', '9007199254740992', '']) {
    assert.throws(() => policyPayload(duration, { ...months, minimumMonths: value }))
  }
})

for (const [resource, form, body] of [[pricing, rates, rates], [duration, months, range]]) {
  const path = base + resource
  test(resource + ' requires explicit view and manage grants for editor', async () => {
    const route = '/organization-policies/' + resource
    for (const session of [owner([]), owner([resource + ':manage']), { ...owner(grants), mustChangePassword: true },
      { ...owner(grants), user: { ...owner(grants).user, accountType: 'tenant_manager' } }]) {
      await saveSession(session)
      assert.equal(canOpenDirectory(session, route), false)
      await assert.rejects(effectiveSalePolicy(resource), { status: 403 })
      await assert.rejects(salePolicyHistory(resource), { status: 403 })
    }
    const viewer = owner([resource + ':view'])
    await saveSession(viewer)
    assert.ok(canOpenDirectory(viewer, route))
    assert.ok(canOpenDirectory(viewer, '/organization-policies'))
    assert.ok(dashboardItems(viewer).some(item => item.key === 'policies'))
    assert.ok(!canManageSalePolicy(viewer, resource))
    await assert.rejects(publishSalePolicy(resource, null, form), { status: 403 })
    assert.deepEqual(calls, [])
    const layout = readFileSync('app/_layout.jsx', 'utf8')
    assert.ok(layout.includes("guard={canOpenDirectory(session, '" + route + "')}"))
  })

  test(resource + ' reads the current version and preserves history order', async () => {
    const row = { id: first, ...body, effectiveFrom: '2026-01-01', effectiveTo: null }
    reply = () => success(current(row))
    assert.deepEqual((await effectiveSalePolicy(resource)).policy, { id: first, form, effectiveFrom: row.effectiveFrom, effectiveTo: null })
    reply = () => success({ items: [row, { ...row, id: second }], page: 1, limit: 20 })
    assert.deepEqual((await salePolicyHistory(resource)).map(entry => entry.id), [first, second])
    assert.deepEqual(calls, [['GET', path + '/effective', undefined], ['GET', path + '?page=1&limit=20', undefined]])
  })

  test(resource + ' creates the first version or uses the current ID, with exact payloads', async () => {
    for (const id of [null, first]) {
      calls = []
      reply = method => success(method === 'GET' ? current(id && { id, ...body }) : { id: second, ...body })
      assert.equal((await publishSalePolicy(resource, id, { ...form, tenantId: 'unexpected' })).id, second)
      assert.deepEqual(calls, [['GET', path + '/effective', undefined], [id ? 'PUT' : 'POST', path + (id ? '/' + id : ''), body]])
    }
  })
}

test('unsupported shapes, foreign policy and incomplete history are unavailable', async () => {
  for (const data of [null, {}, current({ id: first }), current({ ...rates, id: first, tenant_id: 'foreign' })]) {
    reply = () => success(data)
    await assert.rejects(effectiveSalePolicy(pricing))
  }
  for (const data of [{}, [{ id: first }], [null], [{ ...rates, id: first }, { ...rates, id: first }]]) {
    reply = () => success(data)
    await assert.rejects(salePolicyHistory(pricing))
  }
})

test('stale preflight and server conflict never retry or overwrite a newer version', async () => {
  reply = () => success(current({ ...rates, id: second }))
  await assert.rejects(publishSalePolicy(pricing, first, rates), { status: 409 })
  await assert.rejects(publishSalePolicy(pricing, null, rates), { status: 409 })
  assert.ok(calls.every(([method]) => method === 'GET'))
  reply = method => method === 'GET' ? success(current({ ...rates, id: first })) : Response.json({}, { status: 409 })
  await assert.rejects(publishSalePolicy(pricing, first, rates), { status: 409 })
  assert.equal(calls.filter(([method]) => method !== 'GET').length, 1)
})

test('duplicate taps and sign-out while checking the current policy cannot create a write', async () => {
  const pending = Promise.withResolvers()
  reply = () => pending.promise
  const submission = publishSalePolicy(duration, null, months)
  await assert.rejects(publishSalePolicy(duration, null, months), /in progress/)
  await logout()
  pending.resolve(success(current(null)))
  await assert.rejects(submission, { status: 403 })
  assert.deepEqual(calls, [['GET', base + duration + '/effective', undefined]])
})

test('bad resource, invalid ID and malformed values fail before fetch', async () => {
  await assert.rejects(publishSalePolicy('../other', null, rates))
  await assert.rejects(publishSalePolicy(duration, 'bad', months))
  await assert.rejects(publishSalePolicy(pricing, null, {}))
  assert.equal(calls.length, 0)
})

test('clarified policy limits, decimal precision and history pages', async () => {
  const limits = { ...rates, minimumCashMarkupPercent: '1000.00', minimumDownPaymentPercent: '100.00' }
  assert.deepEqual(policyPayload(pricing, limits), limits)
  for (const extra of [{ minimumCashMarkupPercent: '1000.01' }, { minimumInstallmentMarkupPercent: '0.001' },
    { minimumDownPaymentPercent: '100.01' }]) assert.throws(() => policyPayload(pricing, { ...rates, ...extra }))
  assert.throws(() => policyPayload(duration, { ...months, maximumMonths: '2147483648' }))
  reply = () => success({ items: [], page: 2, limit: 20 })
  assert.deepEqual(await salePolicyHistory(pricing, undefined, 2), [])
  assert.equal(calls[0][1], base + pricing + '?page=2&limit=20')
  await assert.rejects(salePolicyHistory(pricing))
})
