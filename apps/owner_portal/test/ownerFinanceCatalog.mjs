import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, logout } = await import('../src/modules/auth/session.js')
const { canOpenDirectory } = await import('../src/modules/auth/ownerRoutes.js')
const { financePage, financeDetail, financeReceipt, balances, custodians, money } = await import('../src/modules/finance/finance.js')
const { products, catalogDetail, plans, canCatalog, productPayload, planPayload, saveCatalog } = await import('../src/modules/catalog/catalog.js')
const id = n => '00000000-0000-0000-0000-00000000000' + n
const grants = ['sale:view', 'payment:view', 'cash_handover:view', 'branch:view', 'employee:view',
  ...['product', 'installment-plan'].flatMap(kind => ['view', 'create', 'update', 'delete'].map(act => kind + ':' + act))]
const login = (permissions = grants, accountType = 'tenant_owner') => saveSession({ accessToken: 'fixture', expiresAt: Date.now() + 300000,
  user: { accountType, id: id(1), tenantId: id(2), permissions } })
const branchId = id(3), saleId = id(4), operatorId = id(5), managerId = id(6)
const sale = { id: saleId, branchId, status: 'approved', outstanding: '22.00', overdue: true }
const payment = { id: id(7), branchId, saleId, status: 'confirmed', amount: '32.00', receivedBy: operatorId }
const handover = { id: id(8), branchId, status: 'confirmed', amount: '31.00', operatorId, managerId }
const page = { page: 1, limit: 20, totalPages: 2, total: 25 }
const product = { id: id(3), tenantId: id(2), name: 'Washer', isActive: true }
const plan = { id: id(4), productId: product.id, tenantId: id(2), name: 'Four months', approvalStatus: 'approved',
  monthlyInstallment: '25.00', baseAmount: '100.00', noOfInstallments: 4 }
const filters = { page: 1, active: 'true', search: '  Washer  ' }
let calls, respond
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await login()
  calls = []
  respond = (data, pagination, status = 200) => {
    globalThis.fetch = async (url, options) => {
      calls.push({ path: url.split('/api')[1], method: options.method || 'GET', body: options.body && JSON.parse(options.body) })
      return Response.json({ data, pagination, success: status < 400 }, { status })
    }
  }
  respond(null)
})

test('route protection and action grants restrict financial reads and catalog writes', async () => {
  for (const route of ['finance', 'catalog']) {
    assert.ok(readFileSync('app/_layout.jsx', 'utf8').includes("guard={canOpenDirectory(session, '/" + route + "')}"))
    assert.equal(canOpenDirectory(null, '/' + route), false)
  }
  for (const [permissions, role] of [[grants, 'tenant_manager'], [[], 'tenant_owner']]) {
    await login(permissions, role)
    await assert.rejects(products(filters), { status: 403 })
    await assert.rejects(financePage({ kind: 'sales', page: 1 }), { status: 403 })
  }
  await login(['product:view'])
  await assert.rejects(plans(product.id), { status: 403 })
  await assert.rejects(saveCatalog({ kind: 'product', action: 'delete', productId: product.id }), { status: 403 })
  assert.equal(canCatalog({ user: { permissions: grants } }, 'installment-plan', 'approve'), false)
  assert.equal(calls.length, 0)
})

test('sales use authorized branch and overdue filters, closed and invalid scopes fail visibly', async () => {
  respond([sale], page)
  const query = { kind: 'sales', page: 1, branchId, overdue: true }
  assert.equal((await financePage(query)).more, true)
  assert.equal(calls[0].path, '/sales?page=1&limit=20&branchId=' + branchId + '&overdue=true')
  await assert.rejects(financePage({ ...query, branchId: managerId }))
  respond([{ ...sale, tenantId: operatorId }], page)
  await assert.rejects(financePage(query))
  respond(null, null, 503)
  await assert.rejects(financePage(query), { status: 503 })
  assert.equal(money('99999999999999999999.00'), '99999999999999999999.00')
  assert.equal(money(0), 'Unavailable')
  assert.equal(money('0.00'), '0.00')
})

test('sale detail binds each installment to its sale', async () => {
  const line = { id: id(8), saleId, installmentNo: 1, dueDate: '2026-11-30', overdue: true }
  const query = { kind: 'sales', recordId: saleId }
  respond({ ...sale, installments: [line] })
  assert.deepEqual((await financeDetail(query)).installments, [line])
  const ownerLine = { ...line }
  delete ownerLine.saleId
  respond({ ...sale, installments: [ownerLine] })
  assert.deepEqual((await financeDetail(query)).installments, [ownerLine])
  respond({ ...sale, id: id(9), installments: [ownerLine] })
  await assert.rejects(financeDetail(query))
  respond({ ...sale, installments: [{ ...line, saleId: id(9) }] })
  await assert.rejects(financeDetail(query))
})

test('confirmed payments are never mixed with recorded or reversed receipts', async () => {
  const query = { kind: 'payments', page: 1, saleId }
  respond([payment], page)
  assert.equal((await financePage(query)).rows[0].id, payment.id)
  assert.equal(calls[0].path, '/payments?page=1&limit=20&status=confirmed&saleId=' + saleId)
  for (const status of ['recorded', 'reversed', 'voided']) {
    const row = { ...payment, status }
    respond([row], page)
    await assert.rejects(financePage(query))
    await assert.rejects(financeReceipt({ kind: 'payments', row }))
  }
})

