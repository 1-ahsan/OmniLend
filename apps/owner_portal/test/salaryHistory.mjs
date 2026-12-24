import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
mock.module('expo-secure-store', { namedExports: {} })
const { canViewSalaryHistory, historyRows } = await import('../src/modules/employees/services/salaryHistory.js')
const { canAdjust } = await import('../src/modules/employees/services/salaryAdjustment.js')
const id = n => '00000000-0000-0000-0000-00000000000' + n
const row = { id: id(1), tenant_id: id(2), employee_id: id(3), previous_salary: null, new_salary: '0.00',
  effective_at: '2028-01-01T00:00:00Z', policy_source: 'system', salary_policy_id: null }
const read = rows => historyRows(rows, id(3), id(2))

test('initial salaries and legacy baselines are not increases', () => {
  assert.deepEqual(read([]), [])
  assert.equal(read([row])[0].change, null)
  const [legacy] = read([{ ...row, policy_source: null, reason: 'migration_baseline', changed_by: null }])
  assert.ok(legacy.baseline)
  assert.equal(legacy.source, 'Unavailable')
  assert.equal(legacy.change, null)
})

test('history preserves backend order, missing metadata and exact changes', () => {
  const rows = read([{ ...row, id: id(4), previous_salary: '9999999999.99', new_salary: '9999999999.98',
    policy_source: 'designation', salary_policy_id: id(5) }, { ...row, previous_salary: '0', new_salary: '0.01', effective_at: null }])
  assert.deepEqual(rows.map(item => item.change), ['Decrease · 0.01', 'Increase · 0.01'])
  assert.equal(rows[0].source, 'Designation-specific')
  assert.equal(rows[1].source, 'System default')
  assert.equal(rows[1].effective_at, null)
})

test('malformed, duplicate or out-of-scope records cannot appear as empty history', () => {
  for (const value of [null, {}, [null], [row, row]]) assert.throws(() => read(value))
  for (const change of [{ employee_id: id(7) }, { tenant_id: id(8) }, { previous_salary: undefined },
    { new_salary: '1.234' }, { changed_by: {} }, { effective_at: 'invalid' }, { salary_policy_id: id(9) }]) {
    assert.throws(() => read([{ ...row, ...change }]))
  }
})

test('history access is independent from adjustment permission and employment status', () => {
  const user = { accountType: 'tenant_owner', permissions: ['employee:history'] }
  assert.ok(canViewSalaryHistory({ user }))
  assert.ok(!canAdjust({ user }, { id: id(1), designationId: id(2), role: 'manager', employment: 'active', salary: '0' }))
  assert.ok(!canViewSalaryHistory({ user: { ...user, permissions: ['employee:salary'] } }))
  assert.ok(!canViewSalaryHistory({ user, mustChangePassword: true }))
})
