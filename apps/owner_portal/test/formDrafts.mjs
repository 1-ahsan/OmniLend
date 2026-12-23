import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calendarDay, clampDay, dateOnly, shiftDay } from '../src/components/dateOnly.js'

test('calendar days round-trip across offsets, DST boundaries and leap days', () => {
  const previous = process.env.TZ
  try {
    for (const zone of ['America/Los_Angeles', 'Asia/Karachi', 'Pacific/Kiritimati']) {
      process.env.TZ = zone
      for (const day of ['2024-02-29', '2026-03-08', '2026-11-01', '2027-01-01']) {
        assert.equal(dateOnly(calendarDay(day)), day)
      }
      assert.equal(shiftDay('2024-02-28', 1), '2024-02-29')
      assert.equal(shiftDay('2026-11-01', 1), '2026-11-02')
      assert.equal(shiftDay('2026-01-01', -1), '2025-12-31')
    }
  } finally {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  }
})

test('invalid and empty values stay unset and initial selection respects both limits', () => {
  for (const value of ['', null, undefined, '2025-02-29', '2025-00-01', '2026-01-01T00:00:00Z']) {
    assert.equal(calendarDay(value), undefined)
  }
  const min = calendarDay('2026-02-01')
  const max = calendarDay('2026-02-20')
  assert.equal(clampDay(calendarDay('2025-01-01'), min, max), min)
  assert.equal(clampDay(calendarDay('2027-01-01'), min, max), max)
  assert.equal(dateOnly(clampDay(calendarDay('2026-02-12'), min, max)), '2026-02-12')
})
