import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, logout } = await import('../src/modules/auth/session.js')
const { canOpenDirectory } = await import('../src/modules/auth/ownerRoutes.js')
const { automaticRules, publishRule, ruleBody } = await import('../src/modules/organizationPolicies/services/automaticBonuses.js')
const { canSucceed } = await import('../src/modules/organizationPolicies/bonusDraft.js')
const { changeBonus } = await import('../src/modules/organizationPolicies/services/bonusLifecycleService.js')
const { previewSalary, settleSalary, salaryMessage } = await import('../src/modules/employees/services/monthlySalary.js')

const id = n => '00000000-0000-0000-0000-00000000000' + n
const permissions = ['salary-policy:view', 'salary-policy:manage', 'bonus-policy:view', 'bonus-policy:manage']
const user = { id: id(1), tenantId: id(2), accountType: 'tenant_owner', permissions }
const owner = { user, accessToken: 'fixture', expiresAt: Date.now() + 60000 }
const employee = id(3)
const month = '2026-11'
const base = '/api/compensation/months/2026-11/employees/' + employee
const preview = { employee_id: employee, month: month + '-01', salary_history_id: id(4), entries: [id(5)],
  base_salary: '30000.00', opening_balance: '-10.00', net_bonus: '60.00', bonus_paid: '50.00',
  closing_balance: '0.00', total_paid: '30050.00' }
const receipt = { ...preview, tenant_id: user.tenantId, actor_id: user.id, id: id(6), paid_at: '2026-12-03T08:00:00Z' }
const form = { bonusType: 'SALES', calculationType: 'PERCENTAGE', value: '1.2500', name: 'Referral', effectiveFrom: '2027-01-01' }
const rule = { id: id(7), policy_key: id(8), tenant_id: user.tenantId, automatic: true, name: form.name,
  bonus_type: 'SALES', calculation_type: 'PERCENTAGE', fixed_amount: null, percentage: '1.2500', designation_ids: [],
  minimum_qualifying_amount: null, effective_from: form.effectiveFrom, effective_to: null, discontinued_at: null }
const today = '2026-12-01'
const success = (data, status = 200) => Response.json({ success: true, data }, { status })
const key = mode => JSON.stringify({ page: 1, mode, bonusType: 'SALES' })
let calls, reply

beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession({ ...owner })
  calls = []
  reply = method => method === 'POST' ? success(receipt, 201) : success(preview)
  globalThis.fetch = async (url, options) => {
    const method = options.method ?? 'GET'
    const { pathname, search } = new URL(url)
    calls.push([method, pathname + search, options.body && JSON.parse(options.body)])
    return reply(method)
  }
})

test('identity, restricted credentials and view grants are enforced before dispatch', async () => {
  for (const session of [{ ...owner, mustChangePassword: true }, { ...owner, user: { ...user, permissions: [] } },
    { ...owner, user: { ...user, accountType: 'tenant_manager' } }]) {
    await saveSession(session)
    assert.equal(canOpenDirectory(session, '/compensation'), false)
    await assert.rejects(previewSalary(employee, month), { status: 403 })
    await assert.rejects(automaticRules(key('active')), { status: 403 })
  }
  await saveSession({ ...owner, user: { ...user, permissions: ['salary-policy:view', 'bonus-policy:view'] } })
  await assert.rejects(settleSalary(employee, month, preview), { status: 403 })
  await assert.rejects(publishRule(form, null, today), { status: 403 })
  await assert.rejects(previewSalary(employee, '2026-13'), { status: 400 })
  await assert.rejects(previewSalary('invalid', month), { status: 400 })
  assert.equal(calls.length, 0)
})

test('only the exact preview can settle once, preserving the server decimal strings', async () => {
  const data = await previewSalary(employee, month)
  assert.equal(data.opening_balance, '-10.00')
  await assert.rejects(settleSalary(employee, month, { ...data }), { status: 409 })
  const paid = settleSalary(employee, month, data)
  await assert.rejects(settleSalary(employee, month, data), { status: 409 })
  assert.deepEqual(await paid, receipt)
  await assert.rejects(settleSalary(employee, month, data), { status: 409 })
  assert.deepEqual(calls, [['GET', base, undefined], ['POST', base + '/settle', { expectedBase: '30000.00', expectedBonus: '50.00' }]])
})

test('negative awards carry forward, no client adjustment to salary', async () => {
  const row = { ...preview, net_bonus: '-50.00', closing_balance: '-60.00', bonus_paid: '0.00', total_paid: '30000.00' }
  reply = () => success(row)
  assert.deepEqual(await previewSalary(employee, month), row)
})

test('foreign records, wrong months, imprecise amounts and unavailable evidence are rejected', async () => {
  for (const changes of [{ employee_id: id(9) }, { month: '2026-10-01' }, { base_salary: 100 },
    { bonus_paid: '5.100' }, { net_bonus: null }, { entries: [{}] }]) {
    reply = () => success({ ...preview, ...changes })
    await assert.rejects(previewSalary(employee, month))
  }
  reply = () => Response.json({}, { status: 503 })
  await assert.rejects(previewSalary(employee, month), { status: 503 })
})

