import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
mock.module('expo-secure-store', { namedExports: {} })
const { salaryChange, canAdjust, adjustmentError } = await import('../src/modules/employees/services/salaryAdjustment.js')
const id = '00000000-0000-0000-0000-000000000001'
const person = { id, designationId: id, branchId: id, employment: 'active', role: 'agent', salary: '0.29' }
const system = { source: 'system', min_salary: '0.00', max_salary: null }
const propose = (value, reason = ' Review ') => salaryChange(person, system, value, reason)

test('salary adjustments compare exact cents and send only salary and reason', () => {
  assert.deepEqual(propose('0.30'), { body: { salary: '0.30', reason: 'Review' }, change: 'Increase · 0.01' })
  assert.equal(propose('0').change, 'Decrease · 0.29')
  assert.equal(propose('9999999999.99').change, 'Increase · 9999999999.70')
  for (const invalid of ['000.29', '0.29', '1.001', '10000000000', '1e4', '-1', '', '.2', 'NaN']) {
    assert.throws(() => propose(invalid))
  }
})

test('reason length, whitespace and null character boundaries', () => {
  assert.equal(propose('1', 'a'.repeat(1000)).body.reason.length, 1000)
  for (const reason of ['a'.repeat(1001), ' ', '', 'a\0b', null]) assert.throws(() => propose('1', reason))
})

test('corrective proposals require verified limits and permit both endpoints', () => {
  const range = { min_salary: '10.01', max_salary: '20.02' }
  const change = salary => salaryChange(person, range, salary, 'Correction')
  assert.equal(change('10.01').change, 'Increase · 9.72')
  assert.equal(change('20.02').body.salary, '20.02')
  for (const bad of ['0', '10.00', '20.03']) assert.throws(() => change(bad))
  assert.throws(() => salaryChange(person, null, '20', 'Review'))
})

test('owner salary rights and resolved employment govern adjustment eligibility', () => {
  const user = { accountType: 'tenant_owner', permissions: ['employee:salary'] }
  for (const role of ['operator', 'agent', 'other', 'manager']) assert.ok(canAdjust({ user }, { ...person, role }))
  assert.ok(canAdjust({ user }, { ...person, role: 'manager', employment: 'inactive', branchId: null }))
  for (const patch of [{ designationId: null }, { id: null }, { branchId: null }, { employment: 'terminated' }]) {
    assert.ok(!canAdjust({ user }, { ...person, ...patch }))
  }
  assert.ok(!canAdjust({ user: { ...user, permissions: ['employee:view'] } }, person))
  assert.ok(!canAdjust({ user, mustChangePassword: true }, person))
  assert.match(adjustmentError({ status: 409 }), /changed/)
  assert.match(adjustmentError({ status: 422 }), /policy/)
})
