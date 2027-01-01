import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { capacityPayload, canManageCapacity } = await import('../src/modules/organizationPolicies/managerCapacity.js')
const { saveCapacity, capacityPreview, capacityError } =
  await import('../src/modules/organizationPolicies/services/managerCapacityService.js')

const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0')
const tenant = id(1), branch = id(2), other = id(3)
const root = '/api/organization-policies/manager-limits'
const owner = { user: { accountType: 'tenant_owner', tenantId: tenant, permissions: ['manager-limit:view', 'manager-limit:manage', 'manager:view'] }, accessToken: 'owner', expiresAt: Date.now() + 600000 }
const row = { id: id(4), tenant_id: tenant, branch_id: null, max_active_managers: 4,
  effective_from: '2026-01-01T00:00:00Z', effective_to: null }
const override = { ...row, branch_id: branch, id: id(5) }
const system = { source: 'system', configured: false, max_active_managers: null, id: null }
let current, calls, failure, denied
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession(owner)
  current = system
  calls = []
  failure = denied = null
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer owner')
    const path = new URL(url).pathname + new URL(url).search
    const body = options.body && JSON.parse(options.body)
    const method = options.method ?? 'GET'
    calls.push([method, path, body])
    if (method === 'GET') {
      if (denied) return Response.json({}, { status: denied })
      const policy = current.id ? { ...current, source: current.branch_id ? 'branch' : 'tenant', configured: true } : system
      return Response.json({ success: true, data: { policy, configured: policy.configured, source: policy.source,
        effectiveAt: '2026-02-01T00:00:00Z' } })
    }
    if (failure) return Response.json({ message: 'Branch ' + branch + ' has 5 active managers. Limit: 2.' }, { status: failure })
    const data = { ...row, id: id(8), effective_from: '2026-03-01T00:00:00Z', max_active_managers: body.maxActiveManagers,
      branch_id: method === 'POST' ? body.branchId ?? null : current.branch_id }
    return Response.json({ success: true, data }, { status: method === 'POST' ? 201 : 200 })
  }
})

test('capacity requires positive integer text within the database boundary', () => {
  for (const value of ['', ' ', '-1', '0', '1.0', '3.14', '1e2', '2147483648', '+1', null, undefined, true]) {
    assert.throws(() => capacityPayload('default', value))
  }
  assert.deepEqual(capacityPayload('default', '1'), { maxActiveManagers: 1 })
  assert.deepEqual(capacityPayload(branch, '2147483647'), { branchId: branch, maxActiveManagers: 2147483647 })
})

test('organization creation and branch override of inheritance send immediate numeric payloads', async () => {
  assert.equal((await saveCapacity('default', '4')).branch_id, null)
  assert.deepEqual(calls[1], ['POST', root, { maxActiveManagers: 4 }])
  current = row
  assert.equal((await saveCapacity(branch, '6')).branch_id, branch)
  assert.deepEqual(calls[2], ['GET', root + '/effective?branchId=' + branch, undefined])
  assert.deepEqual(calls[3], ['POST', root, { branchId: branch, maxActiveManagers: 6 }])
})

test('replacements are new versions with immutable scope, no branch or scheduling fields', async () => {
  for (current of [row, override]) {
    const saved = await saveCapacity(current.branch_id ?? 'default', '3', current)
    assert.notEqual(saved.id, current.id)
    assert.equal(saved.branch_id, current.branch_id)
    assert.deepEqual(calls.at(-1), ['PUT', root + '/' + current.id, { maxActiveManagers: 3 }])
  }
})

test('invalid branch, cross-tenant, synthetic, ended and cancelled versions cannot reach the API', async () => {
  for (const target of [null, system, { ...row, effective_to: '2027-01-01T00:00:00Z' },
    { ...row, tenant_id: other }, { ...row, cancelled_at: row.effective_from }, override]) {
    await assert.rejects(saveCapacity('default', '2', target))
  }
  for (const scope of ['all', null, 'bad']) await assert.rejects(saveCapacity(scope, '2'))
  await assert.rejects(saveCapacity(other, '2', override))
  assert.equal(calls.length, 0)
})

test('inactive branch, duplicate and superseded configurations stop before a write', async () => {
  denied = 404
  await assert.rejects(saveCapacity(branch, '4'), { status: 404 })
  denied = null
  current = row
  await assert.rejects(saveCapacity('default', '3'), { status: 409 })
  current = override
  await assert.rejects(saveCapacity(branch, '2'), { status: 409 })
  current = { ...override, id: id(7) }
  await assert.rejects(saveCapacity(branch, '2', override), { status: 409 })
  assert.ok(calls.every(([method]) => method === 'GET'))
})

test('staffing and concurrent conflicts preserve backend authority and never retry writes', async () => {
  for (failure of [409, 400, 403, 404, 500]) {
    await assert.rejects(saveCapacity(branch, '2'), error => error.status === failure &&
      (failure === 409 ? /at least 5/.test(capacityError(error)) : !capacityError(error).includes(branch)))
  }
  assert.match(capacityError({ status: 409 }), /changed/)
  assert.equal(calls.filter(([method]) => method === 'POST').length, 5)
})

test('owner permission checks deny explicit restrictions and password replacement sessions', async () => {
  for (const session of [{ ...owner, mustChangePassword: true }, { ...owner, user: { ...owner.user, accountType: 'tenant_manager' } },
    { ...owner, user: { ...owner.user, permissions: ['manager-limit:view'] } }]) {
    await saveSession(session)
    assert.equal(canManageCapacity(session), false)
    await assert.rejects(saveCapacity('default', '3'), { status: 403 })
  }
  assert.equal(calls.length, 0)
})

test('organization preview excludes overrides on later pages and counts active assignments per branch', async () => {
  const manager = { id: id(6), tenant_id: tenant, role: 'manager', employment_status: 'active', branch_id: other }
  const pages = []
  globalThis.fetch = async url => {
    const { pathname, searchParams } = new URL(url)
    const ok = data => Response.json({ success: true, data })
    if (pathname === '/api/manager') return ok([manager, { ...manager, id: id(7), branch_id: branch }])
    if (pathname === '/api/branch') return ok([{ id: branch, branch_name: 'West' }, { id: other, branch_name: 'East' }])
    const page = Number(searchParams.get('page'))
    pages.push(page)
    return ok({ page, limit: 100, items: page === 1 ? Array.from({ length: 100 }, (_, i) =>
      ({ ...row, id: id(100 + i), branch_id: id(200 + i) })) : [override] })
  }
  assert.deepEqual(await capacityPreview('default'), [{ id: other, name: 'East', active: 1 }])
  assert.deepEqual(pages, [1, 2])
  assert.deepEqual(await capacityPreview(branch), [{ id: branch, active: 1 }])
})
