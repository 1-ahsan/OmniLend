import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { saveManager, changeAssignment } = await import('../src/modules/managers/services/managerService.js')
const { bonusContext, publishBonus, effectiveBonuses } = await import('../src/modules/organizationPolicies/services/bonusService.js')
const { changeBonus, bonusFamily } = await import('../src/modules/organizationPolicies/services/bonusLifecycleService.js')
const { attendanceContext, publishAttendance, resetAttendance, effectiveAttendance } =
  await import('../src/modules/organizationPolicies/services/attendanceService.js')
const { holidayDetail, saveHoliday } = await import('../src/modules/organizationPolicies/services/holidayService.js')

test('bonus terms stay independent of employment, transfers and the tenant calendar', async t => {
  const { pool, first, second, backend } = await startPortalApi(t)
  const post = (path, body) => apiRequest(path, { method: 'POST', body })
  const patch = (path, body = {}) => apiRequest(path, { method: 'PATCH', body })
  const base = '/organization-policies/designations'
  const a = await post(base, { name: 'Advisor' })
  const b = await post(base, { name: 'Clerk' })
  const toggle = action => patch(base + '/' + a.id + '/' + action)
  const context = await bonusContext('new')
  const today = context.today
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
  const effective = (designationId, at) => effectiveBonuses(JSON.stringify({ designationId, at }))
  const form = { name: 'Independent', description: '', bonusType: 'OTHER', calculationType: 'FIXED_AMOUNT',
    value: '19.90', minimumQualifyingAmount: '', effectiveFrom: today, effectiveTo: '', designationIds: [a.id] }
  const policy = await publishBonus(form, context)
  const [attempt] = await Promise.allSettled([publishBonus(form, context), toggle('deactivate')])
  assert.equal((await bonusContext('new')).catalog.eligible.has(a.id), false)
  if (attempt.status === 'rejected') assert.ok([400, 409].includes(attempt.reason.status))
  assert.ok((await effective(a.id)).policies.some(row => row.id === policy.id))
  await assert.rejects(publishBonus(form, context), /unavailable/)
  await toggle('reactivate')
  assert.equal((await bonusContext('new')).catalog.eligible.has(a.id), true)
  const employee = await post('/employees', { name: 'Staff', branchId: first, designationId: a.id, salary: '30' })
  const path = '/employees/' + employee.id
  await pool.query('UPDATE employees SET bonus=27.15 WHERE id=$1', [employee.id])
  const check = async () => assert.equal(Number((await apiRequest(path)).bonus), 27.15)
  await patch(path + '/designation', { designationId: b.id, reason: 'Rotation' })
  await check()
  assert.equal((await effective(b.id)).source, 'system')
  await patch(path + '/terminate', { reason: 'Leave' })
  await patch(path + '/rehire', { branchId: first, designationId: a.id, salary: '30', reason: 'Return' })
  await check()
  const manager = await saveManager({ name: 'Manager', email: 'transfer@example.test', salary: '30', branchId: first })
  await changeAssignment(manager.id, 'schedule', second, 'Rotation')
  await post(path + '/transfers', { destinationBranchId: second, reason: 'Rotation' })
  const snapshot = async () => Promise.all(['employees', 'employee_salary_history', 'employee_employment_history',
    'employee_designation_history', 'employee_transfers'].map(async table => (await pool.query('SELECT * FROM ' + table + ' ORDER BY id')).rows))
  const holiday = await saveHoliday({ holidayDate: tomorrow, name: 'Office day' }, today)
  const before = await snapshot()
  const schedule = { officeStart: '09:00', officeEnd: '17:00', workingDays: [1], graceMinutes: '0',
    timezone: 'Asia/Karachi', effectiveFrom: today }
  await publishAttendance(schedule, await attendanceContext(), null)
  const current = await attendanceContext()
  await publishAttendance({ ...schedule, timezone: 'America/New_York', effectiveFrom: tomorrow }, current, current.open)
  const next = await publishBonus({ ...form, effectiveFrom: tomorrow }, await bonusContext(policy.id))
  assert.ok((await effective(a.id, tomorrow)).policies.some(row => row.id === next.id))
  await resetAttendance(await effectiveAttendance(), { scheduled: 'cancel' })
  assert.ok((await effective(a.id, tomorrow)).policies.some(row => row.id === next.id))
  await changeBonus(next, await bonusFamily(policy.policy_key), today, 'reset', { scheduled: 'cancel' })
  assert.ok(!(await effective(a.id, tomorrow)).policies.some(row => row.policy_key === policy.policy_key))
  const independent = await publishBonus({ ...form, designationIds: [b.id] }, context)
  await changeBonus(independent, [independent], today, 'discontinue')
  assert.deepEqual(await snapshot(), before)
  assert.deepEqual(await holidayDetail(holiday.id), holiday)
  const { makeDue } = await backend('test/transferFixture.js')
  const { transferProcessor } = await backend('src/employee/index.js')
  await makeDue(pool)
  assert.deepEqual((await transferProcessor.runOnce()).map(item => item.status), ['completed', 'completed'])
  await check()
})
