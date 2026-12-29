import test from 'node:test'
import assert from 'node:assert/strict'
import { displayDay, displayTime } from '../src/components/dateOnly.js'

test('date-only fields preserve local calendar days without adding midnight', () => {
  const expected = new Date(2028, 1, 29, 12).toLocaleDateString()
  assert.equal(displayDay('2028-02-29'), expected)
  assert.equal(displayTime('2028-02-29'), expected)
})

test('event timestamps are localized and missing dates stay unavailable', () => {
  const instant = '2026-04-01T20:00:00Z'
  assert.equal(displayTime(instant), new Date(instant).toLocaleString())
  for (const value of [undefined, null, '', '2026-02-29', 'bad']) {
    assert.equal(displayDay(value), '—')
    assert.equal(displayTime(value), '—')
  }
})
