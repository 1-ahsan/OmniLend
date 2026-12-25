import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { effectiveAttendance } = await import('../src/modules/organizationPolicies/services/attendanceService.js')
const { directory } = await import('../src/modules/organizationPolicies/services/salaryService.js')
const { listBonuses, effectiveBonuses, bonusDetail } = await import('../src/modules/organizationPolicies/services/bonusService.js')
const { bonusVersion, bonusTerms } = await import('../src/modules/organizationPolicies/bonusPolicy.js')

test('bonus browsing on an isolated tenant with multiple families and scoped versions', async t => {
  const { pool, first, second, legacy } = await startPortalApi(t)
  await pool.query('UPDATE employees SET bonus=42 WHERE id=$1', [legacy])
  const balances = async () => (await pool.query('SELECT id,salary,bonus FROM employees ORDER BY id')).rows
  const before = await balances()
  const { effectiveAt: today, policy } = await effectiveAttendance()
  assert.equal(policy.timezone, 'Asia/Karachi')
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
  const list = async filters => (await listBonuses(JSON.stringify(filters))).items
  const effective = (designationId, at) => effectiveBonuses(JSON.stringify({ designationId, at }))
  const create = branchId => apiRequest('/organization-policies/designations', { method: 'POST', body: { name: 'Clerk', branchId } })
  const local = await create(first)
  const remote = await create(second)
  const catalog = await directory(null, new AbortController().signal)
  assert.equal(catalog.branches.get(catalog.names.get(local.id).branch_id), 'First')
  const system = [...catalog.names.values()].find(row => row.is_system && row.is_active)
  assert.deepEqual(await effective(system.id), { source: 'system', configured: false, policies: [] })
  assert.deepEqual(await list({}), [])
  // Seed additional pages directly in the disposable API.
  const base = '/organization-policies/bonus-policies'
  const fixed = { name: 'Sale', bonusType: 'SALES', calculationType: 'FIXED_AMOUNT', fixedAmount: '1234.50',
    minimumQualifyingAmount: '100.00', designationIds: [system.id, local.id], effectiveFrom: today }
  const seed = body => apiRequest(base, { method: 'POST', body })
  const a = await seed(fixed)
  const b = await seed({ name: 'Recovery', bonusType: 'RECOVERY', calculationType: 'PERCENTAGE',
    percentage: '2.1250', designationIds: [local.id], effectiveFrom: today })
  assert.equal((await effective(local.id)).policies.length, 2)
  assert.equal((await effective(system.id)).policies.length, 1)
  assert.equal((await effective(remote.id)).source, 'system')
  assert.equal(bonusTerms(await bonusDetail(a.id)), 'Fixed amount · 1,234.50')
  assert.equal(bonusTerms(await bonusDetail(b.id)), 'Percentage · 2.125%')
  const successor = await apiRequest(base + '/' + a.id, { method: 'PUT', body: {
    ...fixed, effectiveFrom: tomorrow, designationIds: [remote.id],
  } })
  const family = await list({ mode: 'history', policyKey: a.policy_key })
  assert.deepEqual(family.map(row => row.id), [successor.id, a.id])
  assert.equal(bonusVersion(family[0], today), 'Scheduled')
  assert.equal(bonusVersion(family[1], tomorrow), 'Expired')
  assert.equal((await effective(remote.id, tomorrow)).policies[0].id, successor.id)
  assert.equal((await effective(local.id, tomorrow)).policies.length, 1)
  assert.equal((await list({ mode: 'inactive' }))[0].id, successor.id)
  assert.equal((await list({ bonusType: 'RECOVERY', designationId: local.id, at: tomorrow }))[0].id, b.id)
  await apiRequest(base + '/' + b.id + '/discontinue', { method: 'PATCH', body: {} })
  assert.equal(bonusVersion(await bonusDetail(b.id), today), 'Current')
  assert.equal(bonusVersion(await bonusDetail(b.id), tomorrow), 'Discontinued')
  for (let i = 0; i < 19; i++) await seed({ ...fixed, name: 'Policy ' + i, designationIds: [system.id] })
  assert.equal((await list({ page: 1 })).length, 20)
  assert.equal((await list({ page: 2 })).length, 1)
  assert.deepEqual(await balances(), before)
  await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='OWNER' AND p.code='bonus-policy:view'`)
  await assert.rejects(effective(system.id), { status: 403 })
  await assert.rejects(bonusDetail(a.id), { status: 403 })
  await assert.rejects(list({}), { status: 403 })
})
