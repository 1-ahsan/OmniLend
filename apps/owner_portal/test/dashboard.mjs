import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: {} })
const { createDashboard, dashboardItems, readTotal } = await import('../src/modules/dashboard/dashboard.js')
const { rememberDirectory } = await import('../src/modules/dashboard/directoryCounts.js')

const owner = permissions => ({ user: { accountType: 'tenant_owner', tenantId: 'test', permissions } })
const purchases = owner(['purchase:view'])
const all = owner(['branch:view', 'manager:view', 'employee:view', 'vendor:view', 'stock_transfer:view',
  'purchase:view', 'vendor_payment:view', 'purchase_return:view'])
const total = value => ({ data: [{}], pagination: { total: value } })

test('guarded sessions and explicit denials produce no cards or requests', async () => {
  const request = mock.fn()
  for (const session of [null, owner(), owner([]), { ...all, mustChangePassword: true },
    { user: { ...all.user, accountType: 'tenant_manager' } }]) {
    const board = createDashboard(session, () => {}, request)
    assert.deepEqual(board.items, [])
    await board.refresh()
  }
  assert.equal(request.mock.callCount(), 0)
})

test('each operational indicator opens its status-filtered route and requests only one record', async () => {
  const calls = []
  const board = createDashboard(all, () => {}, async (path, options) => {
    calls.push(path)
    assert.equal(options.dataEnvelope, true)
    return total(4)
  })
  await board.refresh()
  const records = board.items.filter(item => item.group === 'attention')
  assert.equal(records.length, 4)
  for (const [key, route, status] of [
    ['stock-transfers', '/inventory/transfers', 'discrepancy'],
    ['purchases', '/purchases', 'pending_approval'],
    ['vendor-payments', '/vendor-payments', 'pending_approval'],
    ['purchase-returns', '/purchase-returns', 'pending_approval'],
  ]) {
    const item = records.find(row => row.key === key)
    assert.deepEqual(item.href, { pathname: route, params: { status } })
    assert.equal(item.route, route)
    assert.ok(calls.includes('/' + key + '?status=' + status + '&page=1&limit=1'))
  }
  assert.ok(calls.includes('/vendors?status=active&page=1&limit=1'))
  assert.ok(calls.includes('/employees?page=1&limit=1'))
  assert.equal(calls.length, 7)
  assert.equal(calls.filter(path => path === '/branch/overview').length, 1)
})

test('permissions restrict shortcuts independently from count requests', async () => {
  const session = owner(['inventory:view', 'vendor_payment:view', 'holiday:view', 'designation:view'])
  const request = mock.fn(async () => total(0))
  const board = createDashboard(session, () => {}, request)
  assert.deepEqual(board.items.map(item => item.key).sort(), ['designations', 'inventory', 'policies', 'vendor-payments'])
  await board.refresh()
  assert.equal(request.mock.callCount(), 2)
  assert.equal(dashboardItems(owner(['vendor:view']))[0].href.params.status, 'active')
})

test('unavailable and malformed totals never appear as zero or page lengths', () => {
  assert.equal(readTotal('employees', { data: { items: [{}] } }), null)
  assert.equal(readTotal('employees', { data: { items: [], total: 0 } }), 0)
  assert.equal(readTotal('employees', { data: { total: 98 } }), 98)
  for (const value of [null, -1, 1.5, '0', undefined]) assert.equal(readTotal('vendors', total(value)), null)
  assert.equal(readTotal('vendors', total(0)), 0)
  assert.equal(readTotal('purchases', total(452)), 452)
})

test('one overview request supplies independent branch and assigned manager counts', async () => {
  const session = owner(['branch:view', 'manager:view'])
  const values = {}
  const request = mock.fn(async () => ({ data: { totalBranches: 3, assignedManagers: 0 } }))
  const board = createDashboard(session, (key, value) => { values[key] = value }, request)
  rememberDirectory(session, 'managers', [{}, {}])
  await board.refresh()
  assert.equal(request.mock.callCount(), 1)
  assert.equal(request.mock.calls[0].arguments[0], '/branch/overview')
  assert.equal(values.branches.count, 3)
  assert.equal(values.managers.count, 0)
  assert.equal(readTotal('managers', { data: { totalBranches: 3 } }), null)
})

test('failed overview never presents cached total managers as assigned', async () => {
  const session = owner(['branch:view', 'manager:view'])
  const values = {}
  rememberDirectory(session, 'branches', [])
  rememberDirectory(session, 'managers', [{}])
  await createDashboard(session, (key, value) => { values[key] = value }, async () => {
    throw new Error('offline')
  }).refresh()
  assert.deepEqual(values.branches, { count: 0, cached: true })
  assert.equal(values.managers.error, true)
})

test('manager-only sessions never call branch overview or fetch the full directory', async () => {
  const session = owner(['manager:view'])
  const request = mock.fn()
  let result
  const update = (_, value) => { result = value }
  rememberDirectory(session, 'managers', [])
  await createDashboard(session, update, request).refresh()
  assert.deepEqual(result, { count: 0, cached: true })
  await createDashboard(owner(['manager:view']), update, request).refresh()
  assert.equal(result.count, null)
  assert.equal(request.mock.callCount(), 0)
})

