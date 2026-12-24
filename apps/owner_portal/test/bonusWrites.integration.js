import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { saveManager } = await import('../src/modules/managers/services/managerService.js')
const { bonusContext, publishBonus, effectiveBonuses, bonusDetail } =
  await import('../src/modules/organizationPolicies/services/bonusService.js')
const { bonusDraft } = await import('../src/modules/organizationPolicies/bonusDraft.js')

test('connected bonus creation, concurrent succession and event scope', async t => {
  const { pool, tenant, user, first } = await startPortalApi(t)
  await saveManager({ name: 'Manager', email: 'bonus@example.test', salary: '30', branchId: first })
  const balances = async () => (await pool.query('SELECT id,salary,bonus FROM employees ORDER BY id')).rows
  const before = await balances()
  const local = await apiRequest('/organization-policies/designations', { method: 'POST', body: { name: 'Clerk', branchId: first } })
  const context = await bonusContext('new')
  const system = [...context.catalog.eligible.values()].find(item => item.is_system)
  const effective = at => effectiveBonuses(JSON.stringify({ designationId: local.id, at }))
  const date = n => new Date(Date.parse(context.today) + n * 86400000).toISOString().slice(0, 10)
  assert.equal((await effective()).source, 'system')
  const form = { ...bonusDraft(null, local.id), name: 'Sale', bonusType: 'SALES', calculationType: 'FIXED_AMOUNT',
    value: '9999999999.99', minimumQualifyingAmount: '0', effectiveFrom: context.today, designationIds: [local.id, system.id] }
  const firstRow = await publishBonus(form, context)
  for (const bonusType of ['RECOVERY', 'OTHER', 'TARGET_ACHIEVEMENT']) {
    await publishBonus({ ...form, name: bonusType, bonusType, calculationType: 'PERCENTAGE', value: '0.0001' }, context)
  }
  assert.equal((await effective()).policies.length, 4)
  const current = await bonusContext(firstRow.id)
  const draft = { ...bonusDraft(current.prior), name: 'Scheduled', effectiveFrom: date(1), effectiveTo: date(4) }
  const results = await Promise.allSettled([publishBonus(draft, current), publishBonus(draft, current)])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(results.find(r => r.reason).reason.status, 409)
  const successor = results.find(r => r.value).value
  assert.equal(successor.policy_key, firstRow.policy_key)
  assert.equal((await bonusDetail(firstRow.id)).effective_to, date(1))
  assert.ok((await effective()).policies.some(row => row.id === firstRow.id))
  assert.ok((await effective(date(1))).policies.some(row => row.id === successor.id))
  await assert.rejects(publishBonus(draft, await bonusContext(firstRow.id)), /latest eligible/)
  const renewal = await publishBonus({ ...draft, effectiveFrom: date(4), effectiveTo: '' }, await bonusContext(successor.id))
  assert.equal(renewal.policy_key, firstRow.policy_key)
  assert.equal(renewal.effective_to, null)
  assert.deepEqual(await balances(), before)
  for (const [action, count] of [['bonus-policy.created', 4], ['bonus-policy.updated', 2]]) {
    const audits = await pool.query('SELECT FROM audit_logs WHERE tenant_id=$1 AND action=$2 AND actor_user_id=$3', [tenant, action, user.id])
    assert.equal(audits.rowCount, count)
    const notices = await pool.query('SELECT recipient_user_id FROM notifications WHERE tenant_id=$1 AND type=$2', [tenant, action])
    assert.equal(notices.rowCount, count)
    assert.ok(notices.rows.every(row => row.recipient_user_id !== user.id))
  }
  await apiRequest('/organization-policies/designations/' + local.id + '/deactivate', { method: 'PATCH', body: {} })
  await assert.rejects(publishBonus(form, context), /became unavailable/)
  await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='OWNER' AND p.code='bonus-policy:manage'`)
  await assert.rejects(publishBonus({ ...form, designationIds: [system.id] }, context), { status: 403 })
})
