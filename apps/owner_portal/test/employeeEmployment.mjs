import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { employmentRequest, changeEmployment } = await import('../src/modules/employees/services/employment.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const branchId = id.replace(/1$/, '2')
const designationId = id.replace(/1$/, '3')
const path = '/api/employees/' + id
const staff = { id, branchId, designationId, role: 'other', employment: 'active', salary: '20.10' }
const input = { context: 'employee', branchId, verifiedId: designationId, selected: { id: designationId }, salary: '20.10' }
const signal = new AbortController().signal
let person, designation, policy, branch, status, response, writes, current
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  person = { ...staff }
  current = {}
  designation = { id: designationId, name: 'Test', is_active: true, is_login_eligible: false, branch_id: null }
  policy = { id: id, created_at: '2025-01-01', effective_from: '2025-01-01', effective_to: null,
     designation_id: designationId, min_salary: '10.01', max_salary: '30.00' }
  branch = { id: branchId, branch_name: 'Branch', status: 'active' }
  writes = []
  status = 200
  response = { id }
  globalThis.fetch = async (url, options) => {
    const route = new URL(url).pathname
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    if (options.method) {
      writes.push([options.method, route, JSON.parse(options.body)])
      return Response.json({ success: status === 200, data: response, message: 'internal' }, { status })
    }
    const data = route === path ? {
      id, role: person.role, email: person.email, employment_status: person.employment,
      branch_id: branchId, designation_id: designationId, salary: person.salary, ...current,
    } : route.includes('/branch/') ? branch : route.includes('/salary-policies/') ? policy : designation
    return Response.json({ success: true, data })
  }
})

const apply = (action, fields = {}, confirmed = true) => changeEmployment(person, action, fields, confirmed, signal)

test('employment actions accept only allowed transitions and explicit confirmation', async () => {
  await assert.rejects(apply('deactivate', {}, false), /Confirm/)
  for (const action of ['reactivate', 'rehire', 'delete', 'reset-password']) assert.throws(() => employmentRequest(person, action))
  assert.throws(() => employmentRequest({ ...staff, role: 'manager' }, 'deactivate'))
  assert.throws(() => employmentRequest({ ...staff, employment: 'terminated' }, 'reactivate'))
  for (const reason of [' ', 'a'.repeat(1001), 'a\0']) assert.throws(() => employmentRequest(person, 'terminate', { reason }))
  await apply('deactivate', { salary: '1', reason: ' ' })
  person.employment = 'inactive'
  await apply('reactivate', { reason: ' Resume ' })
  await apply('terminate', { reason: 'Left' })
  assert.deepEqual(writes, [
    ['PATCH', path + '/deactivate', {}],
    ['PATCH', path + '/reactivate', { reason: 'Resume' }],
    ['PATCH', path + '/terminate', { reason: 'Left' }],
  ])
})

test('reactivation checks current role, branch, designation and policy before writing', async () => {
  person.employment = 'inactive'
  current.role = 'manager'
  await assert.rejects(apply('reactivate'))
  current = {}
  branch.status = 'inactive'
  await assert.rejects(apply('reactivate'))
  branch.status = 'active'
  designation.is_active = false
  await assert.rejects(apply('reactivate'))
  designation.is_active = true
  policy.max_salary = '20.09'
  await assert.rejects(apply('reactivate'), /between/)
  policy = null
  await assert.rejects(apply('reactivate'), /policy/)
  assert.equal(writes.length, 0)
})

test('rehire validates precision, salary reason and selection, omitting unrelated fields', async () => {
  person.employment = 'terminated'
  for (const invalid of [{ salary: '20.101' }, { salary: '21' }, { verifiedId: null }, { context: 'manager' }]) {
    await assert.rejects(apply('rehire', { ...input, ...invalid }))
  }
  await apply('rehire', { ...input, bonus: '5', email: 'ignore', confirmAccountChange: true })
  assert.deepEqual(writes, [['PATCH', path + '/rehire', { branchId, designationId, salary: '20.10' }]])
})

test('operator classification changes require confirmation and valid email, existing login email stays protected', async () => {
  person.employment = 'terminated'
  Object.assign(designation, { is_system: true, system_code: 'DATA_OPERATOR', is_login_eligible: true })
  const hire = { ...input, context: 'operator', email: 'Staff@example.test' }
  await assert.rejects(apply('rehire', hire, false))
  await assert.rejects(apply('rehire', { ...hire, email: '' }))
  response = { id, temporaryPassword: 'test', temporaryPasswordExpiresAt: new Date(Date.now() + 60000).toISOString(), mustChangePassword: true }
  const result = await apply('rehire', hire)
  assert.equal(result.credentials.temporaryPasswordExpiresAt, response.temporaryPasswordExpiresAt)
  assert.equal(result.credentials.mustChangePassword, true)
  assert.equal(snapshot().session.temporaryPassword, undefined)
  assert.deepEqual(writes[0][2], { branchId, designationId, salary: '20.10', email: 'staff@example.test', confirmAccountChange: true })
  person.role = 'operator'
  person.email = 'existing@example.test'
  response.temporaryPasswordExpiresAt = new Date(0).toISOString()
  assert.equal((await apply('rehire', hire)).credentials, null)
  assert.deepEqual(writes[1][2], { branchId, designationId, salary: '20.10' })
  designation.is_login_eligible = false
  designation.system_code = null
  await apply('rehire', input)
  assert.deepEqual(writes[2][2], { branchId, designationId, salary: '20.10', confirmAccountChange: true })
})

test('authorization and conflict errors are sanitized and only 401 expires the session', async () => {
  for (status of [400, 403, 404, 409, 422, 500]) {
    await assert.rejects(apply('deactivate'), err => !err.message.includes('internal'))
    assert.ok(snapshot().session)
  }
  status = 401
  await assert.rejects(apply('deactivate'), { status: 401 })
  assert.ok(!snapshot().session)
})

test('system default allows employeeEmployment', async () => {
  policy = { id: null, source: 'system', configured: false, min_salary: '0.00', max_salary: null }
  person.employment = 'inactive'
  await apply('reactivate')
  person.employment = 'terminated'
  await apply('rehire', input)
  assert.equal(writes.length, 2)
})