test('one failed source is isolated and retries independently', async () => {
  const values = {}
  let fail = true
  const request = mock.fn(async path => {
    if (fail && path.startsWith('/purchases?')) throw new Error('offline')
    return total(9)
  })
  const board = createDashboard(owner(['purchase:view', 'vendor:view']), (key, value) => { values[key] = value }, request)
  await board.refresh()
  assert.equal(values.purchases.error, true)
  assert.equal(values.vendors.count, 9)
  fail = false
  await board.refresh('purchases')
  assert.equal(values.purchases.count, 9)
  assert.equal(request.mock.callCount(), 3)
})

test('overlapping refreshes share one request and later refreshes fetch fresh totals', async () => {
  let calls = 0
  let value
  const board = createDashboard(purchases, (_, state) => { value = state }, async () => total(++calls))
  await Promise.all([board.refresh(), board.refresh(), board.refresh('purchases')])
  assert.equal(value.count, 1)
  await board.refresh()
  assert.equal(value.count, 2)
})

test('stale responses after blur cannot replace a refocused result', async () => {
  let value
  const pending = []
  const board = createDashboard(purchases, (_, state) => { value = state },
    (_, { signal }) => new Promise(resolve => pending.push({ signal, resolve })))
  const old = board.refresh()
  await Promise.resolve()
  board.cancel()
  assert.ok(pending[0].signal.aborted)
  const fresh = board.refresh()
  await Promise.resolve()
  pending[1].resolve(total(3))
  await fresh
  pending[0].resolve(total(99))
  await old
  assert.equal(value.count, 3)
})

test('authenticated mount starts without a focus event and coalesces subsequent focus', async () => {
  const { startDashboard } = await import('../src/modules/dashboard/dashboard.js')
  const listeners = new Map()
  const nav = { addListener(event, callback) {
    listeners.set(event, callback)
    return () => listeners.delete(event)
  } }
  const values = {}
  const request = mock.fn(async () => total(7))
  const board = createDashboard(purchases, (key, state) => { values[key] = state }, request)
  const lifecycle = startDashboard(board, nav)
  await lifecycle.initial
  assert.deepEqual(values.purchases, { count: 7 })
  listeners.get('focus')()
  assert.equal(request.mock.callCount(), 1)
  listeners.get('blur')()
  listeners.get('focus')()
  await board.refresh()
  assert.equal(request.mock.callCount(), 2)
  lifecycle.stop()
  assert.equal(listeners.size, 0)
})

test('restored owner starts fresh after login screen cleanup and failure ends loading', async () => {
  const { startDashboard } = await import('../src/modules/dashboard/dashboard.js')
  const nav = { addListener: () => () => {} }
  const values = {}
  const request = mock.fn(async path => {
    if (path.startsWith('/vendors')) throw new Error('offline')
    return total(0)
  })
  const board = createDashboard(owner(['purchase:view', 'vendor:view']), (key, value) => { values[key] = value }, request)
  const first = startDashboard(board, nav)
  first.stop()
  const restored = startDashboard(board, nav)
  await Promise.all([first.initial, restored.initial])
  assert.deepEqual(values.purchases, { count: 0 })
  assert.deepEqual(values.vendors, { error: true })
  assert.equal(request.mock.callCount(), 2)
  restored.stop()
})

const snapshot = {
  businessDate: '2026-01-02', asOf: '2026-01-01T19:01:00.000Z',
  sales: { todayAmount: '9999999999999999.01', todayCount: 2 },
  collections: { todayAmount: '0.00' },
  cashCustody: { managerAmount: '10.00' },
  branches: [{ branchId: 'one', branchName: 'North', collections: { todayAmount: '0.00' } }],
}

test('owner totals are exact, distinct and permission scoped, including branch comparisons', async () => {
  const { ownerMetrics } = await import('../src/modules/dashboard/metrics.js')
  const result = ownerMetrics(owner(['branch:view', 'payment:view', 'sale:view']), snapshot)
  assert.deepEqual(result.rows, [['Sales today', '9999999999999999.01'], ['Sales count today', '2'], ['Collections today', '0.00']])
  assert.deepEqual(result.branches[0].rows, [['Collections today', '0.00']])
  assert.deepEqual(ownerMetrics(owner(['payment:view']), snapshot).branches, [])
  assert.deepEqual(ownerMetrics(owner(['payment:view']), { ...snapshot, collections: { todayAmount: 0 } }).rows,
    [['Collections today', 'Unavailable']])
  assert.throws(() => ownerMetrics(owner([]), snapshot))
  assert.throws(() => ownerMetrics(owner(['inventory:view']), snapshot))
})

test('flat overview failures discard stale metrics and can be retried separately', async () => {
  const session = owner(['sale:view'])
  let state
  let fail = false
  const board = createDashboard(session, (_, value) => { state = value }, async (path, options) => {
    assert.equal(path, '/dashboard')
    assert.equal(options.flat, true)
    assert.equal(options.cache, 'no-store')
    if (fail) throw Object.assign(new Error('unavailable'), { status: 503 })
    return snapshot
  })
  await board.refresh()
  assert.equal(state.metrics.rows[1][1], '2')
  fail = true
  await board.refresh()
  assert.deepEqual(state, { error: true })
  fail = false
  await board.refresh('metrics')
  assert.equal(state.session, session)
})

test('omitted custody fields stay hidden while malformed present fields are unavailable', async () => {
  const { ownerMetrics } = await import('../src/modules/dashboard/metrics.js')
  const session = owner(['cash_handover:view'])
  assert.deepEqual(ownerMetrics(session, snapshot).rows, [['Manager custody', '10.00']])
  assert.deepEqual(ownerMetrics(session, { ...snapshot, cashCustody: { operatorAmount: null } }).rows,
    [['Operator custody', 'Unavailable']])
})
