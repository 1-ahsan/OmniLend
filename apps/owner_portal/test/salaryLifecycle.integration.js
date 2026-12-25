// Run separately with node --experimental-test-module-mocks --test test/salaryLifecycle.integration.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { effectivePolicy, listPolicies, createPolicy, publishPolicy, resetPolicy, policyDetails, tenantTimezone } =
  await import('../src/modules/organizationPolicies/services/salaryService.js')
const { validateSalary } = await import('../src/modules/organizationPolicies/salaryPolicy.js')
const { saveManager, changeManagerLifecycle } = await import('../src/modules/managers/services/managerService.js')
const { saveEmployee } = await import('../src/modules/employees/services/employeeService.js')
const { changeEmployment } = await import('../src/modules/employees/services/employment.js')
const { changeEmployeeDesignation } = await import('../src/modules/employees/services/designationChange.js')
const { scheduleTransfer } = await import('../src/modules/employees/services/employeeTransfer.js')

test('owner portal salary lifecycle against the isolated API and transfer worker', async t => {
  const { pool, backend, tenant, first, second, legacy } = await startPortalApi(t)
  const signal = new AbortController().signal
  const systems = Object.fromEntries((await pool.query('SELECT system_code,id FROM employee_designations WHERE tenant_id=$1',
    [tenant])).rows.map(row => [row.system_code, row.id]))
  const custom = name => apiRequest('/organization-policies/designations', { method: 'POST', body: { name } })
  const clerk = await custom('Clerk'), senior = await custom('Senior')
  const scopes = [systems.BRANCH_MANAGER, systems.DATA_OPERATOR, clerk.id, senior.id]
  const effective = (scope, at) => effectivePolicy(scope, signal, at)
  const selection = (id, context = 'employee') => ({ context, branchId: first, verifiedId: id, selected: { id } })
  const person = async id => {
    const row = await apiRequest('/employees/' + id)
    return { ...row, employment: row.employment_status, designationId: row.designation_id, branchId: row.branch_id, transfers: [] }
  }
  assert.equal((await listPolicies()).items.length, 0)
  for (const scope of ['default', ...scopes]) {
    const result = await effective(scope)
    assert.equal(result.source, 'system')
    assert.equal(result.row.id, null)
    assert.equal(result.row.max_salary, null)
    validateSalary('0', result.row)
    validateSalary('9999999999.99', result.row)
  }
  const manager = await saveManager({ name: 'Manager', salary: '30', email: 'manager@example.test', branchId: second })
  const employee = await saveEmployee({ name: 'Staff', salary: '30' }, null, selection(clerk.id), signal)
  const operator = await saveEmployee({ name: 'Operator', salary: '30', email: 'op@example.test' }, null,
    selection(systems.DATA_OPERATOR, 'operator'), signal)
  assert.ok(operator.credentials?.mustChangePassword)
  const employment = async (action, input = {}) => changeEmployment(await person(employee.id), action, input, true, signal)
  await changeManagerLifecycle(manager.id, 'deactivate')
  await changeManagerLifecycle(manager.id, 'reactivate')
  await employment('deactivate')
  await employment('reactivate')
  await employment('terminate', { reason: 'Exit' })
  await employment('rehire', { ...selection(clerk.id), salary: '30', reason: 'Return' })
  for (const id of [senior.id, clerk.id]) {
    await changeEmployeeDesignation(await person(employee.id), selection(id), (await effective(id)).row, true, signal)
  }
  const transfer = { branchId: second, designationId: clerk.id, reason: 'Move' }
  await scheduleTransfer(await person(employee.id), transfer, signal)
  const { makeDue } = await backend('test/transferFixture.js')
  const { transferProcessor } = await backend('src/employee/index.js')
  await makeDue(pool)
  assert.equal((await transferProcessor.runOnce())[0].status, 'completed')
  assert.equal((await person(employee.id)).branchId, second)
  await scheduleTransfer(await person(employee.id), { ...transfer, branchId: first }, signal)

  const form = { scope: 'default', timing: 'now', minSalary: '10.01', maxSalary: '20.15' }
  const fallback = await createPolicy(form)
  for (const id of scopes) assert.equal((await effective(id)).row.id, fallback.id)
  await makeDue(pool)
  const [blocked] = await transferProcessor.runOnce()
  assert.equal(blocked.status, 'failed')
  assert.ok(blocked.failure_reason)
  assert.equal((await person(employee.id)).branchId, second)
  await assert.rejects(saveManager({ name: 'Blocked', salary: '30', email: 'blocked@example.test' }), { status: 422 })
  await assert.rejects(saveEmployee({ name: 'Blocked', email: 'other@example.test', salary: '30' }, null,
    selection(systems.DATA_OPERATOR, 'operator'), signal), /between/)
  for (const id of [employee.id, operator.id]) assert.equal((await person(id)).salary_violation, 'above_maximum')
  await changeEmployeeDesignation(await person(legacy), selection(clerk.id), null, true, signal)
  assert.equal((await person(legacy)).salary_violation, 'above_maximum')
  await assert.rejects(saveEmployee({ name: 'Blocked', salary: '30' }, null, selection(clerk.id), signal), /between/)
  await assert.rejects(scheduleTransfer(await person(employee.id), { ...transfer, branchId: first }, signal), /between/)
  await employment('deactivate')
  await assert.rejects(employment('reactivate'), /between/)
  await changeManagerLifecycle(manager.id, 'deactivate')
  await assert.rejects(changeManagerLifecycle(manager.id, 'reactivate'), { status: 422 })

  const override = { ...form, scope: 'designation', designationId: clerk.id, maxSalary: '40' }
  // Login data has no permission array. The server still controls every mutation.
  const { rows: [grant] } = await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id=r.id AND r.name='OWNER' AND rp.permission_id=p.id AND p.code='salary-policy:manage'
    RETURNING rp.role_id,rp.permission_id`)
  assert.ok(grant)
  try {
    await assert.rejects(createPolicy(override), { status: 403 })
    await assert.rejects(publishPolicy(fallback, override), { status: 403 })
    await assert.rejects(resetPolicy(fallback, await effective('default'), {}), { status: 403 })
    assert.equal((await effective('default')).row.id, fallback.id)
  } finally {
    await pool.query('INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)', [grant.role_id, grant.permission_id])
  }
  const firstVersion = await createPolicy(override)
  assert.equal((await effective(clerk.id)).row.id, firstVersion.id)
  await employment('reactivate')
  const immediate = await publishPolicy(firstVersion, { ...override, maxSalary: '41' })
  assert.equal((await effective(clerk.id)).row.id, immediate.id)
  const timezone = await tenantTimezone()
  const later = await publishPolicy(immediate, { ...override, timing: 'date', timezone, date: '2090-01-01' })
  const boundary = Date.parse(later.effective_from)
  assert.equal(timezone, 'Asia/Karachi')
  assert.equal(new Date(boundary).toISOString(), '2089-12-31T19:00:00.000Z')
  assert.equal((await effective(clerk.id, new Date(boundary - 1).toISOString())).row.id, immediate.id)
  assert.equal((await effective(clerk.id, new Date(boundary).toISOString())).row.id, later.id)
  assert.equal((await effective(clerk.id, '2090-01-02')).row.id, later.id)
  const details = await policyDetails(immediate.id, signal)
  assert.deepEqual(details.scheduled.map(row => row.id), [later.id])
  const reset = () => resetPolicy(details.row, details.applicable, {})
  assert.equal((await reset()).row.id, fallback.id)
  assert.equal((await reset()).changed, false)
  assert.equal((await effective(clerk.id, '2090-01-01')).row.id, later.id)
  const gap = await createPolicy(override)
  const cleared = await resetPolicy(gap, await effective(clerk.id), { scheduled: 'cancel', reason: 'Restore' }, true)
  assert.deepEqual(cleared.cancelledPolicyIds, [later.id])
  assert.equal((await effective(clerk.id, '2090-01-02')).row.id, fallback.id)
  assert.equal((await resetPolicy(fallback, await effective('default'), {})).source, 'system')
  for (const id of scopes) assert.equal((await effective(id)).source, 'system')
  await changeManagerLifecycle(manager.id, 'reactivate')
  const versions = []
  for (let page = 1; page <= 3; page++) versions.push(...(await listPolicies({ history: true, page, limit: 2 })).items)
  assert.deepEqual(versions.map(row => row.id).sort(), [firstVersion, immediate, later, gap, fallback].map(row => row.id).sort())
  const cancelled = versions.find(row => row.id === later.id)
  assert.ok(cancelled.cancelled_at)
  assert.equal(cancelled.effective_from, cancelled.effective_to)
  assert.equal(versions.find(row => row.id === immediate.id).reset_mode, 'preserve')
  assert.equal(versions.find(row => row.id === gap.id).reset_mode, 'cancel')
  assert.equal((await listPolicies()).items.length, 0)
  const pay = await pool.query('SELECT salary FROM employees WHERE tenant_id=$1', [tenant])
  assert.equal(pay.rowCount, 4)
  assert.ok(pay.rows.every(row => row.salary === '30.00'))
  for (const id of [employee.id, operator.id, legacy]) assert.equal((await person(id)).salary_violation, null)
})
