import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { listCapacity, effectiveCapacity, branchUsage, capacityBranches } =
  await import('../src/modules/organizationPolicies/services/managerCapacityService.js')
const { remainingCapacity } = await import('../src/modules/organizationPolicies/managerCapacity.js')
const { saveManager, changeAssignment, changeManagerLifecycle } = await import('../src/modules/managers/services/managerService.js')
const id = n => '00000000-0000-0000-0000-00000000000' + n
const tenant = id(1), branch = id(2), other = id(3)
const root = '/api/organization-policies/manager-limits'
const user = { accountType: 'tenant_owner', tenantId: tenant, permissions: ['manager-limit:view', 'manager-limit:manage', 'manager:view'] }
const login = actor => saveSession({ user: actor, accessToken: 'token', expiresAt: Date.now() + 60000 })
const now = '2026-12-20T00:00:00.000Z'
const system = { id: null, source: 'system', configured: false, max_active_managers: null }
const globalRow = { id: id(4), tenant_id: tenant, branch_id: null, max_active_managers: 3, effective_from: now, effective_to: null }
const local = { ...globalRow, id: id(5), branch_id: branch, max_active_managers: 1 }
const wrap = policy => ({ policy, configured: policy.configured, source: policy.source, effectiveAt: now })
let calls, reply
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await login(user)
  calls = []
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer token')
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.body, undefined)
    assert.equal(options.cache, 'no-store')
    calls.push(url.replace('https://test.invalid', ''))
    return typeof reply === 'number' ? Response.json({}, { status: reply }) : Response.json({ success: true, data: reply })
  }
})

test('system capacity has no configured version or finite ceiling, even with active managers', async () => {
  reply = wrap(system)
  for (const scope of ['all', 'default', branch]) {
    const result = await effectiveCapacity(scope)
    assert.equal(result.label, 'System default')
    assert.equal(result.policy.id, null)
    assert.equal(remainingCapacity(result.policy.max_active_managers, 9), 'Unlimited')
  }
  reply = { items: [], page: 1, limit: 20 }
  assert.deepEqual((await listCapacity()).items, [])
  assert.deepEqual(calls, [root + '/effective', root + '/effective', root + '/effective?branchId=' + branch, root + '?page=1&limit=20'])
})

test('organization, inherited and branch limits follow the requested scope', async () => {
  reply = wrap({ ...globalRow, source: 'tenant', configured: true })
  assert.equal((await effectiveCapacity('default')).label, 'Organization default')
  assert.equal((await effectiveCapacity(branch)).label, 'Inherited organization default')
  reply = wrap({ ...local, source: 'branch', configured: true })
  assert.equal((await effectiveCapacity(branch)).label, 'Branch override')
  await assert.rejects(effectiveCapacity('default'))
  await assert.rejects(effectiveCapacity(other))
})

test('list queries preserve pagination and scope without client tenant selectors', async () => {
  reply = { items: [globalRow], page: 2, limit: 1 }
  assert.deepEqual((await listCapacity({ page: 2, limit: 1, scope: 'default', tenantId: other })).items, [globalRow])
  reply = { items: [local], page: 1, limit: 20 }
  assert.deepEqual((await listCapacity({ scope: branch })).items, [local])
  assert.deepEqual(calls, [root + '?page=2&limit=1&default=true', root + '?page=1&limit=20&branchId=' + branch])
  for (const options of [{ page: 0 }, { limit: 101 }, { scope: 'bad' }, { scope: null }]) await assert.rejects(listCapacity(options))
  assert.equal(calls.length, 2)
  await assert.rejects(listCapacity({ scope: other }))
  await assert.rejects(listCapacity({ scope: 'default' }))
})

