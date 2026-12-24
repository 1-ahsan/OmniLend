import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: {} })
const { attendancePayload, draftFor, localDay, canManageAttendance } =
  await import('../src/modules/organizationPolicies/attendanceDraft.js')
const current = { effectiveAt: '2027-01-02', policy: { timezone: 'Asia/Karachi' } }
const context = { current, rows: [], instant: Date.parse('2027-01-01T20:00:00Z') }
const form = { officeStart: '08:00', officeEnd: '09:00', graceMinutes: '0',
  workingDays: [7, 2], effectiveFrom: '2027-01-01', timezone: 'America/New_York' }
const build = change => attendancePayload({ ...form, ...change }, context, null)

test('optional defaults and wall-clock schedule validation', () => {
  assert.deepEqual(draftFor(current, null), { officeStart: '', officeEnd: '', graceMinutes: '',
    workingDays: [], timezone: 'Asia/Karachi', effectiveFrom: '' })
  assert.deepEqual(build({}), { ...form, workingDays: [2, 7], graceMinutes: 0 })
  assert.equal(build({ graceMinutes: '59' }).graceMinutes, 59)
  for (const graceMinutes of ['', '-1', '1.5', '60']) assert.throws(() => build({ graceMinutes }))
  for (const officeEnd of ['08:00', '07:59', '24:00', '09:60', '9:30']) assert.throws(() => build({ officeEnd }))
  for (const workingDays of [[], [0], [8], [1, 1], ['1']]) assert.throws(() => build({ workingDays }))
})

test('effective dates follow the incoming zone at the server instant', () => {
  assert.equal(localDay('Asia/Karachi', context.instant), '2027-01-02')
  assert.equal(localDay('America/New_York', context.instant), '2027-01-01')
  for (const timezone of ['Asia/Karachi', 'PST', 'Mars/Base', '']) assert.throws(() => build({ timezone }))
  for (const effectiveFrom of ['2026-12-31', '2027-02-29', '']) assert.throws(() => build({ effectiveFrom }))
  assert.equal(build({ timezone: 'UTC' }).timezone, 'UTC')
})

test('only an open version can receive a later successor', () => {
  const open = { id: '00000000-0000-0000-0000-000000000001', effective_from: '2027-01-03', effective_to: null,
    working_days: [7], grace_minutes: 0, office_start: '09:00:00', office_end: '10:00:00', timezone: 'UTC' }
  const draft = draftFor(current, open)
  assert.equal(draft.graceMinutes, '0')
  assert.equal(draft.officeStart, '09:00')
  const state = { ...context, open, rows: [open] }
  const publish = (effectiveFrom, prior) => attendancePayload({ ...draft, effectiveFrom }, state, prior)
  assert.throws(() => publish('2027-01-03', open))
  assert.throws(() => publish('2027-01-04', null))
  assert.equal(publish('2027-01-04', open).effectiveFrom, '2027-01-04')
  assert.throws(() => publish('2027-01-04', { ...open, effective_to: '2027-01-05' }))
})

test('attendance writes require an eligible owner', () => {
  const user = { accountType: 'tenant_owner', permissions: ['attendance-policy:manage'] }
  assert.ok(canManageAttendance({ user }))
  assert.ok(!canManageAttendance({ user, mustChangePassword: true }))
  assert.ok(!canManageAttendance({ user: { ...user, permissions: [] } }))
  assert.ok(!canManageAttendance({ user: { ...user, accountType: 'tenant_user' } }))
})
