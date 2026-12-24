import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { saveManager } = await import('../src/modules/managers/services/managerService.js')
const { bonusContext, effectiveBonuses, bonusDetail } = await import('../src/modules/organizationPolicies/services/bonusService.js')
const { bonusFamily, changeBonus } = await import('../src/modules/organizationPolicies/services/bonusLifecycleService.js')
const { bonusVersion } = await import('../src/modules/organizationPolicies/bonusPolicy.js')

test('family reset, discontinuation, scope, retries and publication races', async t => {
  const { pool, tenant, user, first } = await startPortalApi(t)
  await saveManager({ name: 'Manager', email: 'bonus@example.test', salary: '30', branchId: first })
  const balances = async () => (await pool.query('SELECT id,salary,bonus FROM employees ORDER BY id')).rows
  const before = await balances()
  const local = await apiRequest('/organization-policies/designations', { method: 'POST', body: { name: 'Clerk', branchId: first } })
  const { today, catalog } = await bonusContext('new')
  const system = [...catalog.eligible.values()].find(item => item.is_system)
  const date = n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10)
  const effective = (designationId, at) => effectiveBonuses(JSON.stringify({ designationId, at }))
  const base = '/organization-policies/bonus-policies'
  const body = { name: 'Reward', bonusType: 'OTHER', calculationType: 'FIXED_AMOUNT', fixedAmount: '12.50',
    designationIds: [system.id, local.id], effectiveFrom: today }
  const create = overrides => apiRequest(base, { method: 'POST', body: { ...body, ...overrides } })
  const update = (row, n) => apiRequest(base + '/' + row.id, { method: 'PUT', body: { ...body, effectiveFrom: date(n) } })
  const change = async (row, action, options) => changeBonus(await bonusDetail(row.id), await bonusFamily(row.policy_key), today, action, options)
  const a = await create()
  const b = await create({ name: 'Independent', designationIds: [local.id] })
  let next = a
  for (let i = 2; i <= 21; i++) next = await update(next, i)
  assert.equal((await bonusFamily(a.policy_key)).length, 21)
  const result = await change(a, 'reset', { reason: 'Review' })
  assert.equal(result.effectiveDate, date(1))
  assert.equal(result.changed, true)
  assert.equal((await effective(local.id)).policies.length, 2)
  assert.deepEqual((await effective(local.id, date(1))).policies.map(row => row.id), [b.id])
  assert.equal((await effective(system.id, date(1))).source, 'system')
  assert.equal((await effective(system.id, date(2))).policies[0].policy_key, a.policy_key)
  assert.equal((await change(a, 'reset')).changed, false)
  const cancelled = await change(next, 'reset', { scheduled: 'cancel' })
  assert.equal(cancelled.cancelledPolicyIds.length, 20)
  assert.equal((await change(a, 'reset', { scheduled: 'cancel' })).changed, false)
  assert.equal((await effective(system.id, date(2))).source, 'system')
  assert.equal((await effective(local.id, date(21))).policies[0].id, b.id)
  const history = await bonusFamily(a.policy_key)
  assert.ok(history.slice(0, 20).every(row => bonusVersion(row, today) === 'Cancelled'))
  await assert.rejects(change(next, 'reset', { scheduled: 'cancel' }), /current or scheduled/)
  assert.equal((await pool.query("SELECT FROM audit_logs WHERE tenant_id=$1 AND action='bonus-policy.reset'", [tenant])).rowCount, 21)
  const notices = await pool.query("SELECT recipient_user_id FROM notifications WHERE tenant_id=$1 AND type='bonus-policy.reset'", [tenant])
  assert.equal(notices.rows.filter(row => row.recipient_user_id === user.id).length, 21)
  assert.equal(notices.rowCount, 42)
  assert.equal((await change(b, 'discontinue', { effectiveTo: date(5) })).effectiveDate, date(5))
  await assert.rejects(change(b, 'reset'), { status: 409 })
  assert.equal((await effective(local.id, date(5))).source, 'system')
  const scheduled = await create({ effectiveFrom: date(6) })
  await change(scheduled, 'discontinue')
  assert.equal(bonusVersion(await bonusDetail(scheduled.id), today), 'Cancelled')
  const race = await create()
  const rows = [race]
  const results = await Promise.allSettled([update(race, 4), changeBonus(race, rows, today, 'discontinue'),
    changeBonus(race, rows, today, 'reset', { scheduled: 'cancel' })])
  assert.ok(results.some(r => r.status === 'fulfilled'))
  for (const r of results) if (r.status === 'rejected') assert.equal(r.reason.status, 409)
  assert.equal((await effective(system.id)).policies.filter(row => row.policy_key === race.policy_key).length, 1)
  assert.deepEqual(await balances(), before)
})
