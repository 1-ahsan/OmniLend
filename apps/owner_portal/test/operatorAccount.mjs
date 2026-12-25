import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const stored = []
mock.module('expo-secure-store', { namedExports: {
  setItemAsync: async (_, data) => stored.push(data), deleteItemAsync: async () => {},
} })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { employeeDetails, employeePage } = await import('../src/modules/employees/services/employeeService.js')
const { canResetOperator, resetOperatorPassword } = await import('../src/modules/employees/services/operatorAccount.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const branchId = id.replace(/1$/, '2')
const designationId = id.replace(/1$/, '3')
const path = '/api/employees/' + id
const signal = new AbortController().signal
const detail = () => employeeDetails(id, signal)
let row, branch, designation, writes, response, status

beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  stored.length = 0
  row = { id, name: 'Test', role: 'operator', branch_id: branchId, designation_id: designationId,
    employment_status: 'active', account_status: 'active', login_eligible: false, must_change_password: true }
  branch = { id: branchId, branch_name: 'Branch', status: 'active' }
  designation = { id: designationId, name: 'Operator', is_active: true, is_system: true,
    system_code: 'DATA_OPERATOR', is_login_eligible: true, branch_id: null }
  response = { temporaryPassword: 'fixture', temporaryPasswordExpiresAt: new Date(Date.now() + 60000).toISOString(),
    mustChangePassword: true, internal: 'private' }
  status = 200
  writes = []
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    const target = new URL(url)
    if (options.method) {
      writes.push([options.method, target.pathname, options.cache, options.body])
      return Response.json({ success: status === 200, data: response, message: 'internal' }, { status })
    }
    const route = target.pathname
    const data = route === path ? row : route === '/api/employees' ? { items: [row] } :
      route.includes('/branch/') ? branch : route.includes('/designations/') ? designation : []
    return Response.json({ success: true, data })
  }
})

test('expired temporary credentials remain resettable with one empty PATCH and no persistence', async () => {
  const person = await detail()
  assert.equal(person.loginEligible, false)
  assert.equal(person.mustChangePassword, true)
  assert.ok(canResetOperator(person))
  const result = await resetOperatorPassword(person, signal)
  assert.deepEqual(Object.keys(result).sort(), ['mustChangePassword', 'temporaryPassword', 'temporaryPasswordExpiresAt'])
  assert.equal(result.temporaryPasswordExpiresAt, response.temporaryPasswordExpiresAt)
  assert.deepEqual(writes, [['PATCH', path + '/reset-password', 'no-store', '{}']])
  assert.deepEqual(stored, [])
  const { rows } = await employeePage({}, 1, signal)
  for (const key of ['accountStatus', 'loginEligible', 'mustChangePassword']) assert.ok(!(key in rows[0]))
})

test('employment and linked account states stay independent, including unavailable accounts', async () => {
  for (const account of ['locked', 'inactive', null]) {
    row.account_status = account
    row.must_change_password = account ? false : null
    const person = await detail()
    assert.equal(person.accountStatus, account)
    assert.equal(person.employment, 'active')
    assert.equal(person.mustChangePassword, row.must_change_password)
    await assert.rejects(resetOperatorPassword(person, signal))
  }
  row.account_status = 'active'
  row.login_eligible = true
  row.must_change_password = false
  const active = await detail()
  assert.ok(canResetOperator(active))
  for (const change of [{ employment: 'inactive' }, { employment: 'terminated' }, { role: 'manager' },
    { role: 'other' }, { branchId: null }, { designationId: null }]) {
    assert.equal(canResetOperator({ ...active, ...change }), false)
  }
  assert.equal(writes.length, 0)
})

test('stale employee, branch and operator designation block reset', async () => {
  const person = await detail()
  row.account_status = 'locked'
  await assert.rejects(resetOperatorPassword(person, signal), /changed/)
  row.account_status = 'active'
  branch.status = 'inactive'
  await assert.rejects(resetOperatorPassword(person, signal))
  branch.status = 'active'
  designation.system_code = 'BRANCH_MANAGER'
  await assert.rejects(resetOperatorPassword(person, signal))
  assert.equal(writes.length, 0)
})

test('permission, conflict and uncertain outcomes are safe, single-attempt failures', async () => {
  const person = await detail()
  for (status of [400, 403, 404, 409, 500]) {
    writes.length = 0
    await assert.rejects(resetOperatorPassword(person, signal), err => !err.message.includes('internal'))
    assert.equal(writes.length, 1)
    assert.ok(snapshot().session)
  }
  status = 401
  await assert.rejects(resetOperatorPassword(person, signal), { status: 401 })
  assert.ok(!snapshot().session)
})

test('expired or incomplete reset responses cannot be presented', async () => {
  const person = await detail()
  response.mustChangePassword = false
  await assert.rejects(resetOperatorPassword(person, signal), /no usable/)
  response.mustChangePassword = true
  response.temporaryPasswordExpiresAt = new Date(0).toISOString()
  await assert.rejects(resetOperatorPassword(person, signal), /no usable/)
  assert.equal(writes.length, 2)
})
