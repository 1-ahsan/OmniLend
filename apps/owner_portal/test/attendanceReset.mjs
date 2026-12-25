import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: {} })
const { resetDay, storedAttendance, version } = await import('../src/modules/organizationPolicies/attendancePolicy.js')
const { attendanceResetBody } = await import('../src/modules/organizationPolicies/services/attendanceService.js')
const row = {
  id: '00000000-0000-0000-0000-000000000001', timezone: 'America/New_York', effective_from: '2024-01-01',
  effective_to: null, office_start: '09:00', office_end: '17:00', working_days: [1], grace_minutes: 0,
  source: 'tenant', configured: true, schedule_enforced: true,
}
const effective = (effectiveAt, policy = row) => ({ policy, effectiveAt, source: 'tenant', configured: true })

test('tenant calendar advances through weekends, DST and year boundaries', () => {
  for (const [day, next] of [['2026-03-06', '2026-03-07'], ['2026-03-08', '2026-03-09'],
    ['2026-11-01', '2026-11-02'], ['2026-12-31', '2027-01-01'], ['2024-02-28', '2024-02-29']]) {
    assert.equal(resetDay(effective(day)), next)
  }
})

test('reset defaults to preserve and validates optional reasons', () => {
  assert.deepEqual(attendanceResetBody(), { scheduled: 'preserve' })
  assert.deepEqual(attendanceResetBody({ scheduled: 'cancel', reason: ' Test ' }), { scheduled: 'cancel', reason: 'Test' })
  assert.equal(attendanceResetBody({ reason: 'a'.repeat(500) }).reason.length, 500)
  for (const reason of [' ', 'a'.repeat(501), 'x\0y', false]) assert.throws(() => attendanceResetBody({ reason }))
  assert.throws(() => attendanceResetBody({ scheduled: 'all' }))
})

test('cancelled rows have empty intervals and cannot become reset targets', () => {
  const cancelled = { ...row, effective_to: row.effective_from, cancelled_at: '2023-12-30T00:00:00Z' }
  assert.equal(version(storedAttendance(cancelled), '2023-12-31'), 'Cancelled')
  assert.throws(() => storedAttendance({ ...cancelled, cancelled_at: null }))
  assert.throws(() => storedAttendance({ ...cancelled, effective_to: null }))
  assert.throws(() => resetDay(effective('2024-01-01', cancelled)))
  assert.throws(() => resetDay(effective('2024-01-02', { ...row, effective_to: '2024-01-02' })))
  assert.equal(resetDay(effective('2024-01-01', { ...row, effective_to: '2024-01-02', reset_mode: 'preserve' })), null)
})
