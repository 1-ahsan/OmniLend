import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
mock.module('expo-secure-store', { namedExports: {} })
const { bonusDraft, bonusPayload, canManageBonus, canSucceed } =
  await import('../src/modules/organizationPolicies/bonusDraft.js')
const id = '00000000-0000-0000-0000-000000000001'
const today = '2028-02-29'
const context = { today, prior: null, catalog: { eligible: new Map([[id, {}]]) } }
const form = { ...bonusDraft(null, id), name: ' Sale ', bonusType: 'SALES', calculationType: 'FIXED_AMOUNT',
  value: '0.01', effectiveFrom: today }
const build = fields => bonusPayload({ ...form, ...fields }, context)

test('fixed amounts and thresholds preserve exact decimal text', () => {
  assert.deepEqual(build({}), { name: 'Sale', bonusType: 'SALES', calculationType: 'FIXED_AMOUNT',
    fixedAmount: '0.01', designationIds: [id], effectiveFrom: today })
  assert.equal(build({ value: '9999999999.99' }).fixedAmount, '9999999999.99')
  assert.equal(build({ minimumQualifyingAmount: '0' }).minimumQualifyingAmount, '0')
  for (const value of ['', '0.00', '1.001', '-1', '1e4', '10000000000']) assert.throws(() => build({ value }))
  for (const minimumQualifyingAmount of ['-1', '1.001', 'NaN']) assert.throws(() => build({ minimumQualifyingAmount }))
})

test('all categories support either method without rounding or mixed fields', () => {
  for (const bonusType of ['SALES', 'RECOVERY', 'TARGET_ACHIEVEMENT', 'OTHER']) {
    assert.equal(build({ bonusType }).bonusType, bonusType)
    for (const value of ['0.0001', '99.9999', '100.0000']) {
      const body = build({ bonusType, value, calculationType: 'PERCENTAGE' })
      assert.equal(body.percentage, value)
      assert.ok(!('fixedAmount' in body))
    }
  }
  for (const value of ['0', '-0.1', '100.0001', '101', '1.23456']) assert.throws(() => build({ value, calculationType: 'PERCENTAGE' }))
})

test('required fields, dates and unique eligible assignments', () => {
  for (const patch of [{ name: ' ' }, { name: 'x'.repeat(121) }, { description: 'x'.repeat(501) },
    { bonusType: 'BAD' }, { calculationType: '' }, { effectiveFrom: '2028-02-28' }, { effectiveFrom: '2028-02-30' },
    { effectiveTo: today }, { designationIds: [] }, { designationIds: [id, id] }, { designationIds: [id.replace(/1$/, '2')] }]) {
    assert.throws(() => build(patch))
  }
})

test('successors require a later date on the latest eligible family version', () => {
  const prior = { id, policy_key: id, effective_from: today, effective_to: '2028-03-03' }
  const next = effectiveFrom => bonusPayload({ ...form, effectiveFrom }, { ...context, prior, latest: prior })
  assert.throws(() => next(today))
  assert.throws(() => next('2028-03-04'))
  assert.equal(next('2028-03-01').effectiveTo, null)
  assert.equal(next('2028-03-03').effectiveTo, null)
  assert.ok(!canSucceed(prior, prior, '2028-03-03'))
  assert.ok(!canSucceed(prior, { ...prior, id: 'other' }, today))
  assert.ok(!canSucceed({ ...prior, discontinued_at: today }, prior, today))
})

test('bonus management is owner and permission aware', () => {
  const user = { accountType: 'tenant_owner', permissions: ['bonus-policy:manage'] }
  assert.ok(canManageBonus({ user }))
  assert.ok(!canManageBonus({ user, mustChangePassword: true }))
  assert.ok(!canManageBonus({ user: { ...user, permissions: ['bonus-policy:view'] } }))
  assert.ok(!canManageBonus({ user: { ...user, accountType: 'tenant_manager' } }))
})
