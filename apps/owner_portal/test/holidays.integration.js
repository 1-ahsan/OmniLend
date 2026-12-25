import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { holidayPage, holidayDetail, saveHoliday } = await import('../src/modules/organizationPolicies/services/holidayService.js')
const { attendanceContext, publishAttendance, resetAttendance, effectiveAttendance, resetResolution } =
  await import('../src/modules/organizationPolicies/services/attendanceService.js')
const { changeAssignment, saveManager } = await import('../src/modules/managers/services/managerService.js')
const { apiRequest } = await import('../src/services/apiClient.js')

test('organization holidays, calendar boundaries and transfer deadlines', async t => {
  const { pool, first, second, tenant, user } = await startPortalApi(t)
  const list = async filters => (await holidayPage(JSON.stringify(filters))).items
  assert.deepEqual(await list({}), [])
  const context = await attendanceContext()
  assert.equal(context.current.configured, false)
  const today = context.current.effectiveAt
  const date = n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10)
  const tomorrow = date(1)
  const manager = await saveManager({ name: 'Manager', email: 'calendar@example.test', salary: '30', branchId: first })
  await changeAssignment(manager.id, 'schedule', second, 'Move')
  const deadline = async () => (await pool.query('SELECT effective_at FROM employee_transfers WHERE tenant_id=$1 AND employee_id=$2',
    [tenant, manager.id])).rows[0].effective_at
  const original = await deadline()
  const form = { name: 'Founding day', holidayDate: tomorrow, description: 'Annual gathering' }
  async function race(operation) {
    const results = await Promise.allSettled([operation(), operation()])
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
    assert.equal(results.find(r => r.reason).reason.status, 409)
    return results.find(r => r.value).value
  }
  const holiday = await race(() => saveHoliday(form, today))
  assert.deepEqual(await holidayDetail(holiday.id), holiday)
  assert.deepEqual(await list({ from: tomorrow, to: tomorrow }), [holiday])
  assert.equal((await effectiveAttendance()).configured, false)
  const schedule = { officeStart: '08:00', officeEnd: '16:00', workingDays: [1, 2, 3], graceMinutes: '0',
    timezone: 'Asia/Karachi', effectiveFrom: today }
  await publishAttendance(schedule, context, null)
  const latest = await attendanceContext()
  await publishAttendance({ ...schedule, timezone: 'America/New_York', effectiveFrom: tomorrow }, latest, latest.open)
  const post = (path, body) => apiRequest(path, { method: 'POST', body })
  const designation = await post('/organization-policies/designations', { name: 'Calendar staff' })
  const employee = await post('/employees', { name: 'Staff', branchId: first, designationId: designation.id, salary: 30 })
  const move = await post('/employees/' + employee.id + '/transfers', { destinationBranchId: second, reason: 'Move' })
  const midnight = await pool.query("SELECT $1::date::timestamp AT TIME ZONE 'America/New_York' AS start", [tomorrow])
  assert.equal(move.effective_at, midnight.rows[0].start.toISOString())
  const reset = await resetAttendance(await effectiveAttendance())
  assert.equal(reset.effectiveAt, tomorrow)
  assert.equal(reset.policy.timezone, 'America/New_York')
  assert.equal((await resetResolution(date(2))).policy.timezone, 'America/New_York')
  assert.deepEqual(await holidayDetail(holiday.id), holiday)
  const versions = (await attendanceContext()).rows
  const cancelled = await race(() => saveHoliday({ cancellationReason: 'Date changed' }, today, holiday))
  assert.equal(cancelled.cancellation_reason, 'Date changed')
  assert.deepEqual(await list({}), [])
  await saveHoliday(form, today)
  await assert.rejects(saveHoliday({ ...form, name: 'Conflicting replacement' }, today), { status: 409 })
  assert.deepEqual(await holidayDetail(holiday.id), cancelled)
  assert.equal((await list({ includeCancelled: true })).length, 2)
  for (let i = 2; i <= 21; i++) await saveHoliday({ name: 'Event ' + i, holidayDate: date(i) }, today)
  assert.equal((await list({ page: 1 })).length, 20)
  assert.equal((await list({ page: 2 }))[0].holiday_date, date(21))
  await pool.query("INSERT INTO organization_holidays(tenant_id,created_by,name,holiday_date) VALUES ($1,$2,'Past',$3)", [tenant, user.id, date(-1)])
  const [past] = await list({ to: date(-1) })
  await assert.rejects(saveHoliday({ cancellationReason: 'Past' }, today, past), /cannot be cancelled/)
  assert.deepEqual((await attendanceContext()).rows, versions)
  assert.deepEqual(await deadline(), original)
  assert.equal((await pool.query('SELECT effective_at FROM employee_transfers WHERE id=$1', [move.id])).rows[0]
    .effective_at.toISOString(), move.effective_at)
  for (const event of ['holiday.created', 'holiday.cancelled']) {
    for (const [table, field] of [['audit_logs', 'action'], ['notifications', 'type']]) {
      const result = await pool.query(`SELECT FROM ${table} WHERE tenant_id=$1 AND ${field}=$2`, [tenant, event])
      assert.equal(result.rowCount, event === 'holiday.created' ? 22 : 1)
    }
  }
  // Change permissions only inside this disposable tenant fixture.
  const revoke = code => pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='OWNER' AND p.code=$1`, [code])
  await revoke('holiday:manage')
  await assert.rejects(saveHoliday({ ...form, holidayDate: today }, today), { status: 403 })
  assert.equal((await effectiveAttendance()).configured, true)
  await revoke('attendance-policy:view')
  await assert.rejects(effectiveAttendance(), { status: 403 })
  assert.equal((await list({})).length, 20)
})
