import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { calendarDay, clampDay, dateOnly, shiftDay } from '../src/components/dateOnly.js'
import { clearDraft, draftKey, readDraft, updateDraft } from '../src/drafts/store.js'

mock.module('expo-secure-store', { namedExports: {
  setItemAsync: async () => {}, deleteItemAsync: async () => {},
} })
const { saveSession, logout } = await import('../src/modules/auth/session.js')
const signIn = (id = 'owner', tenantId = 'org') => saveSession({ user: { id, tenantId } })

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

test('employee drafts survive configuration changes and restore only changed fields', async () => {
  await signIn()
  const initial = { name: '', branchId: null, selected: null, salary: '', phone: '' }
  const key = draftKey('employee', 'create')
  updateDraft(key, initial, { ...initial, name: 'Amina', branchId: 'one', salary: '75' })
  for (const resource of ['designation', 'salary-create']) {
    const other = draftKey(resource, 'create')
    updateDraft(other, { name: '' }, { name: 'Sales' })
    clearDraft(other)
    assert.equal(readDraft(draftKey('employee', 'create')).salary, '75')
  }
  updateDraft(key, initial, values => ({ ...values, selected: { id: 'new', name: 'Sales', is_active: true } }))
  const restored = { ...initial, phone: 'updated', ...readDraft(key) }
  assert.deepEqual(restored, { name: 'Amina', branchId: 'one', salary: '75', phone: 'updated',
    selected: { id: 'new', name: 'Sales' } })
})

test('form type, operation and record independently identify drafts', async () => {
  await signIn()
  const keys = [['branch', 'create'], ['branch', 'a'], ['branch', 'b'], ['manager', 'a'],
    ['salary', 'a', 'reset'], ['salary', 'a', 'update']].map(parts => draftKey(...parts))
  keys.forEach((key, i) => updateDraft(key, { value: '' }, { value: String(i) }))
  clearDraft(keys[0])
  assert.equal(readDraft(keys[0]), undefined)
  keys.slice(1).forEach((key, i) => assert.equal(readDraft(key).value, String(i + 1)))
})

test('drafts exclude credential fields, unlisted values and API metadata', async () => {
  await signIn()
  const initial = { password: '', accessToken: '', temporaryPassword: '', credentials: null, selected: null }
  const key = draftKey('employee', 'create')
  updateDraft(key, initial, { password: 'x', accessToken: 'x', temporaryPassword: 'x', credentials: 'x',
    extra: 'x', selected: { id: '1', name: 'Sales', accessToken: 'x' } })
  assert.deepEqual(readDraft(key), { selected: { id: '1', name: 'Sales' } })
})

test('logout, user and organization changes invalidate old drafts and late writes', async () => {
  await signIn()
  for (const change of [() => signIn('other'), () => signIn('other', 'second'), logout]) {
    const old = draftKey('manager', 'create')
    updateDraft(old, { name: '' }, { name: 'private' })
    await change()
    updateDraft(old, { name: '' }, { name: 'late' })
    assert.equal(readDraft(old), undefined)
    assert.equal(readDraft(draftKey('manager', 'create')), undefined)
  }
  assert.equal(draftKey('manager', 'create'), null)
  await signIn()
  assert.equal(readDraft(draftKey('manager', 'create')), undefined)
})
