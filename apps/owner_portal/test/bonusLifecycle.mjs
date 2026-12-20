import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
mock.module('expo-secure-store', { namedExports: {} })
const { nextBonusDay, lifecyclePlan, checkedReset, resetChoices } = await import('../src/modules/organizationPolicies/bonusLifecycle.js')
const id = n => '00000000-0000-0000-0000-00000000000' + n
const today = '2028-02-29'
const row = { id: id(1), tenant_id: id(2), policy_key: id(3), name: 'Reward', bonus_type: 'OTHER',
  calculation_type: 'FIXED_AMOUNT', fixed_amount: '12.50', percentage: null, minimum_qualifying_amount: null,
  effective_from: today, effective_to: null, discontinued_at: null, designation_ids: [id(4)] }
const future = { ...row, id: id(5), effective_from: '2028-04-01', designation_ids: [id(6)] }

test('reset controls suppress no-op and immutable changes while retaining eligible cancellation', () => {
  const closing = { ...row, effective_to: '2028-03-01', discontinued_at: '2028-02-29T10:00:00Z' }
  const immutable = { ...future, effective_to: '2028-05-01', discontinued_at: closing.discontinued_at }
  assert.deepEqual(resetChoices(closing, [future, closing], today), { preserve: false, cancel: true })
  assert.deepEqual(resetChoices(row, [immutable, row], today), { preserve: true, cancel: false })
  assert.deepEqual(resetChoices(immutable, [immutable, row], today), { preserve: false, cancel: false })
  assert.deepEqual(resetChoices(row, [row], today), { preserve: true, cancel: false })
})

test('tenant calendar labels advance independently of device timezone', () => {
  assert.equal(nextBonusDay(today), '2028-03-01')
  assert.equal(nextBonusDay('2026-03-08'), '2026-03-09')
  assert.equal(nextBonusDay('2026-12-31'), '2027-01-01')
  assert.throws(() => nextBonusDay('2026-02-29'))
})

test('discontinuation only shortens the latest version and accepts only an end date', () => {
  const stop = (record, effectiveTo) => lifecyclePlan(record, [record], today, 'discontinue', { effectiveTo, reason: 'unused' })
  assert.deepEqual(stop(row).body, { effectiveTo: '2028-03-01' })
  assert.equal(stop(future).date, future.effective_from)
  assert.throws(() => stop(future, '2028-03-31'))
  assert.throws(() => stop(row, today))
  assert.throws(() => stop({ ...row, effective_to: '2028-03-01' }))
  assert.throws(() => lifecyclePlan(row, [future, row], today, 'discontinue'))
  assert.throws(() => stop({ ...row, discontinued_at: '2028-02-28T20:00:00Z', effective_to: '2028-03-05' }))
})

test('reset protects scheduled assignments unless explicitly cancelled', () => {
  const reset = (selected, options) => lifecyclePlan(selected, [future, row], today, 'reset', options)
  assert.deepEqual(reset(row).body, { scheduled: 'preserve' })
  assert.throws(() => reset(future))
  const plan = reset(future, { scheduled: 'cancel', reason: ' Scope ' })
  assert.equal(plan.body.reason, 'Scope')
  assert.deepEqual(plan.rows.flatMap(item => item.designation_ids), [id(6), id(4)])
  for (const reason of [' ', 'a'.repeat(501), 'a\0b']) assert.throws(() => reset(row, { reason }))
  assert.throws(() => reset({ ...row, id: null }))
  assert.throws(() => lifecyclePlan(row, [row, { ...future, policy_key: id(7) }], today, 'reset'))
  assert.throws(() => lifecyclePlan(row, [row], today, 'delete'))
})

test('reset retries retain the family identity and do not invent cancellations', () => {
  const plan = lifecyclePlan(row, [row], today, 'reset')
  const data = { policyKey: row.policy_key, effectiveDate: plan.date, changed: false, cancelledPolicyIds: [] }
  assert.deepEqual(checkedReset(data, row, plan), data)
  for (const change of [{ policyKey: id(9) }, { changed: null }, { effectiveDate: null }, { cancelledPolicyIds: [future.id] }]) {
    assert.throws(() => checkedReset({ ...data, ...change }, row, plan))
  }
})
