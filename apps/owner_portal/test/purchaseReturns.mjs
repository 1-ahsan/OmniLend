import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { directory, details, historyPage, permitted, reconciliation } =
  await import('../src/modules/procurement/service.js')
const kind = 'purchase-returns'
const id = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const view = 'purchase_return:view'
const history = 'purchase_return:history'
const actor = permissions => ({ user: { id, tenantId: other, accountType: 'tenant_owner', permissions },
  accessToken: 'mock', expiresAt: Date.now() + 60000 })
const owner = actor([view, history])
process.env.EXPO_PUBLIC_API_URL = 'https://returns.invalid/api'
await saveSession(owner)
const row = { id, branchId: id, vendorId: other, purchaseId: other, status: 'approved' }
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

test('only documented return filters and creation dates are sent', async () => {
  for (const status of ['pending_approval', 'approved', 'rejected']) {
    reply(paged([{ ...row, status }]))
    const filters = { status, branchId: id, vendorId: other, purchaseId: other, from: '2026-01-01', to: '2026-02-01' }
    const page = await directory(kind, { ...filters, page: 2, q: 'omit', actionable: true, fromDate: 'ignored', productId: id })
    assert.equal(page.total, 21)
    assert.equal(url.pathname, '/api/purchase-returns')
    assert.deepEqual(Object.fromEntries(url.searchParams), { ...filters, page: '2', limit: '20' })
  }
})

test('invalid dates, IDs, status and page fail locally', async () => {
  reply({})
  for (const filters of [{ from: '2026-02-29' }, { to: 'bad' }, { from: '2026-02-01', to: '2026-01-01' },
    { purchaseId: '../' }, { status: 'received' }, { page: 0 }])
    await assert.rejects(directory(kind, { page: 1, ...filters }))
  assert.equal(fetch.mock.callCount(), 0)
})

test('rejects mismatched vendor, purchase and page', async () => {
  reply(paged([row]))
  for (const filter of [{ vendorId: id }, { purchaseId: id }, { page: 1 }])
    await assert.rejects(directory(kind, { page: 2, ...filter }))
})

test('return details preserve serialized units and costs', async () => {
  const data = { ...row, units: [{ inventoryUnitId: id, productId: other, purchaseItemId: id,
    unitCost: '0.00', serialNumber: 'S1', imeis: ['01'] }] }
  reply({ data })
  assert.deepEqual(await details(kind, id), data)
  assert.equal(url.pathname, '/api/purchase-returns/' + id)
  await assert.rejects(details(kind, other))
})

test('history requires both permissions, independently of purchase and payment access', async () => {
  assert.equal(permitted(actor([history]), kind, true), false)
  assert.equal(permitted(actor([view]), kind), true)
  assert.equal(permitted(owner, 'purchases'), false)
  assert.equal(permitted(owner, 'vendor-payments'), false)
  reply({})
  await saveSession(actor([view]))
  try {
    await assert.rejects(historyPage(kind, id, 'history', 1), /access/i)
    await assert.rejects(reconciliation(row), /access/i)
    assert.equal(fetch.mock.callCount(), 0)
  } finally {
    await saveSession(owner)
  }
})

test('history retains versions and before/after values', async () => {
  const event = { id, version: 2, event: 'approved', previousValues: { status: 'pending_approval' }, newValues: row }
  reply(paged([event]))
  assert.deepEqual((await historyPage(kind, id, 'history', 2)).rows, [event])
  assert.equal(url.pathname, '/api/purchase-returns/' + id + '/history')
  assert.equal(url.search, '?page=2&limit=20')
  await assert.rejects(historyPage(kind, id, 'corrections', 2))
})

test('pending and rejected returns never request reconciliation', async () => {
  reply({})
  for (const status of ['pending_approval', 'rejected'])
    await assert.rejects(reconciliation({ ...row, status }))
  assert.equal(fetch.mock.callCount(), 0)
})

test('reconciliation passes server amounts and adjustment IDs through unchanged', async () => {
  const data = { previousObligation: '110.00', newObligation: '80.00', previousAllocated: 100, newAllocated: 80,
    releasedAdvance: '20.00', outstanding: 0, changes: [{ paymentId: other, allocationId: id, version: 2,
      previousAmount: '100.00', newAmount: 80, released: 20, reversalId: other, replacementId: null }] }
  reply({ data })
  assert.deepEqual(await reconciliation(row), data)
  assert.equal(url.pathname, '/api/purchase-returns/' + id + '/reconciliation')
  assert.equal(url.search, '')
})

test('server conflict is distinct from a successful empty change list', async () => {
  reply({ message: 'Unavailable' }, 409)
  await assert.rejects(reconciliation(row), { status: 409 })
  reply({ data: { changes: [] } })
  assert.deepEqual((await reconciliation(row)).changes, [])
})
