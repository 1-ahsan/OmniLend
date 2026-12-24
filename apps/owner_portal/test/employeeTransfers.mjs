import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { canSchedule, transferBody, scheduleTransfer, cancelTransfer } =
  await import('../src/modules/employees/services/employeeTransfer.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = n => '00000000-0000-0000-0000-00000000000' + n
const person = { id: id(1), branchId: id(2), designationId: id(3), employment: 'active', role: 'agent', transfers: [] }
const choice = { branchId: id(4), designationId: id(3), reason: ' Rotation ' }
const pending = { id: id(6), status: 'pending' }
const path = '/api/employees/' + person.id
const signal = new AbortController().signal
let employee, branch, current, destination, policy, writes, status
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  writes = []
  status = 200
  employee = { id: person.id, branch_id: person.branchId, designation_id: person.designationId,
    role: person.role, employment_status: 'active', salary: '25.01' }
  branch = { id: choice.branchId, branch_name: 'Test', status: 'active' }
  current = { id: person.designationId, name: 'Test', branch_id: null, is_active: true, is_login_eligible: false }
  destination = { ...current, id: id(5), branch_id: branch.id }
  policy = { id: id(8), created_at: '2025-01-01', effective_from: '2025-01-01', effective_to: null,
     min_salary: '10.00', max_salary: '25.01', designation_id: null }
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    const target = new URL(url).pathname
    if (options.method) {
      writes.push([options.method, target, JSON.parse(options.body)])
      return Response.json({ success: status < 400, data: pending, message: 'internal' }, { status })
    }
    const data = target === path ? employee : target.includes('/branch/') ? branch :
      target.includes('/salary-policies/') ? policy : target.endsWith(current.id) ? current : destination
    return Response.json({ success: true, data })
  }
})

test('scheduling requires resolved active assigned staff, available transfer state and a reason', () => {
  for (const change of [{ role: 'manager' }, { employment: 'inactive' }, { branchId: null },
    { designationId: null }, { transfers: null }, { transfers: [pending] }]) {
    assert.equal(canSchedule({ ...person, ...change }), false)
  }
  for (const change of [{ reason: ' ' }, { reason: 'x'.repeat(1001) }, { branchId: person.branchId }, { designationId: null }]) {
    assert.throws(() => transferBody(person, { ...choice, ...change }))
  }
})

test('tenant-wide designation is retained without assignment, salary or actor fields', async () => {
  await scheduleTransfer(person, { ...choice, salary: 23, tenantId: id(7) }, signal)
  assert.deepEqual(writes, [['POST', path + '/transfers', { destinationBranchId: branch.id, reason: 'Rotation' }]])
})

test('only a compatible scoped replacement may override an inapplicable designation', async () => {
  const replacement = { ...choice, designationId: destination.id }
  await assert.rejects(scheduleTransfer(person, replacement, signal))
  current.branch_id = person.branchId
  await assert.rejects(scheduleTransfer(person, choice, signal))
  destination.is_login_eligible = true
  await assert.rejects(scheduleTransfer(person, replacement, signal))
  destination.is_login_eligible = false
  await scheduleTransfer(person, replacement, signal)
  assert.deepEqual(writes, [['POST', path + '/transfers', {
    destinationBranchId: branch.id, destinationDesignationId: destination.id, reason: 'Rotation',
  }]])
})

test('operators retain the system operator designation', async () => {
  const operator = { ...person, role: 'operator' }
  employee.role = 'operator'
  await assert.rejects(scheduleTransfer(operator, choice, signal))
  Object.assign(current, { is_system: true, system_code: 'DATA_OPERATOR', is_login_eligible: true })
  await assert.rejects(scheduleTransfer(operator, { ...choice, designationId: destination.id }, signal))
  await scheduleTransfer(operator, choice, signal)
  assert.equal(writes.length, 1)
  assert.ok(!('destinationDesignationId' in writes[0][2]))
})

test('fresh branch, salary and source checks block stale requests', async () => {
  branch.status = 'inactive'
  await assert.rejects(scheduleTransfer(person, choice, signal))
  branch.status = 'active'
  employee.branch_id = id(8)
  await assert.rejects(scheduleTransfer(person, choice, signal))
  employee.branch_id = person.branchId
  policy.max_salary = '25.00'
  await assert.rejects(scheduleTransfer(person, choice, signal), /between/)
  policy = null
  await assert.rejects(scheduleTransfer(person, choice, signal), /policy/)
  assert.equal(writes.length, 0)
})

test('only the pending transfer is cancellable and errors respect the session', async () => {
  const queued = { ...person, transfers: [pending] }
  assert.throws(() => cancelTransfer(queued, id(7), signal))
  await cancelTransfer(queued, pending.id, signal)
  assert.deepEqual(writes, [['PATCH', path + '/transfers/' + pending.id + '/cancel', {}]])
  for (status of [403, 404, 409, 422]) {
    await assert.rejects(cancelTransfer(queued, pending.id, signal), err => !err.message.includes('internal'))
    assert.ok(snapshot().session)
  }
  status = 401
  await assert.rejects(cancelTransfer(queued, pending.id, signal), { status: 401 })
  assert.ok(!snapshot().session)
})

test('system default allows employeeTransfers', async () => {
  policy = { id: null, source: 'system', configured: false, min_salary: '0.00', max_salary: null }
  await scheduleTransfer(person, choice, signal)
  assert.equal(writes.length, 1)
})
