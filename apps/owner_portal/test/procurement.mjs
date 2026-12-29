import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { amount } = await import('../src/modules/vendors/services/vendorService.js')
const { permitted, directory, historyPage, details, vendorNames, statuses } =
  await import('../src/modules/procurement/service.js')
const id = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const buy = 'purchases'
const pay = 'vendor-payments'
const actor = permissions => ({ user: { id, tenantId: other, accountType: 'tenant_owner', permissions },
  accessToken: 'mock', expiresAt: Date.now() + 60000 })
const owner = actor(['purchase:view', 'vendor_payment:view', 'vendor_payment:history', 'vendor:view'])
process.env.EXPO_PUBLIC_API_URL = 'https://procurement.invalid/api'
await saveSession(owner)
const row = { id, vendorId: id, branchId: other }
const paged = data => ({ data, pagination: { page: 2, limit: 20, total: 21, totalPages: 2 } })
let url
function reply(body, status = 200) {
  globalThis.fetch = mock.fn(async (target, options) => {
    url = new URL(target)
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.body, undefined)
    return Response.json(body, { status })
  })
}

test('purchase directory sends only supported filters and keeps backend totals', async () => {
  reply(paged([row]))
  for (const status of statuses[buy]) {
    const filters = { status, branchId: other, vendorId: id, productId: other, fromDate: '2026-01-01', toDate: '2026-12-31' }
    const result = await directory(buy, { ...filters, q: ' P & 1 ', page: 2, actionable: true, tenantId: id })
    assert.equal(result.total, 21)
    assert.equal(url.pathname, '/api/purchases')
    assert.deepEqual(Object.fromEntries(url.searchParams), { ...filters, q: 'P & 1', page: '2', limit: '20' })
  }
})

test('payments omit reference search, dates, actionable and product filters', async () => {
  reply(paged([row]))
  for (const status of statuses[pay]) {
    const filters = { status, vendorId: id, branchId: other }
    await directory(pay, { ...filters, page: 2, productId: id, q: 'q', actionable: true, fromDate: 'bad', toDate: 'bad' })
    assert.equal(url.pathname, '/api/vendor-payments')
    assert.deepEqual(Object.fromEntries(url.searchParams), { ...filters, page: '2', limit: '20' })
  }
})

test('invalid dates, IDs, pages, statuses and search length fail before dispatch', async () => {
  reply(paged([row]))
  for (const filters of [{ q: 'a'.repeat(101) }, { fromDate: '2026-02-29' },
    { fromDate: '2026-02-01', toDate: '2026-01-01' }, { branchId: 'bad' }, { page: 0 }])
    await assert.rejects(directory(buy, { page: 2, ...filters }))
  await assert.rejects(directory(pay, { page: 2, status: 'received' }))
  await assert.rejects(details(pay, '../'))
  assert.equal(fetch.mock.callCount(), 0)
  await directory(buy, { page: 2, q: 'a'.repeat(100) })
})

test('purchase items, serialized units and return fields survive normalization', async () => {
  const data = { ...row, status: 'received', returnedAmount: '3.40', effectiveObligation: 0,
    returnState: 'PARTIALLY_RETURNED', items: [{ id, productId: other, quantity: 1, subtotal: 10,
      units: [{ serialNumber: 'S', imeis: ['01'] }] }] }
  reply({ data })
  assert.deepEqual(await details(buy, id), data)
  assert.equal(url.pathname, '/api/purchases/' + id)
  await assert.rejects(details(buy, other))
})

test('payment allocations preserve purchase IDs and distinguish null from zero', async () => {
  const allocations = [{ purchaseId: other, amount: '3.40' }]
  for (const availableAdvance of [null, '0.00', 0]) {
    reply({ data: { ...row, allocations, availableAdvance } })
    const data = await details(pay, id)
    assert.equal(url.pathname, '/api/vendor-payments/' + id)
    assert.deepEqual(data.allocations, allocations)
    assert.equal(amount(data.availableAdvance), availableAdvance === null ? '—' : '0.00')
  }
})

test('both correction histories retain before and after values', async () => {
  const entry = { id, reason: 'Correction', previousValues: { amount: 4 }, newValues: { amount: 3 } }
  reply(paged([entry]))
  for (const kind of [buy, pay]) {
    const data = await historyPage(kind, id, 'corrections', 2)
    assert.equal(url.pathname, '/api/' + kind + '/' + id + '/corrections')
    assert.equal(url.search, '?page=2&limit=20')
    assert.deepEqual(data.rows[0], entry)
  }
})

test('allocation history preserves reversal references and versions', async () => {
  const reversal = { id, paymentVersion: 3, reversalOf: other, purchaseReturnId: other, amount: '42.00' }
  reply(paged([reversal]))
  assert.deepEqual((await historyPage(pay, id, 'allocations', 2)).rows, [reversal])
  assert.equal(url.pathname, '/api/vendor-payments/' + id + '/allocations')
  await assert.rejects(historyPage(buy, id, 'allocations', 2))
  await assert.rejects(historyPage(pay, id, 'approve', 2))
})

test('payment view alone cannot request history or purchase records', async () => {
  const limited = actor(['vendor_payment:view'])
  assert.ok(permitted(limited, pay))
  assert.ok(!permitted(actor(['vendor_payment:history']), pay, true))
  assert.ok(permitted(actor(['purchase:view']), buy, true))
  assert.ok(!permitted({ ...owner, mustChangePassword: true }, buy))
  await saveSession(limited)
  try {
    reply({})
    for (const section of ['allocations', 'corrections'])
      await assert.rejects(historyPage(pay, id, section, 1), /access/i)
    await assert.rejects(details(buy, id), /access/i)
    assert.equal(fetch.mock.callCount(), 0)
  } finally {
    await saveSession(owner)
  }
})

test('wrong scope or page fails and 403 remains distinct from an empty list', async () => {
  reply(paged([row]))
  await assert.rejects(directory(pay, { page: 2, vendorId: other }))
  await assert.rejects(directory(buy, { page: 1 }))
  reply({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } })
  assert.equal((await directory(pay, { page: 1 })).total, 0)
  reply({ message: 'Denied' }, 403)
  await assert.rejects(directory(buy, { page: 1 }), { status: 403 })
})

test('vendor lookups deduplicate IDs and ignore foreign records', async () => {
  const signal = new AbortController().signal
  reply({ data: { id, tenantId: other, name: 'Example', isActive: true } })
  assert.equal((await vendorNames([id, id], signal)).get(id), 'Example')
  assert.equal(fetch.mock.callCount(), 1)
  reply({ data: { id, tenantId: id, name: 'Foreign', isActive: true } })
  assert.equal((await vendorNames([id], signal)).size, 0)
})
