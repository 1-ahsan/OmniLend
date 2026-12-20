import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { employeePage, employeeDetails, saveEmployee } = await import('../src/modules/employees/services/employeeService.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const row = { id, role: 'other', name: 'Test', salary: '123.45', bonus: '0.50', cnic: 'private', employment_status: 'active' }
const { signal } = new AbortController()
const calls = []
let respond
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  calls.length = 0
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    const target = new URL(url)
    calls.push(target)
    const [data, status = 200] = respond(target.pathname, target.searchParams)
    return Response.json({ success: status === 200, data }, { status })
  }
})

test('category scans full nonmatching pages, deduplicates and strips private fields', async () => {
  respond = (_, query) => [{ items: query.get('page') === '1' ? Array(20).fill({ ...row, role: 'operator' }) : [row, row] }]
  const result = await employeePage({ category: 'ordinary', search: ' A&B ', employmentStatus: 'active' }, 1, signal)
  assert.equal(result.next, null)
  assert.equal(result.rows.length, 1)
  for (const key of ['salary', 'bonus', 'cnic', 'accountStatus', 'loginEligible']) assert.ok(!(key in result.rows[0]))
  assert.deepEqual(Object.fromEntries(calls[1].searchParams), { limit: '20', search: 'A&B', employmentStatus: 'active', page: '2' })
})

test('unresolved filter and manager routing require no account inference', async () => {
  respond = () => [{ items: [row, { ...row, designation_id: id }] }]
  const result = await employeePage({ category: 'unresolved' }, 1, signal)
  assert.equal(calls[0].searchParams.get('unresolved'), 'true')
  assert.equal(result.rows[0].designationId, undefined)
  respond = () => [{ ...row, role: 'manager' }]
  assert.equal((await employeeDetails(id, signal)).role, 'manager')
  assert.equal(calls.length, 2)
})

test('restricted history preserves details and independent histories', async () => {
  respond = path => path.endsWith(id) ? [row] : path.endsWith('/history') ? [null, 403] : [[]]
  const data = await employeeDetails(id, signal)
  assert.equal(data.salary, row.salary)
  assert.equal(data.bonus, row.bonus)
  assert.match(data.warning, /Employment history restricted/)
  assert.equal(data.employmentHistory, null)
  for (const key of ['designationHistory', 'branchHistory', 'transfers']) assert.deepEqual(data[key], [])
  assert.ok(snapshot().session)
})

test('invalid identifiers never reach API and session expiry propagates', async () => {
  await assert.rejects(employeeDetails('../', signal), { status: 400 })
  assert.equal(calls.length, 0)
  respond = () => [null, 401]
  await assert.rejects(employeeDetails(id, signal), { status: 401 })
  assert.ok(!snapshot().session)
})

const branchId = id.replace(/1$/, '2')
const selection = { context: 'employee', branchId, selected: { id }, verifiedId: id }
const values = { name: ' Staff ', salary: '10.01', bonus: '80', role: 'manager', tenantId: id }
const policy = { id: id, created_at: '2025-01-01', effective_from: '2025-01-01', effective_to: null,
     min_salary: '10.01', max_salary: '99.99', designation_id: null }

function fixture({ operator = false, active = true, range = policy, status = 200 } = {}) {
  const writes = []
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname
    let data
    if (options.method) {
      writes.push([options.method, path, JSON.parse(options.body)])
      data = { id, temporaryPassword: 'test', temporaryPasswordExpiresAt: new Date(Date.now() + 60000).toISOString(), mustChangePassword: true }
      return Response.json({ success: status === 200, data, message: 'internal' }, { status })
    }
    if (path.includes('/branch/')) data = { id: branchId, branch_name: 'Test', status: active ? 'active' : 'inactive' }
    else if (path.includes('/designations/')) data = {
      id, branch_id: null, name: 'Test', is_active: true, is_login_eligible: operator,
      is_system: operator, system_code: operator ? 'DATA_OPERATOR' : null,
    }
    else data = range
    return Response.json({ success: true, data })
  }
  return writes
}

test('ordinary creation uses verified fields only and ignores unexpected credentials', async () => {
  const writes = fixture()
  const saved = await saveEmployee(values, null, selection, signal)
  assert.deepEqual(saved, { id, credentials: null })
  assert.deepEqual(writes, [['POST', '/api/employees', { name: 'Staff', salary: '10.01', branchId, designationId: id }]])
})

test('operator provisioning uses one request with required normalized email', async () => {
  const writes = fixture({ operator: true })
  const op = { ...selection, context: 'operator' }
  await assert.rejects(saveEmployee(values, null, op, signal), /email is required/)
  const saved = await saveEmployee({ ...values, email: 'A@example.test' }, null, op, signal)
  assert.equal(writes.length, 1)
  assert.equal(writes[0][2].email, 'a@example.test')
  assert.ok(saved.credentials.mustChangePassword)
  assert.ok(saved.credentials.temporaryPassword)
  assert.ok(!('temporaryPassword' in snapshot().session))
})

test('stale selections, inactive branches and operator mismatches block writes', async () => {
  const writes = fixture({ active: false })
  await assert.rejects(saveEmployee(values, null, selection, signal), /verified/)
  await assert.rejects(saveEmployee(values, null, { ...selection, verifiedId: branchId }, signal), /verified/)
  assert.equal(writes.length, 0)
  const mismatched = fixture({ operator: true })
  await assert.rejects(saveEmployee(values, null, selection, signal), /verified/)
  assert.equal(mismatched.length, 0)
})