test('receipt lines preserve down payment and installment fields and verify linkage', async () => {
  const receipt = { type: 'payment', transactionId: payment.id, saleId, branchId, receivedBy: operatorId,
    amount: payment.amount, confirmedAt: '2026-11-01T00:00:00Z', lines: [{ kind: 'down_payment', amount: '20.00' },
      { kind: 'installment', amount: '12.00', installmentNo: 1, dueDate: '2026-11-30', installmentAmount: '25.00' }] }
  const query = { kind: 'payments', row: payment }
  respond(receipt)
  assert.deepEqual(await financeReceipt(query), receipt)
  assert.equal(calls[0].path, '/payments/' + payment.id + '/receipt')
  for (const override of [{ lines: undefined }, { lines: [{ kind: 'upfront' }] }, { transactionId: id(9) },
    { branchId: managerId }, { receivedBy: managerId }, { amount: '33.00' }]) {
    respond({ ...receipt, ...override })
    await assert.rejects(financeReceipt(query))
  }
})

test('handovers use hasMore and verify both custodians on confirmed receipts', async () => {
  const kind = 'cash-handovers'
  respond([handover], { page: 1, limit: 20, hasMore: false })
  assert.equal((await financePage({ kind, page: 1 })).more, false)
  const receipt = { type: 'cash_handover', transactionId: handover.id, branchId, operatorId,
    receivedBy: managerId, amount: handover.amount, confirmedAt: '2026-11-01T00:00:00Z' }
  respond(receipt)
  assert.deepEqual(await financeReceipt({ kind, row: handover }), receipt)
  respond({ ...receipt, receivedBy: operatorId })
  await assert.rejects(financeReceipt({ kind, row: handover }))
  assert.ok(calls.every(call => call.method === 'GET'))
})

test('balances use branch and one employee, applying the right operator or manager filter', async () => {
  for (const [role, employeeId] of [['manager', managerId], ['operator', operatorId]]) {
    const query = { kind: 'cash-handovers', branchId, role, employeeId }
    respond({ branchId, [role + 'Id']: employeeId, custody: '32.00' })
    assert.equal((await balances(query)).custody, '32.00')
    assert.equal(calls.at(-1).path, '/cash-handovers/balances?branchId=' + branchId + '&' + role + 'Id=' + employeeId)
    respond({ items: [{ id: employeeId, name: 'Example', branch_id: branchId, role }] })
    const staff = await custodians({ branchId, role, page: 1 }, new AbortController().signal)
    assert.deepEqual(staff.rows, [{ id: employeeId, name: 'Example' }])
  }
  respond({ branchId, operatorId, amount: '21.00' })
  await balances({ kind: 'payments', branchId, role: 'operator', employeeId: operatorId })
  assert.equal(calls.at(-1).path, '/payments/balance?branchId=' + branchId + '&operatorId=' + operatorId)
  await assert.rejects(balances({ kind: 'payments', branchId, role: 'manager', employeeId: managerId }))
  await assert.rejects(balances({ kind: 'payments', branchId, role: 'operator', employeeId: managerId }))
})

test('catalog filters, product details and product-scoped plan routes reject foreign rows', async () => {
  respond([product], page)
  assert.equal((await products(filters)).more, true)
  assert.equal(calls[0].path, '/product?page=1&limit=20&search=Washer&isActive=true')
  respond(product)
  assert.deepEqual(await catalogDetail(product.id), product)
  respond([plan])
  assert.deepEqual(await plans(product.id), [plan])
  assert.equal(calls.at(-1).path, '/product/' + product.id + '/installment-plans')
  respond(plan)
  assert.deepEqual(await catalogDetail(product.id, plan.id), plan)
  await assert.rejects(catalogDetail(managerId, plan.id))
  respond([{ ...product, tenantId: id(9) }], page)
  await assert.rejects(products(filters))
})

test('catalog writes retain exact terms and enforce model attribute shape and limits', async () => {
  for (const value of ['0', '0.0001', '-1', '1e5', '10000000000.00', 1]) {
    assert.throws(() => planPayload({ ...plan, monthlyInstallment: value }))
  }
  for (const value of ['0', '1.1', '2147483648']) assert.throws(() => planPayload({ ...plan, noOfInstallments: value }))
  for (const value of ['null', '[]', '{']) assert.throws(() => productPayload({ name: 'Example', modelAttributes: value }))
  respond(product)
  await saveCatalog({ kind: 'product', action: 'create', form: { name: ' Washer ', modelAttributes: '{"size":"L"}' } })
  assert.deepEqual(calls[0], { method: 'POST', path: '/product', body: { name: 'Washer', modelAttributes: { size: 'L' } } })
  respond(plan)
  await saveCatalog({ kind: 'installment-plan', action: 'create', productId: product.id, form: plan })
  assert.deepEqual(calls[1].body, { name: plan.name, monthlyInstallment: '25.00', baseAmount: '100.00', noOfInstallments: 4 })
})

test('plan copy, blocked deletion and product deactivation remain distinct', async () => {
  const request = { kind: 'installment-plan', action: 'update', productId: product.id, planId: plan.id, form: plan }
  respond({ ...plan, id: id(9), copiedFrom: plan.id }, null, 201)
  assert.match((await saveCatalog(request)).notice, /pending copy/)
  respond(null, null, 409)
  await assert.rejects(saveCatalog({ ...request, action: 'delete' }), { status: 409 })
  assert.equal(calls.length, 2)
  respond({ ...product, isActive: false })
  const result = await saveCatalog({ kind: 'product', action: 'delete', productId: product.id })
  assert.equal(result.saved.isActive, false)
  assert.ok(calls.every(call => !call.path.includes('/pending') && !call.path.includes('/approve')))
})

test('a late financial response cannot survive logout', async () => {
  const pending = Promise.withResolvers()
  globalThis.fetch = () => pending.promise
  const read = financePage({ kind: 'sales', page: 1 })
  await logout()
  pending.resolve(Response.json({ data: [sale], pagination: page }))
  await assert.rejects(read, { status: 403 })
})
