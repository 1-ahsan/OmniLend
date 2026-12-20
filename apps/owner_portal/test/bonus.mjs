import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
mock.module('expo-secure-store', { namedExports: {} })
const { bonusTerms, bonusResolution, bonusVersion, checkBonus, amount } =
  await import('../src/modules/organizationPolicies/bonusPolicy.js')
const { bonusDetail, listBonuses, effectiveBonuses } = await import('../src/modules/organizationPolicies/services/bonusService.js')

const id = n => '00000000-0000-0000-0000-00000000000' + n
const row = { id: id(1), tenant_id: id(2), policy_key: id(3), name: 'Reward', bonus_type: 'OTHER',
  calculation_type: 'FIXED_AMOUNT', fixed_amount: '12.50', percentage: null, minimum_qualifying_amount: null,
  effective_from: '2028-02-29', effective_to: null, discontinued_at: null, designation_ids: [id(4)] }
const rate = { ...row, id: id(5), policy_key: id(6), calculation_type: 'PERCENTAGE', percentage: '0.0001', fixed_amount: null }
const data = { source: 'designation', configured: true, policies: [row, rate] }

test('only an explicit empty system collection means no applicable policies', () => {
  const empty = { source: 'system', configured: false, policies: [] }
  assert.deepEqual(bonusResolution(empty, id(4)), empty)
  assert.deepEqual(bonusResolution(data, id(4)), data)
  for (const bad of [undefined, {}, { ...empty, policies: [row] }, { ...data, configured: false },
    { ...data, policies: [] }, { ...data, policies: [row, row] }, { ...data, policies: [null] }]) {
    assert.throws(() => bonusResolution(bad, id(4)))
  }
  assert.throws(() => bonusResolution(data, id(8)))
  assert.throws(() => bonusResolution(data, id(4), '2028-02-28'))
})

test('bonus terms preserve cents, optional thresholds and percentage precision', () => {
  assert.equal(amount('1234567890.5'), '1,234,567,890.50')
  assert.equal(amount(0), '0.00')
  assert.equal(bonusTerms(checkBonus(rate)), 'Percentage · 0.0001%')
  assert.equal(bonusTerms(checkBonus({ ...rate, percentage: '100.0000' })), 'Percentage · 100%')
  for (const percentage of [0, 101, '0.00001', null]) assert.throws(() => checkBonus({ ...rate, percentage }))
  for (const change of [{ fixed_amount: '0' }, { percentage: '1' }, { minimum_qualifying_amount: '-1' },
    { policy_key: null }, { id: null }, { designation_ids: [] }]) assert.throws(() => checkBonus({ ...row, ...change }))
})

test('discontinuation respects tenant dates and cancelled intervals never apply', () => {
  const closed = { ...row, discontinued_at: '2028-02-28T20:00:00Z', effective_to: '2028-03-01' }
  assert.equal(bonusVersion(closed, '2028-02-28'), 'Scheduled')
  assert.equal(bonusVersion(closed, '2028-02-29'), 'Current')
  assert.equal(bonusVersion(closed, '2028-03-01'), 'Discontinued')
  assert.equal(bonusVersion(row), 'Status unavailable')
  const cancelled = { ...closed, effective_to: row.effective_from }
  assert.equal(bonusVersion(checkBonus(cancelled), '2028-02-28'), 'Cancelled')
  assert.throws(() => bonusResolution({ ...data, policies: [cancelled] }, id(4)))
})

test('invalid IDs, dates and incompatible list filters fail before API access', async () => {
  await assert.rejects(bonusDetail(null), /Invalid bonus ID/)
  await assert.rejects(effectiveBonuses('{}'), /Invalid designation/)
  for (const filter of [{ mode: 'history', at: '2028-01-01' }, { page: 0 }, { at: '2027-02-29' },
    { policyKey: 'wrong' }, { bonusType: 'UNKNOWN' }]) await assert.rejects(listBonuses(JSON.stringify(filter)), /Invalid bonus filters/)
})
