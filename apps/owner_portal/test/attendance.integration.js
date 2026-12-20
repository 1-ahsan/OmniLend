import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'
const { effectiveAttendance, attendancePage, attendanceDetail, attendanceContext, publishAttendance } =
  await import('../src/modules/organizationPolicies/services/attendanceService.js')
const { resetAttendance, resetResolution } = await import('../src/modules/organizationPolicies/services/attendanceService.js')

test('attendance browsing on the disposable API', async t => {
  const { pool, tenant, user } = await startPortalApi(t)
  const initial = await effectiveAttendance()
  assert.equal(initial.policy.schedule_enforced, false)
  assert.equal(initial.policy.timezone, 'Asia/Karachi')
  assert.deepEqual((await attendancePage('1:')).items, [])
  await assert.rejects(attendanceDetail(initial.policy.id))
  const context = await attendanceContext()
  assert.ok(Number.isFinite(context.instant))
  const form = {
    officeStart: '09:00', officeEnd: '17:00', workingDays: [7, 1], graceMinutes: '0',
    effectiveFrom: initial.effectiveAt, timezone: 'Asia/Karachi',
  }
  const row = await publishAttendance(form, context, null)
  await assert.rejects(publishAttendance(form, context, null), { status: 409 })
  assert.equal((await effectiveAttendance()).policy.id, row.id)
  assert.deepEqual((await attendanceDetail(row.id)).working_days, [1, 7])
  assert.equal((await attendancePage('1:' + initial.effectiveAt)).items[0].id, row.id)
  assert.deepEqual((await attendancePage('2:')).items, [])
  const latest = await attendanceContext()
  const successor = { ...form, timezone: 'America/New_York', officeStart: '08:30',
    effectiveFrom: new Date(Date.parse(initial.effectiveAt) + 172800000).toISOString().slice(0, 10) }
  const results = await Promise.allSettled([1, 2].map(() => publishAttendance(successor, latest, latest.open)))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(results.find(r => r.reason).reason.status, 409)
  assert.equal((await attendanceDetail(row.id)).effective_to, successor.effectiveFrom)
  assert.equal((await effectiveAttendance()).policy.id, row.id)
  const next = await attendanceContext()
  assert.equal(next.open.timezone, successor.timezone)
  await assert.rejects(publishAttendance(successor, next, row), /latest open/)
  for (const [table, field, actor] of [['audit_logs', 'action', 'actor_user_id'], ['notifications', 'type', 'recipient_user_id']]) {
    const { rows } = await pool.query(`SELECT ${field} AS event FROM ${table} WHERE tenant_id=$1 AND ${actor}=$2
      AND ${field} LIKE 'attendance-policy.%' ORDER BY 1`, [tenant, user.id])
    assert.deepEqual(rows.map(r => r.event), ['attendance-policy.created', 'attendance-policy.updated'])
  }
  // Run each mode in a fresh Node process and disposable cluster.
  const cancel = process.env.ATTENDANCE_RESET_MODE === 'cancel'
  const options = cancel ? { scheduled: 'cancel', reason: ' Change calendar ' } : {}
  await assert.rejects(resetAttendance(initial, options))
  for (let i = 3; i <= 21; i++) {
    const state = await attendanceContext()
    const effectiveFrom = new Date(Date.parse(initial.effectiveAt) + i * 86400000).toISOString().slice(0, 10)
    await publishAttendance({ ...successor, effectiveFrom }, state, state.open)
  }
  const current = await effectiveAttendance()
  const result = await resetAttendance(current, options)
  const tomorrow = new Date(Date.parse(initial.effectiveAt) + 86400000).toISOString().slice(0, 10)
  assert.equal(result.effectiveAt, tomorrow)
  assert.equal(result.changed, true)
  assert.equal(result.cancelledPolicyIds.length, cancel ? 20 : 0)
  assert.deepEqual(result.policy, initial.policy)
  assert.deepEqual((await resetResolution(tomorrow)).policy, initial.policy)
  const today = await effectiveAttendance()
  assert.equal(today.policy.id, row.id)
  assert.equal(today.policy.reset_mode, cancel ? 'cancel' : 'preserve')
  await assert.rejects(resetAttendance(today, options))
  const retry = await resetAttendance(current, options)
  assert.equal(retry.changed, false)
  assert.deepEqual(retry.cancelledPolicyIds, [])
  await assert.rejects(resetAttendance(current, { scheduled: cancel ? 'preserve' : 'cancel' }), { status: 409 })
  const history = await attendancePage('1::history')
  assert.equal(history.items.length, 20)
  assert.equal((await attendancePage('2::history')).items[0].id, row.id)
  assert.equal((await attendancePage('1:' + successor.effectiveFrom)).items.length, cancel ? 0 : 1)
  assert.equal((await resetResolution(successor.effectiveFrom)).policy.id, cancel ? null : next.open.id)
  for (const item of history.items) {
    assert.equal(Boolean(item.cancelled_at), cancel)
    if (cancel) assert.equal(item.effective_from, item.effective_to)
  }
  assert.equal((await pool.query("SELECT FROM audit_logs WHERE action='attendance-policy.reset' AND tenant_id=$1", [tenant])).rowCount, 1)
  assert.equal((await pool.query("SELECT FROM notifications WHERE type='attendance-policy.reset' AND recipient_user_id=$1", [user.id])).rowCount, 1)
})
