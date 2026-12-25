// Run separately with node --experimental-test-module-mocks --test test/managerCapacity.integration.js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startPortalApi } from './portalApiFixture.js'

const { apiRequest } = await import('../src/services/apiClient.js')
const { saveManager, changeManagerLifecycle, changeAssignment } = await import('../src/modules/managers/services/managerService.js')
const { changeBranchLifecycle } = await import('../src/modules/branches/services/branchService.js')
const { resetCapacity, saveCapacity, capacityPreview, effectiveCapacity, branchUsage, listCapacity } =
  await import('../src/modules/organizationPolicies/services/managerCapacityService.js')

test('manager capacity lifecycle, employment and transfer execution on the isolated API', async t => {
  const { pool, backend, user, tenant, first, second } = await startPortalApi(t)
  const { makeDue } = await backend('test/transferFixture.js')
  const { transferProcessor } = await backend('src/employee/index.js')
  const hire = branchId => saveManager({ name: 'Manager', email: randomUUID() + '@example.test', salary: '30', branchId })
  const staffing = async () => (await pool.query(`SELECT id, branch_id, employment_status, salary FROM employees
    WHERE tenant_id=$1 AND role='manager' ORDER BY id`, [tenant])).rows
  const counts = async (a, b) => assert.deepEqual(await Promise.all([branchUsage(first), branchUsage(second)]), [a, b])
  const reset = async scope => resetCapacity(scope, await effectiveCapacity(scope))
  const defaults = await effectiveCapacity('default')
  assert.equal(defaults.source, 'system')
  assert.equal(defaults.policy.max_active_managers, null)
  assert.equal((await listCapacity()).items.length, 0)

  const mover = await hire(first)
  const standby = await hire(null)
  await counts(1, 0)
  await assert.rejects(changeBranchLifecycle({ id: first, status: 'active' }, 'inactive'), /Reassign/)
  await changeBranchLifecycle({ id: second, status: 'active' }, 'inactive')
  await assert.rejects(effectiveCapacity(second), { status: 404 })
  await changeBranchLifecycle({ id: second, status: 'inactive' }, 'active')
  await changeAssignment(standby.id, 'assign', second)
  await counts(1, 1)
  const schedule = () => changeAssignment(mover.id, 'schedule', second, 'Move')
  const execute = async expected => {
    await makeDue(pool)
    const results = await transferProcessor.runOnce()
    assert.deepEqual(results.map(item => item.status), [expected])
  }
  await schedule()
  await counts(1, 1)
  const initial = await saveCapacity('default', '1')
  assert.equal((await effectiveCapacity(second)).policy.id, initial.id)
  await execute('failed')
  await counts(1, 1)
  await assert.rejects(schedule(), { status: 409 })
  await assert.rejects(hire(second), { status: 409 })
  const original = await saveCapacity(second, '2')
  const local = await saveCapacity(second, '3', original)
  assert.notEqual(local.id, original.id)
  assert.equal((await effectiveCapacity(second)).policy.id, local.id)
  assert.deepEqual((await capacityPreview('default')).map(item => item.id), [first])
  await schedule()
  await counts(1, 1)
  await execute('completed')
  await counts(0, 2)
  await changeManagerLifecycle(mover.id, 'deactivate')
  await counts(0, 1)
  await changeManagerLifecycle(mover.id, 'reactivate')
  await counts(0, 2)
  await changeManagerLifecycle(mover.id, 'terminate', 'Exit')
  await counts(0, 1)
  const designation = (await pool.query('SELECT designation_id FROM employees WHERE id=$1', [mover.id])).rows[0]
  const rehire = () => apiRequest('/employees/' + mover.id + '/rehire', { method: 'PATCH',
    body: { branchId: second, designationId: designation.designation_id, salary: 30, reason: 'Return' } })
  const tight = await saveCapacity(second, '1', local)
  await assert.rejects(rehire(), { status: 409 })
  const open = await saveCapacity(second, '3', tight)
  await rehire()
  await counts(0, 2)

  const before = await staffing()
  await assert.rejects(saveCapacity(second, '1', open), { status: 409 })
  await assert.rejects(reset(second), { status: 409 })
  assert.equal((await effectiveCapacity(second)).policy.id, open.id)
  const raised = await saveCapacity('default', '2', initial)
  // The API only accepts immediate writes. Seed a pre-existing scheduled boundary in this test cluster.
  await pool.query("UPDATE manager_limit_policies SET effective_to='2090-01-01' WHERE id=$1", [open.id])
  const future = (await pool.query(`INSERT INTO manager_limit_policies
    (tenant_id,branch_id,max_active_managers,created_by,effective_from)
    VALUES ($1,$2,4,$3,'2090-01-01') RETURNING id`, [tenant, second, user.id])).rows[0]
  const current = await effectiveCapacity(second)
  assert.equal((await resetCapacity(second, current)).policy.id, raised.id)
  assert.equal((await resetCapacity(second, current)).changed, false)
  const history = async () => (await listCapacity({ scope: second, history: true })).items
  assert.equal((await history()).find(x => x.id === future.id).cancelled_at, null)
  const gap = await saveCapacity(second, '4')
  const selected = await effectiveCapacity(second)
  const clear = () => resetCapacity(second, selected, { scheduled: 'cancel', reason: 'Review' }, true)
  assert.deepEqual((await clear()).cancelledPolicyIds, [future.id])
  assert.equal((await clear()).changed, false)
  await assert.rejects(resetCapacity(second, selected), { status: 409 })
  const again = await saveCapacity(second, '3')
  assert.equal((await reset('default')).source, 'system')
  assert.equal((await effectiveCapacity(second)).policy.id, again.id)
  assert.equal((await reset(second)).source, 'system')
  assert.deepEqual(await staffing(), before)
  const versions = []
  for (let page = 1; page <= 5; page++) {
    versions.push(...(await listCapacity({ page, limit: 2, history: true })).items)
  }
  const expected = [initial, original, local, tight, open, raised, future, gap, again]
  assert.deepEqual(versions.map(x => x.id).sort(), expected.map(x => x.id).sort())
  const cancelled = versions.find(x => x.id === future.id)
  assert.ok(cancelled.cancelled_at)
  assert.equal(cancelled.effective_to, cancelled.effective_from)
  assert.equal(versions.find(x => x.id === open.id).reset_mode, 'preserve')
  assert.equal(versions.find(x => x.id === gap.id).reset_mode, 'cancel')
  for (const [table, field, actor] of [['audit_logs', 'action', 'actor_user_id'], ['notifications', 'type', 'recipient_user_id']]) {
    const result = await pool.query(`SELECT FROM ${table} WHERE tenant_id=$1 AND entity_id=$2 AND ${field}='manager-limit.reset'
      AND metadata->>'important'='true' AND ${actor}=$3`, [tenant, gap.id, user.id])
    assert.equal(result.rowCount, 1)
  }

  const cap = await saveCapacity('default', '3')
  const race = await Promise.allSettled([saveCapacity('default', '2', cap), hire(second)])
  assert.equal(race.filter(x => x.status === 'fulfilled').length, 1)
  assert.equal(race.find(x => x.status === 'rejected').reason.status, 409)
  assert.ok(await branchUsage(second) <= (await effectiveCapacity(second)).policy.max_active_managers)
  // Only one of reset, assignment and reactivation can consume the last available slot.
  const assigned = await hire(first)
  await changeManagerLifecycle(assigned.id, 'deactivate')
  const candidate = await hire(null)
  const organization = (await effectiveCapacity('default')).policy
  await saveCapacity('default', '3', organization)
  await saveCapacity(first, '4')
  for (let i = 0; i < 3; i++) await hire(first)
  const snapshot = await effectiveCapacity(first)
  const competition = await Promise.allSettled([
    resetCapacity(first, snapshot),
    changeAssignment(candidate.id, 'assign', first),
    changeManagerLifecycle(assigned.id, 'reactivate'),
  ])
  assert.equal(competition.filter(item => item.status === 'fulfilled').length, 1)
  for (const item of competition) if (item.status === 'rejected') assert.equal(item.reason.status, 409)
  assert.equal(await branchUsage(first), (await effectiveCapacity(first)).policy.max_active_managers)
  const revoke = code => pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
    WHERE rp.role_id=r.id AND r.name='OWNER' AND rp.permission_id=p.id AND p.code=$1 RETURNING rp.role_id`, [code])
  assert.equal((await revoke('manager:view')).rowCount, 1)
  await assert.rejects(branchUsage(second), { status: 403 })
  assert.equal((await revoke('manager-limit:manage')).rowCount, 1)
  await assert.rejects(reset('default'), { status: 403 })
  assert.equal((await revoke('manager-limit:view')).rowCount, 1)
  await assert.rejects(listCapacity({ history: true }), { status: 403 })
})
