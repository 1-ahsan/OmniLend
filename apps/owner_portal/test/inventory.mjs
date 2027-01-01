import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { apiRequest } = await import('../src/services/apiClient.js')
const { canViewInventory, inventoryQuery, inventoryPage, unitDetails, statuses, types } =
  await import('../src/modules/inventory/services/inventoryService.js')
const id = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const user = { accountType: 'tenant_owner', tenantId: id, id: other, permissions: ['inventory:view'] }
const owner = { user, accessToken: 'mock', expiresAt: Date.now() + 60000 }
process.env.EXPO_PUBLIC_API_URL = 'https://inventory.invalid/api'
await saveSession(owner)
let request
function respond(body, status = 200) {
  globalThis.fetch = async (url, options) => {
    request = { url: new URL(url), options }
    return Response.json(body, { status })
  }
}
const page = data => ({ data, pagination: { page: 1, limit: 20, total: data.length, totalPages: data.length ? 1 : 0 } })

test('owner access respects explicit permissions and legacy sessions', async () => {
  assert.ok(canViewInventory(owner))
  assert.ok(!canViewInventory({ user: { ...user, permissions: undefined } }))
  for (const session of [null, { ...owner, mustChangePassword: true },
    { user: { ...user, permissions: [] } }, { user: { ...user, accountType: 'tenant_manager' } }])
    assert.equal(canViewInventory(session), false)
  await saveSession({ ...owner, user: { ...user, permissions: [] } })
  globalThis.fetch = mock.fn()
  try {
    await assert.rejects(inventoryPage('units', {}, 1), /access unavailable/)
    assert.equal(globalThis.fetch.mock.callCount(), 0)
  } finally {
    await saveSession(owner)
  }
})

test('overview retains server totals and only sends supported filters', async () => {
  const row = { productId: id, name: 'Phone', availableQuantity: 3,
    branches: [{ branchId: other, branchName: 'East', availableQuantity: 3 }] }
  respond({ data: [row], pagination: { page: 2, limit: 20, total: 21, totalPages: 2 } })
  const result = await inventoryPage('overview', { q: ' A & B ', branchId: other, productId: id,
    tenantId: id, actorId: id, status: 'SOLD', fromDate: '2026-01-01' }, 2)
  assert.equal(result.total, 21)
  assert.deepEqual(result.rows, [row])
  assert.equal(request.url.pathname, '/api/inventory')
  assert.deepEqual(Object.fromEntries(request.url.searchParams),
    { q: 'A & B', page: '2', limit: '20', productId: id, branchId: other })
  assert.equal(request.options.method ?? 'GET', 'GET')
  assert.equal(request.options.body, undefined)
})

test('units accept all statuses and received dates, omitting empty filters', async () => {
  for (const status of statuses) {
    respond(page([{ id, pendingReturn: true, status }]))
    const data = await inventoryPage('units', { status, q: ' ', fromDate: '2028-02-29', toDate: '2028-03-01' }, 1)
    assert.equal(data.rows[0].pendingReturn, true)
    assert.equal(request.url.pathname, '/api/inventory/units')
    assert.deepEqual(Object.fromEntries(request.url.searchParams),
      { page: '1', limit: '20', status, fromDate: '2028-02-29', toDate: '2028-03-01' })
  }
})

test('invalid dates, identifiers, search length, page and enums fail locally', () => {
  for (const filters of [{ status: 'UNKNOWN' }, { q: 'a'.repeat(101) }, { branchId: 'bad' },
    { fromDate: '2026-02-29' }, { fromDate: '2026-02-02', toDate: '2026-02-01' }])
    assert.throws(() => inventoryQuery('units', filters, 1))
  assert.throws(() => inventoryQuery('overview', {}, 0))
  assert.throws(() => inventoryQuery('movements', { movementType: 'OTHER' }, 1))
})

test('unit details enforce resource identity and retain serial information', async () => {
  const unit = { id, serialNumber: 'A', imeis: ['123'] }
  respond({ data: unit })
  assert.deepEqual(await unitDetails(id), unit)
  assert.equal(request.url.pathname, '/api/inventory/units/' + id)
  await assert.rejects(unitDetails(other), /Unexpected/)
  await assert.rejects(unitDetails('../'), /Invalid/)
})

test('global and unit movement routes retain transitions and restrict history to the selected unit', async () => {
  for (const movementType of types) {
    const row = { id: other, unitId: id, movementType, previousStatus: 'RESERVED', newStatus: 'AVAILABLE' }
    respond(page([row]))
    for (const target of [undefined, id]) {
      const data = await inventoryPage('movements', { movementType, fromDate: '2026-01-01' }, 1, undefined, target)
      assert.deepEqual(data.rows, [row])
      assert.equal(request.url.pathname, '/api/inventory' + (target ? '/units/' + id : '') + '/movements')
      assert.equal(request.url.searchParams.get('movementType'), movementType)
      assert.equal(request.url.searchParams.get('fromDate'), '2026-01-01')
    }
    await assert.rejects(inventoryPage('movements', {}, 1, undefined, other), /Unexpected/)
  }
})

test('empty pages, mismatched pagination and permission errors remain distinct', async () => {
  respond(page([]))
  assert.equal((await inventoryPage('units', {}, 1)).totalPages, 0)
  await assert.rejects(inventoryPage('units', {}, 2), /Unexpected/)
  respond({ message: 'Denied' }, 403)
  await assert.rejects(inventoryPage('units', {}, 1), { status: 403 })
})

test('existing client calls still require success and unwrap data', async () => {
  respond({ data: [] })
  await assert.rejects(apiRequest('/branch'))
  respond({ success: true, data: [] })
  assert.deepEqual(await apiRequest('/branch'), [])
})
