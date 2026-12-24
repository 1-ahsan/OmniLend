import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: {} })
const { canManageHolidays, holidayBody, checkHoliday, holidayQuery, holidayStatus } =
  await import('../src/modules/organizationPolicies/holiday.js')
const today = '2028-02-29'
const row = { id: '00000000-0000-0000-0000-000000000001', holiday_date: today, name: 'Holiday', cancelled_at: null }
const form = { holidayDate: today, name: ' Holiday ', description: '' }

test('tenant calendar labels survive device timezone differences', () => {
  const instant = new Date('2028-02-28T20:00:00Z')
  assert.notEqual(instant.toLocaleDateString('en', { timeZone: 'Asia/Karachi' }),
    instant.toLocaleDateString('en', { timeZone: 'America/New_York' }))
  assert.equal(holidayStatus(row, today), 'Today')
  assert.equal(holidayStatus(row, '2028-03-01'), 'Past')
  assert.equal(holidayStatus(row, '2028-02-28'), 'Upcoming')
  assert.equal(holidayStatus(row), 'Status unavailable')
  assert.equal(holidayStatus({ ...row, cancelled_at: instant.toISOString() }, today), 'Cancelled')
})

test('holiday creation accepts only documented single-day fields', () => {
  assert.deepEqual(holidayBody({ ...form, branchId: row.id }, today), { name: 'Holiday', holidayDate: today })
  for (const holidayDate of ['2028-02-28', '2028-02-30', '2028-03-01T00:00:00Z', '']) {
    assert.throws(() => holidayBody({ ...form, holidayDate }, today))
  }
  for (const name of ['', '  ', 'x'.repeat(121), 'a\0b']) assert.throws(() => holidayBody({ ...form, name }, today))
  assert.throws(() => holidayBody({ ...form, description: 'a'.repeat(501) }, today))
  assert.equal(holidayBody({ ...form, description: 'a'.repeat(500) }, today).description.length, 500)
})

test('cancellation requires a reason and a live current or future record', () => {
  const body = { cancellationReason: 'Reason' }
  assert.deepEqual(holidayBody(body, today, row), body)
  for (const cancellationReason of ['', ' ', 'a'.repeat(501)]) assert.throws(() => holidayBody({ cancellationReason }, today, row))
  assert.throws(() => holidayBody(body, '2028-03-01', row))
  assert.throws(() => holidayBody(body, today, { ...row, cancelled_at: '2028-02-28T00:00:00Z', cancellation_reason: 'Prior' }))
})

test('holiday filters and response validation', () => {
  assert.equal(holidayQuery({ from: today, to: today, includeCancelled: true, page: 2 }),
    'page=2&limit=20&from=2028-02-29&to=2028-02-29&includeCancelled=true')
  assert.throws(() => holidayQuery({ from: today, to: '2028-01-01' }))
  assert.throws(() => holidayQuery({ page: 0 }))
  for (const change of [{ id: null }, { holiday_date: 'bad' }, { cancelled_at: 'bad' }, { name: '' }]) {
    assert.throws(() => checkHoliday({ ...row, ...change }))
  }
})

test('only eligible owners can manage holidays', () => {
  const user = { accountType: 'tenant_owner', permissions: ['holiday:manage'] }
  assert.ok(canManageHolidays({ user }))
  assert.ok(!canManageHolidays({ user, mustChangePassword: true }))
  assert.ok(!canManageHolidays({ user: { ...user, permissions: ['holiday:view'] } }))
  assert.ok(!canManageHolidays({ user: { ...user, accountType: 'tenant_manager' } }))
})
