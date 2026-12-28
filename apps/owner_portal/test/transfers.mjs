import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { transfers, transferDetails, transferEvents, transferStatuses, canViewTransfers, productNames, branchNames } =
  await import('../src/modules/inventory/services/transferService.js')
const id = '00000000-0000-0000-0000-000000000001'
const second = '00000000-0000-0000-0000-000000000002'
const user = { id, tenantId: second, accountType: 'tenant_owner',
  permissions: ['stock_transfer:view', 'stock_transfer:history', 'inventory:view'] }
const session = { user, accessToken: 'test', expiresAt: Date.now() + 60000 }
const restricted = { ...session, user: { ...user, permissions: ['stock_transfer:view'] } }
process.env.EXPO_PUBLIC_API_URL = 'https://transfers.invalid/api'
await saveSession(session)
const transfer = { id, transferNumber: 'T1', status: 'in_transit',
  items: [{ id, productId: second, quantity: 1 }],
  units: [{ inventoryUnitId: id, productId: second, serialNumber: 'S', imeis: ['01'] }] }
const paged = data => ({ data, pagination: { page: 1, limit: 20, total: data.length, totalPages: data.length ? 1 : 0 } })
let url
function reply(body, status = 200) {
  globalThis.fetch = mock.fn(async (target, options) => {
    url = new URL(target)
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.body, undefined)
    return Response.json(body, { status })
  })
}

test('tenant-wide directory allows only search, status and pagination', async () => {
  reply({ data: [transfer], pagination: { page: 2, limit: 20, total: 21, totalPages: 2 } })
  for (const status of transferStatuses) {
    const result = await transfers({ q: ' East & West ', status, branchId: id, direction: 'in', actionable: true, page: 2 })
    assert.equal(result.total, 21)
    assert.equal(url.pathname, '/api/stock-transfers')
    assert.deepEqual(Object.fromEntries(url.searchParams), { page: '2', limit: '20', status, q: 'East & West' })
  }
})

test('search boundaries, blank filters and invalid pagination', async () => {
  reply(paged([]))
  await transfers({ q: 'a'.repeat(150), page: 1 })
  await transfers({ q: ' ', status: '', page: 1 })
  assert.equal(url.search, '?page=1&limit=20')
  await assert.rejects(transfers({ q: 'a'.repeat(151), page: 1 }))
  await assert.rejects(transfers({ status: 'other', page: 1 }))
  await assert.rejects(transfers({ page: 0 }))
  await assert.rejects(transfers({ page: 2 }), /Unexpected/)
})

test('view-only access does not request restricted history or inventory', async () => {
  assert.equal(canViewTransfers(restricted), true)
  assert.equal(canViewTransfers(restricted, true), false)
  assert.equal(canViewTransfers({ user: { ...user, permissions: ['stock_transfer:history'] } }), false)
  assert.equal(canViewTransfers({ user: { ...user, accountType: 'tenant_manager' } }), false)
  assert.equal(canViewTransfers({ ...session, mustChangePassword: true }), false)
  await saveSession(restricted)
  try {
    reply({ data: transfer })
    await transferDetails(id)
    for (const section of ['history', 'receipt-attempts']) await assert.rejects(transferEvents(id, section, 1), /access/)
    assert.equal((await productNames(transfer, new AbortController().signal)).size, 0)
    assert.equal(fetch.mock.callCount(), 1)
  } finally {
    await saveSession(session)
  }
})

test('transfer identity and serialized units are preserved', async () => {
  reply({ data: transfer })
  assert.deepEqual(await transferDetails(id), transfer)
  assert.equal(url.pathname, '/api/stock-transfers/' + id)
  await assert.rejects(transferDetails(second), /Unexpected/)
  await assert.rejects(transferDetails('../'))
  await assert.rejects(transferEvents(id, 'approve', 1))
})

test('chronological events retain actors and metadata', async () => {
  const event = { version: 1, actorId: id, newStatus: 'approved', createdAt: '2026-01-01', metadata: { reason: 'OK' } }
  reply(paged([{ ...event, version: 2, createdAt: '2026-01-02' }, event]))
  assert.deepEqual((await transferEvents(id, 'history', 1)).rows[0], event)
  assert.equal(url.pathname, '/api/stock-transfers/' + id + '/history')
})

test('receipt inspections preserve all discrepancy categories', async () => {
  const receipt = { outcome: 'DISCREPANCY', missing: ['A'], unexpected: ['B'], mismatched: ['C'],
    damaged: ['D'], observed: [{ serialNumber: 'D', damaged: true, imeis: [] }], notes: 'Damaged' }
  reply(paged([{ id, createdAt: '2026-01-01', receipt }]))
  assert.deepEqual((await transferEvents(id, 'receipt-attempts', 1)).rows[0].receipt, receipt)
  assert.equal(url.pathname, '/api/stock-transfers/' + id + '/receipt-attempts')
})

test('names come only from matching branch and inventory records', async () => {
  const signal = new AbortController().signal
  reply({ success: true, data: [{ id, branch_name: 'East' }] })
  assert.equal((await branchNames(signal)).get(id), 'East')
  reply(paged([{ productId: second, name: 'Phone', branches: [] }]))
  assert.equal((await productNames(transfer, signal)).get(second), 'Phone')
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(url.searchParams.get('productId'), second)
  reply(paged([]))
  assert.equal((await productNames(transfer, signal)).size, 0)
})

test('server permission errors do not become empty results', async () => {
  reply({ message: 'Denied' }, 403)
  await assert.rejects(transferEvents(id, 'history', 1), { status: 403 })
})