test('uncertain or conflicting writes consume the old preview and require another read', async () => {
  for (const status of [409, 503, 0]) {
    reply = () => success(preview)
    const data = await previewSalary(employee, month)
    reply = () => {
      if (!status) throw new Error('offline')
      return Response.json({ message: 'Refresh salary preview' }, { status })
    }
    await assert.rejects(settleSalary(employee, month, data))
    await assert.rejects(settleSalary(employee, month, data), { status: 409 })
  }
  assert.equal(calls.filter(([method]) => method === 'POST').length, 3)
})

test('sequence conflict does not confirm payment and other 409s are actionable', async () => {
  for (const [reason, pattern] of [['Expected next unsettled month', /may already be settled or out of sequence/],
    ['Month still open', /still open/], ['No salary history at month end', /No salary history/]]) {
    reply = () => Response.json({ message: reason }, { status: 409 })
    await assert.rejects(previewSalary(employee, month), error => pattern.test(salaryMessage(error)))
  }
})

test('stale preview from a prior session cannot settle after sign-in', async () => {
  const data = await previewSalary(employee, month)
  await logout()
  await saveSession({ ...owner })
  await assert.rejects(settleSalary(employee, month, data), { status: 409 })
  assert.equal(calls.length, 1)
})

test('active and history filters preserve tenant-wide rules only, never designation scope', async () => {
  const manual = { ...rule, automatic: false, id: id(9), designation_ids: [id(6)] }
  reply = () => success({ items: [manual, rule], page: 1, limit: 20 })
  for (const mode of ['active', 'history']) {
    assert.deepEqual((await automaticRules(key(mode))).items, [rule])
    const params = new URL(calls.at(-1)[1], 'https://test.invalid').searchParams
    assert.equal(params.get('bonusType'), 'SALES')
    assert.equal(params.get(mode), 'true')
    assert.equal(params.has('designationId'), false)
    if (mode === 'history') assert.equal(params.has('active'), false)
  }
  assert.equal(canSucceed(rule, rule, today), false)
  await assert.rejects(changeBonus(rule, [rule], today, 'reset', {}), { status: 403 })
  assert.equal(calls.length, 2)
})

test('automatic rules preserve scope, bounds, dates and exclusive ends', () => {
  for (const extra of [{ value: '0' }, { value: '100.0001' }, { value: '0.00001' }, { name: '  ' },
    { effectiveFrom: '2025-01-01' }, { effectiveTo: form.effectiveFrom }, { bonusType: 'OTHER' }]) {
    assert.throws(() => ruleBody({ ...form, ...extra }, null, today))
  }
  assert.throws(() => ruleBody({ ...form, bonusType: 'RECOVERY', effectiveFrom: '2028-01-01' }, rule, today))
  assert.throws(() => ruleBody(form, rule, today))
  assert.equal(ruleBody({ ...form, value: '100.0000' }, null, today).percentage, '100.0000')
})

test('sales referral POST and full successor PUT omit designation and threshold fields', async () => {
  reply = () => success(rule, 201)
  await publishRule(form, null, today)
  const body = { automatic: true, name: 'Referral', bonusType: 'SALES', calculationType: 'PERCENTAGE',
    percentage: '1.2500', effectiveFrom: form.effectiveFrom }
  const path = '/api/organization-policies/bonus-policies'
  assert.deepEqual(calls[0], ['POST', path, body])
  const effectiveFrom = '2027-02-01'
  reply = method => success(method === 'GET' ? rule : { ...rule, id: id(9), effective_from: effectiveFrom })
  await publishRule({ ...form, effectiveFrom }, rule, today)
  assert.deepEqual(calls[2], ['PUT', path + '/' + rule.id, { ...body, effectiveFrom }])
})

test('fixed recovery rule and conflicting write do not trigger another submission', async () => {
  const fixed = { ...form, calculationType: 'FIXED_AMOUNT', value: '50.00', bonusType: 'RECOVERY' }
  reply = () => Response.json({}, { status: 409 })
  await assert.rejects(publishRule(fixed, null, today), { status: 409 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0][2].fixedAmount, '50.00')
  assert.equal(calls[0][2].percentage, undefined)
})

test('salary sequence conflict after a stale write cannot imply settlement or authorize another write', async () => {
  const first = await previewSalary(employee, month)
  reply = () => Response.json({ message: 'Expected next unsettled month' }, { status: 409 })
  await assert.rejects(settleSalary(employee, month, first), { status: 409 })
  await assert.rejects(previewSalary(employee, month), error => /out of sequence/.test(salaryMessage(error)))
  await assert.rejects(settleSalary(employee, month, first), { status: 409 })
  assert.deepEqual(calls.map(([method]) => method), ['GET', 'POST', 'GET'])
})

test('loss of settlement permission invalidates an earlier salary preview', async () => {
  const first = await previewSalary(employee, month)
  await saveSession({ ...owner, user: { ...user, permissions: ['salary-policy:view'] } })
  await assert.rejects(settleSalary(employee, month, first), { status: 403 })
  assert.deepEqual(calls.map(([method]) => method), ['GET'])
})