test('salary precision, missing policies and invalid ranges block writes', async () => {
  for (const range of [null, { ...policy, max_salary: '5' }, { ...policy, min_salary: 'bad' }, policy]) {
    const writes = fixture({ range })
    for (const salary of ['', '1.234', '100', '10.00']) {
      await assert.rejects(saveEmployee({ ...values, salary }, null, selection, signal), /salary/i)
    }
    assert.equal(writes.length, 0)
  }
})

test('profile updates omit protected fields, reject clearing and exclude managers', async () => {
  const writes = fixture()
  const person = { id, name: 'Staff', role: 'operator', phone: '12' }
  const changed = { ...values, phone: '13', email: 'new@example.test', branchId }
  await saveEmployee(changed, person, null, signal)
  await assert.rejects(saveEmployee(values, person, null, signal), /cannot be cleared/)
  await assert.rejects(saveEmployee(changed, { ...person, role: 'manager' }, null, signal), /Manager/)
  assert.deepEqual(writes, [['PUT', '/api/employees/' + id, { phone: '13' }]])
})

test('edit lookup skips histories and compensation, duplicate errors are safe', async () => {
  respond = () => [row]
  const profile = await employeeDetails(id, signal, true)
  assert.equal(calls.length, 1)
  assert.ok(!('salary' in profile))
  fixture({ status: 409 })
  await assert.rejects(saveEmployee({ ...profile, email: 'new@example.test' }, profile, null, signal),
    error => /CNIC or email/.test(error.message) && !error.message.includes('internal'))
})

const { changeEmployeeDesignation, designationRequest, canChangeDesignation } =
  await import('../src/modules/employees/services/designationChange.js')
const staff = { ...row, branchId, employment: 'active', designationId: branchId, salary: '10.01' }
const promote = { ...selection, context: 'operator', email: 'A@example.test' }

test('designation management excludes managers, unchanged assignments and resolved inactive staff', () => {
  for (const update of [{ role: 'manager' }, { branchId: null }, { employment: 'inactive' }, { employment: 'terminated' }]) {
    assert.equal(canChangeDesignation({ ...staff, ...update }), false)
  }
  assert.throws(() => designationRequest({ ...staff, designationId: id }, selection, policy), /different/)
  assert.throws(() => designationRequest(staff, { ...selection, verifiedId: null }, policy), /eligible/)
  assert.throws(() => designationRequest(staff, selection, null), /policy/)
})

test('salary is sent only when required and must include a reason', () => {
  const choice = { ...selection, salary: '30.15' }
  const higher = { ...policy, min_salary: '20.01' }
  assert.deepEqual(designationRequest(staff, choice, policy).body, { designationId: id })
  assert.throws(() => designationRequest(staff, choice, higher), /Explain/)
  assert.throws(() => designationRequest(staff, { ...choice, reason: 'x'.repeat(1001) }, higher), /1,000/)
  assert.throws(() => designationRequest(staff, { ...choice, salary: '21.111', reason: 'Update' }, higher), /decimal/)
  assert.deepEqual(designationRequest(staff, { ...choice, reason: ' New duties ' }, higher).body,
    { salary: '30.15', designationId: id, reason: 'New duties' })
})

function transitionFixture(person, operator, range = policy) {
  const writes = fixture({ operator, range })
  const fetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    if (!url.endsWith('/employees/' + id)) return fetch(url, options)
    return Response.json({ success: true, data: {
      ...person, designation_id: person.designationId, employment_status: person.employment, branch_id: person.branchId,
    } })
  }
  return writes
}

test('account classification changes require confirmation and use the atomic PATCH only', async () => {
  const writes = transitionFixture(staff, true)
  await assert.rejects(changeEmployeeDesignation(staff, promote, policy, false, signal), /Confirm/)
  assert.equal(writes.length, 0)
  const result = await changeEmployeeDesignation(staff, promote, policy, true, signal)
  assert.ok(result.credentials.mustChangePassword)
  const path = '/api/employees/' + id + '/designation'
  assert.deepEqual(writes, [['PATCH', path, { designationId: id, email: 'a@example.test', confirmAccountChange: true }]])
  const operator = { ...staff, role: 'operator' }
  const retired = transitionFixture(operator, false)
  const saved = await changeEmployeeDesignation(operator, selection, policy, true, signal)
  assert.equal(saved.credentials, null)
  assert.deepEqual(retired, [['PATCH', path, { designationId: id, confirmAccountChange: true }]])
})

test('legacy resolution preserves salary and cannot provision a terminated employee', async () => {
  const legacy = { ...staff, designationId: null, employment: 'terminated' }
  const writes = transitionFixture(legacy, true)
  const result = await changeEmployeeDesignation(legacy, { ...promote, salary: '99' }, null, true, signal)
  assert.equal(result.credentials, null)
  assert.deepEqual(writes, [['PATCH', '/api/employees/' + id + '/resolve-designation',
    { designationId: id, confirmAccountChange: true, email: 'a@example.test' }]])
})

test('stale employee, changed policy and invalid destination stop before PATCH', async () => {
  for (const writes of [
    () => transitionFixture({ ...staff, role: 'manager' }, false),
    () => transitionFixture(staff, false, null),
    () => transitionFixture(staff, true),
  ]) {
    const attempts = writes()
    await assert.rejects(changeEmployeeDesignation(staff, selection, policy, true, signal), /changed|verify/)
    assert.equal(attempts.length, 0)
  }
})

test('system default allows employees', async () => {
  const range = { id: null, source: 'system', configured: false, min_salary: '0.00', max_salary: null }
  for (const operator of [false, true]) {
    const writes = fixture({ operator, range })
    await saveEmployee({ ...values, salary: '0', email: 'a@example.test' }, null,
      { ...selection, context: operator ? 'operator' : 'employee' }, signal)
    assert.equal(writes.length, 1)
  }
  assert.deepEqual(designationRequest(staff, selection, range).body, { designationId: id })
})
