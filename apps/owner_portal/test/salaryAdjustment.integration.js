import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { saveManager, loadManagers } = await import('../src/modules/managers/services/managerService.js')
const { employeeDetails } = await import('../src/modules/employees/services/employeeService.js')
const { adjustSalary } = await import('../src/modules/employees/services/salaryAdjustment.js')
const { getSalaryPolicy } = await import('../src/modules/designations/services/designationService.js')
const { createPolicy } = await import('../src/modules/organizationPolicies/services/salaryService.js')

test('salary adjustments across roles, policy changes, atomic events and rollback', async t => {
  const { pool, first, tenant, user } = await startPortalApi(t)
  const signal = new AbortController().signal
  const post = (path, body) => apiRequest(path, { method: 'POST', body })
  const clerk = await post('/organization-policies/designations', { name: 'Clerk' })
  const operator = (await pool.query("SELECT id FROM employee_designations WHERE tenant_id=$1 AND system_code='DATA_OPERATOR'", [tenant])).rows[0]
  const staff = await post('/employees', { name: 'Staff', branchId: first, designationId: clerk.id, salary: '30' })
  const op = await post('/employees', { name: 'Operator', email: 'op@example.test', branchId: first, designationId: operator.id, salary: '30' })
  const manager = await saveManager({ name: 'Manager', email: 'manager@example.test', salary: '30', bonus: '4.25', branchId: first })
  await pool.query('UPDATE employees SET bonus=12.34 WHERE id=$1', [staff.id])
  const bonuses = async () => (await pool.query('SELECT id,bonus FROM employees ORDER BY id')).rows
  const original = await bonuses()
  const other = await pool.query("INSERT INTO tenants(business_name,owner_name) VALUES ('Other','Other') RETURNING id")
  const foreign = await pool.query(`INSERT INTO employees(tenant_id,name,role,salary,designation_id)
    SELECT tenant_id,'Other','manager',30,id FROM employee_designations
    WHERE tenant_id=$1 AND system_code='BRANCH_MANAGER' RETURNING id`, [other.rows[0].id])
  await assert.rejects(apiRequest('/employees/' + foreign.rows[0].id + '/salary', {
    method: 'PATCH', body: { salary: '31', reason: 'Review' },
  }), { status: 404 })
  const read = async id => id === manager.id ? (await loadManagers(id, signal)).rows[0] : employeeDetails(id, signal)
  const change = async (id, value) => {
    const person = await read(id)
    const policy = await getSalaryPolicy(person.designationId)
    const saved = await adjustSalary(person, policy, value, '  Review  ')
    assert.equal(saved.salary, value)
    assert.equal((await read(id)).salary, value)
  }
  const snapshot = async () => (await pool.query(`SELECT salary,bonus,
    (SELECT count(*) FROM employee_salary_history WHERE employee_id=$1) AS history,
    (SELECT count(*) FROM audit_logs WHERE entity_id=$1 AND action='employee.salary_changed') AS audits,
    (SELECT count(*) FROM notifications WHERE recipient_user_id=$2 AND type='employee.salary_changed') AS notices
    FROM employees WHERE id=$1`, [staff.id, user.id])).rows[0]
  const raw = (salary, reason = 'Review') => apiRequest('/employees/' + staff.id + '/salary', { method: 'PATCH', body: { salary, reason } })
  await change(staff.id, '0.00')
  await change(op.id, '31.01')
  await change(manager.id, '29.99')
  const stale = await read(staff.id)
  const system = await getSalaryPolicy(clerk.id)
  assert.equal(system.source, 'system')
  const range = { timing: 'now', minSalary: '10.00', maxSalary: '40.00' }
  await createPolicy({ ...range, scope: 'default' })
  assert.equal((await getSalaryPolicy(clerk.id)).source, 'tenant')
  await assert.rejects(adjustSalary(stale, system, '20.00', 'Review'), { status: 409 })
  assert.equal((await read(staff.id)).violation, 'below_minimum')
  await change(staff.id, '10.00')
  const beforePolicy = await read(staff.id)
  const inherited = await getSalaryPolicy(clerk.id)
  const [write, publication] = await Promise.allSettled([
    adjustSalary(beforePolicy, inherited, '15.00', 'Review'),
    createPolicy({ ...range, scope: 'designation', designationId: clerk.id, minSalary: '20.00' }),
  ])
  assert.equal(publication.status, 'fulfilled')
  if (write.status === 'rejected') assert.ok([409, 422].includes(write.reason.status))
  assert.equal((await getSalaryPolicy(clerk.id)).source, 'designation')
  await change(staff.id, '20.00')
  await assert.rejects(adjustSalary(beforePolicy, inherited, '25', 'Review'), { status: 409 })
  await apiRequest('/employees/' + staff.id + '/deactivate', { method: 'PATCH', body: {} })
  await change(staff.id, '25.01')
  const before = await snapshot()
  assert.equal(Number(before.audits), write.status === 'fulfilled' ? 5 : 4)
  assert.equal(Number(before.notices), Number(before.audits) + 2)
  assert.equal((await apiRequest('/employees/' + staff.id + '/salary-history'))[0].reason, 'Review')
  for (const [value, reason, status] of [['19.99', 'Review', 422], ['25.01', 'Review', 409], ['30', ' ', 400], ['20.001', 'Review', 400]]) {
    await assert.rejects(raw(value, reason), { status })
  }
  await pool.query("ALTER TABLE notifications ADD CONSTRAINT reject_salary CHECK(type <> 'employee.salary_changed') NOT VALID")
  try { await assert.rejects(raw('32'), { status: 500 }) }
  finally { await pool.query('ALTER TABLE notifications DROP CONSTRAINT reject_salary') }
  assert.deepEqual(await snapshot(), before)
  await apiRequest('/employees/' + staff.id + '/terminate', { method: 'PATCH', body: { reason: 'Left' } })
  await assert.rejects(raw('30'), { status: 409 })
  await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='OWNER' AND p.code='employee:salary'`)
  await assert.rejects(change(op.id, '35.00'), { status: 403 })
  assert.deepEqual((await bonuses()).filter(row => row.id !== foreign.rows[0].id), original)
})
