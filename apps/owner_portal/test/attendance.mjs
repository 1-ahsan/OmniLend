import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: {} })
const { checkedEffective, schedule, version } = await import('../src/modules/organizationPolicies/attendancePolicy.js')
const { transferTime } = await import('../src/modules/managers/services/managerService.js')
const policy = { id: null, source: 'system', configured: false, schedule_enforced: false, timezone: 'Asia/Karachi',
  working_days: null, office_start: null, office_end: null, grace_minutes: null }
const data = { policy, source: 'system', configured: false, effectiveAt: '2026-05-02' }

test('only explicit defaults show an unenforced schedule', () => {
  assert.ok(schedule(checkedEffective(data).policy).every(line => line.endsWith('Not set')))
  for (const change of [{ working_days: [] }, { grace_minutes: 0 }, { timezone: undefined }, { schedule_enforced: true }]) {
    assert.throws(() => checkedEffective({ ...data, policy: { ...policy, ...change } }))
  }
  assert.throws(() => checkedEffective(null))
  assert.throws(() => checkedEffective({ ...data, effectiveAt: '2026-02-30' }))
})

test('wall times, ISO days, zero grace and business date boundaries', () => {
  const row = { office_start: '09:00:00', office_end: '17:30', working_days: [1, 7], grace_minutes: 0,
    effective_from: '2026-05-01', effective_to: '2026-05-03', id: 'version', timezone: 'UTC' }
  assert.deepEqual(schedule(row), ['Office start · 09:00', 'Office end · 17:30', 'Working days · Mon, Sun', 'Grace period · 0 minutes'])
  assert.equal(version(row, '2026-04-30'), 'Scheduled')
  assert.equal(version(row, data.effectiveAt), 'Current')
  assert.equal(version(row, row.effective_to), 'Expired')
  assert.equal(version(row), 'Status unavailable')
  assert.equal(transferTime('2026-05-02T19:00:00Z', [row]), '2026-05-03 · 00:00:00 · Asia/Karachi')
})