test('bad scope, synthetic list entries, malformed limits and stale intervals fail closed', async () => {
  for (reply of [null, {}, system, { ...wrap(system), source: 'branch' }, wrap({ ...system, id: branch }),
    wrap({ ...system, cancelled_at: now }), wrap({ ...system, reset_mode: 'cancel' }),
    wrap({ ...system, max_active_managers: 0 }), { ...wrap(system), effectiveAt: 'bad' }]) {
    await assert.rejects(effectiveCapacity(branch))
  }
  for (const patch of [{ id: null }, { tenant_id: other }, { max_active_managers: null }, { max_active_managers: 0 },
    { max_active_managers: 2.5 }, { max_active_managers: 2147483648 }, { effective_to: now }, { cancelled_at: now }]) {
    reply = { items: [{ ...local, ...patch }], page: 1, limit: 20 }
    await assert.rejects(listCapacity())
  }
  reply = wrap({ ...local, configured: true, source: 'branch', effective_from: '2027-01-01T00:00:00Z' })
  await assert.rejects(effectiveCapacity(branch))
  reply = { items: [system], page: 1, limit: 20 }
  await assert.rejects(listCapacity())
})

test('count only active assigned managers in a complete tenant roster', async () => {
  const manager = { id: id(4), tenant_id: tenant, role: 'manager', branch_id: branch, employment_status: 'active' }
  reply = [manager, { ...manager, id: id(5), branch_id: other }, { ...manager, id: id(6), branch_id: null },
    { ...manager, id: id(7), employment_status: 'inactive' }, { ...manager, id: id(8), employment_status: 'terminated' }]
  assert.equal(await branchUsage(branch), 1)
  assert.equal(calls[0], '/api/manager')
  assert.equal(remainingCapacity(3, 1), 2)
  assert.equal(remainingCapacity(1, 1), 0)
  assert.equal(remainingCapacity(3, undefined), 'Unavailable')
  for (reply of [{ items: [manager] }, [manager, manager], [{ ...manager, tenant_id: other }], [{}], 403]) {
    await assert.rejects(branchUsage(branch))
  }
  reply = []
  assert.equal(await branchUsage(branch), 0)
})

test('permission restrictions and request failures cannot manufacture unlimited capacity', async () => {
  for (const actor of [{ ...user, accountType: 'tenant_manager' }, { ...user, permissions: [] }]) {
    await login(actor)
    await assert.rejects(effectiveCapacity('all'), { status: 403 })
    await assert.rejects(listCapacity(), { status: 403 })
  }
  await login({ ...user, permissions: ['manager-limit:view'] })
  await assert.rejects(branchUsage(branch), { status: 403 })
  assert.equal(calls.length, 0)
  for (reply of [403, 404, 500]) await assert.rejects(effectiveCapacity(branch), { status: reply })
  reply = wrap(system)
  assert.equal((await effectiveCapacity(branch)).source, 'system')
  reply = 401
  await assert.rejects(listCapacity(), { status: 401 })
})

test('branch directory loads without manager access and protected navigation keeps salary routes', async () => {
  reply = [{ id: branch, branch_name: 'North', status: 'active', code: 'N' }]
  assert.equal((await capacityBranches(null)).at(0).name, 'North')
  assert.deepEqual(calls, ['/api/branch'])
  const routes = readFileSync('app/_layout.jsx', 'utf8').split('<Stack.Protected guard={signedIn}>')[1].split('        </Stack.Protected>\n      </Stack>')[0]
  for (const path of ['manager-limits', 'salary/index']) assert.ok(routes.includes('name="organization-policies/' + path + '"'))
})

test('current capacity conflicts are recognized across manager operations', async () => {
  globalThis.fetch = async () => Response.json({ message: 'Branch ' + branch + ' has 2 active managers. Limit: 2.' }, { status: 409 })
  await assert.rejects(saveManager({ name: 'Test', email: 'test@example.test', branchId: branch }), /capacity/)
  await assert.rejects(changeAssignment(id(4), 'assign', branch), /capacity/)
  await assert.rejects(changeAssignment(id(4), 'schedule', branch, 'Move'), /capacity/)
  await assert.rejects(changeManagerLifecycle(id(4), 'reactivate'), /manager limit/)
})
