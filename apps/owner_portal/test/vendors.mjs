import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { canViewVendor, amount, vendorPage, vendorDetails, vendorFinance, entryTypes } =
  await import('../src/modules/vendors/services/vendorService.js')
const id = '00000000-0000-0000-0000-000000000001'
const branchId = '00000000-0000-0000-0000-000000000002'
const user = { id, tenantId: branchId, accountType: 'tenant_owner',
  permissions: ['vendor:view', 'vendor_ledger:view', 'vendor_ledger:outstanding'] }
const session = { user, accessToken: 'mock', expiresAt: Date.now() + 60000 }
const vendor = { id, name: 'Example', tenantId: branchId, isActive: true }
const restricted = permissions => ({ ...session, user: { ...user, permissions } })
process.env.EXPO_PUBLIC_API_URL = 'https://vendors.invalid/api'
await saveSession(session)
const paged = rows => ({ data: rows, pagination: { page: 2, limit: 20, total: 21, totalPages: 2 } })
let url
function reply(body, status = 200) {
  globalThis.fetch = mock.fn(async (target, options) => {
    url = new URL(target)
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.body, undefined)
    return Response.json(body, { status })
  })
}

test('directory filters and server pagination never fetch financial records', async () => {
  reply(paged([vendor]))
  for (const status of ['all', 'active', 'inactive']) {
    const result = await vendorPage({ page: 2, q: ' A & B ', status, tenantId: id })
    assert.equal(result.total, 21)
    assert.equal(url.pathname, '/api/vendors')
    assert.deepEqual(Object.fromEntries(url.searchParams), { q: 'A & B', page: '2', limit: '20', status })
  }
  assert.equal(fetch.mock.callCount(), 3)
})

test('directory rejects invalid filters and mismatched pages', async () => {
  reply(paged([vendor]))
  await vendorPage({ page: 2, q: 'a'.repeat(100) })
  for (const query of [{ page: 1 }, { page: 0 }, { page: 2, status: 'bad' }, { page: 2, q: 'a'.repeat(101) }])
    await assert.rejects(vendorPage(query))
})

test('vendor details and directory enforce tenant and resource identity', async () => {
  reply({ data: vendor })
  assert.deepEqual(await vendorDetails(id), vendor)
  assert.equal(url.pathname, '/api/vendors/' + id)
  await assert.rejects(vendorDetails(branchId))
  await assert.rejects(vendorDetails('../'))
  reply(paged([{ ...vendor, tenantId: id }]))
  await assert.rejects(vendorPage({ page: 2 }))
})

test('outstanding, ledger and basic access are independent', async () => {
  const limited = restricted(['vendor:view', 'vendor_ledger:outstanding'])
  assert.ok(canViewVendor(limited, 'outstanding-purchases'))
  assert.ok(!canViewVendor(restricted(['vendor:view', 'vendor_ledger:view']), 'outstanding-purchases'))
  assert.ok(!canViewVendor(restricted(['vendor_ledger:view']), 'ledger'))
  assert.ok(!canViewVendor({ ...session, mustChangePassword: true }))
  await saveSession(limited)
  try {
    reply({})
    for (const key of ['balance', 'ledger', 'advances', 'delete'])
      await assert.rejects(vendorFinance(id, key, { page: 1 }))
    assert.equal(fetch.mock.callCount(), 0)
  } finally {
    await saveSession(session)
  }
})

test('decimal formatting retains precision, negatives and real zeros without inventing missing amounts', () => {
  assert.equal(amount('1234.50'), amount(1234.5))
  assert.equal(amount('-9007199254740993.01'), '-9,007,199,254,740,993.01')
  assert.equal(amount(0), '0.00')
  for (const value of [null, undefined, '', NaN, false]) assert.equal(amount(value), '—')
})

test('balance uses only branch scope and retains server totals', async () => {
  const row = { branchId, outstanding: '400.00', advance: 10, netPayable: '390.00' }
  reply({ data: { vendorId: id, netPayable: '510.00', branchBreakdown: [row] } })
  const result = await vendorFinance(id, 'balance', { page: 1 })
  assert.equal(url.pathname, '/api/vendors/' + id + '/balance')
  assert.equal(url.search, '')
  assert.equal(result.netPayable, '510.00')
  assert.deepEqual(result.branches, [row])
  await vendorFinance(id, 'balance', { branchId, entryType: 'bad' })
  assert.equal(url.search, '?branchId=' + branchId)
  await assert.rejects(vendorFinance(branchId, 'balance', {}))
})

test('ledger uses all six entry types and preserves running balance on page two', async () => {
  reply(paged([{ id, branchId, debit: 1, credit: 0, runningBalance: '-500.34' }]))
  for (const entryType of entryTypes) {
    const filters = { branchId, entryType, from: '2026-01-01', to: '2026-01-31' }
    const data = await vendorFinance(id, 'ledger', { ...filters, page: 2 })
    assert.equal(url.pathname, '/api/vendors/' + id + '/ledger')
    assert.deepEqual(Object.fromEntries(url.searchParams), { ...filters, page: '2', limit: '20' })
    assert.equal(data.rows[0].runningBalance, '-500.34')
  }
})

test('invalid date ranges, entry types and branch IDs fail before dispatch', async () => {
  reply({})
  for (const filters of [{ from: '2026-02-29' }, { from: '2026-03-01', to: '2026-02-01' },
    { entryType: 'unapproved' }, { branchId: 'bad' }])
    await assert.rejects(vendorFinance(id, 'ledger', { ...filters, page: 1 }))
  assert.equal(fetch.mock.callCount(), 0)
})

test('advances and outstanding purchases accept only branch and paging filters', async () => {
  for (const section of ['advances', 'outstanding-purchases']) {
    reply(paged([{ id, branchId }]))
    await vendorFinance(id, section, { page: 2, branchId, from: 'ignored' })
    assert.equal(url.pathname, '/api/vendors/' + id + '/' + section)
    assert.deepEqual(Object.fromEntries(url.searchParams), { branchId, page: '2', limit: '20' })
    await assert.rejects(vendorFinance(id, section, { page: 2, branchId: id }))
  }
})

test('empty ledger differs from permission denial', async () => {
  reply({ data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } })
  assert.deepEqual((await vendorFinance(id, 'ledger', { page: 1 })).rows, [])
  reply({ message: 'Denied' }, 403)
  await assert.rejects(vendorFinance(id, 'ledger', { page: 1 }), { status: 403 })
})
