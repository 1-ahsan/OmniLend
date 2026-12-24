import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { loadManagers, filterManagers, saveManager } = await import('../src/modules/managers/services/managerService.js')
const { loadBranches } = await import('../src/modules/branches/services/branchService.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const branch = { id: id.replace(/1$/, '2'), branch_name: 'North' }
const designation = { id: id.replace(/1$/, '3'), name: 'Branch Manager' }
const person = {
  id, name: 'Sam', role: 'manager', email: 'sam@example.invalid', phone: '123',
  account_status: 'locked', login_eligible: false, must_change_password: true,
  branch_id: branch.id, designation_id: designation.id, employment_status: 'active',
  salary: 'private', bonus: 'private', password_hash: 'private', accessToken: 'private', cnic: 'private',
}
const signal = new AbortController().signal
const endpoint = '/organization-policies/designations?scope=system&limit=100&page=1'
let calls
let routes
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  calls = []
  routes = {
    '/manager': [person], ['/manager/' + id]: person, '/branch': [branch], [endpoint]: { items: [designation] },
    ['/employees/' + id + '/transfers']: [],
    ['/employees/' + id + '/history']: [{ id: 'e', previous_status: 'inactive', new_status: 'active', effective_at: '2026-01-01' }],
    ['/employees/' + id + '/branch-history']: [{ id: 'b', branch_id: branch.id, effective_from: '2026-01-01', effective_to: null }],
  }
  globalThis.fetch = async (url, options) => {
    const path = url.slice(process.env.EXPO_PUBLIC_API_URL.length)
    calls.push(path)
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    assert.equal(options.method ?? 'GET', 'GET')
    const value = routes[path]
    const status = typeof value === 'number' ? value : 200
    return Response.json({ success: status === 200, data: value, message: 'private' }, { status })
  }
})

test('one collection request per resource, safe projection, independent employment and account data', async () => {
  routes['/manager'] = Array.from({ length: 30 }, (_, i) => ({ ...person, id: id.slice(0, -2) + String(i).padStart(2, '0') }))
  const data = await loadManagers(undefined, signal)
  assert.equal(data.rows.length, 30)
  assert.deepEqual(calls.sort(), ['/manager', '/branch', endpoint].sort())
  assert.equal(data.rows[0].employment, 'active')
  assert.equal(data.rows[0].accountStatus, 'locked')
  assert.equal(data.rows[0].loginEligible, false)
  assert.equal(data.rows[0].designation, designation.name)
  assert.equal(data.rows[0].branch.name, branch.branch_name)
  assert.ok(!JSON.stringify(data).includes('private'))
})

test('search and filters distinguish unassigned, missing branches and terminated managers', async () => {
  routes['/manager'].push({ ...person, id: id.replace(/1$/, '4'), branch_id: null, employment_status: 'inactive' },
    { ...person, id: id.replace(/1$/, '5'), branch_id: id, employment_status: 'terminated', designation_id: null })
  const { rows } = await loadManagers(undefined, signal)
  for (const term of [' SAM ', 'north', '123', 'manager', '@example']) {
    assert.deepEqual(filterManagers(rows, term, branch.id, 'active'), [rows[0]])
  }
  assert.deepEqual(filterManagers(rows, '', 'unassigned', 'inactive'), [rows[1]])
  assert.equal(rows[1].branch.name, 'Unassigned')
  assert.deepEqual(filterManagers(rows, '', 'unavailable', 'terminated'), [rows[2]])
  assert.equal(rows[2].branch.id, null)
  assert.equal(rows[2].designation, 'Unresolved')
  assert.deepEqual(filterManagers(rows, 'missing', '', ''), [])
})

test('detail uses employee ID for both histories and keeps manager IDs for reverse navigation', async () => {
  const data = await loadManagers(id, signal)
  assert.equal(data.employmentHistory[0].previous, 'inactive')
  assert.equal(data.branchHistory[0].branch.name, 'North')
  assert.equal(data.branchHistory[0].to, null)
  assert.equal(calls.length, 6)
  routes['/branch/' + branch.id] = branch
  routes['/manager'].push({ ...person, employment_status: 'inactive' })
  const { rows } = await loadBranches(branch.id, signal)
  assert.deepEqual(rows[0].assignedManagers, [{ id, name: 'Sam' }])
})

test('empty list skips lookups and invalid IDs never reach transport', async () => {
  routes['/manager'] = []
  assert.deepEqual((await loadManagers(undefined, signal)).rows, [])
  await assert.rejects(loadManagers('invalid', signal), { status: 400 })
  assert.deepEqual(calls, ['/manager'])
})

test('partial permission failures are distinguished from empty history', async () => {
  routes['/branch'] = 403
  routes[endpoint] = 403
  routes['/employees/' + id + '/history'] = 403
  routes['/employees/' + id + '/branch-history'] = []
  const data = await loadManagers(id, signal)
  assert.match(data.warning, /restricted/)
  assert.equal(data.rows[0].branch.id, null)
  assert.equal(data.employmentHistory, null)
  assert.deepEqual(data.branchHistory, [])
  assert.ok(snapshot().session)
})

test('manager errors are sanitized and a related 401 expires the session', async () => {
  for (const status of [400, 403, 404, 409, 500]) {
    routes['/manager'] = status
    await assert.rejects(loadManagers(undefined, signal), err => err.status === status && !err.message.includes('private'))
    assert.ok(snapshot().session)
  }
  routes['/branch'] = 401
  await assert.rejects(loadManagers(id, signal), { status: 401 })
  assert.equal(snapshot().session, null)
})

test('account eligibility and private detail fields come from the authorized response', async () => {
  for (const [account_status, login_eligible, must_change_password] of [
    [null, false, null], ['active', true, true], ['inactive', false, false], ['active', false, false],
  ]) {
    routes['/manager/' + id] = { ...person, account_status, login_eligible, must_change_password }
    const { rows: [row] } = await loadManagers(id, signal)
    assert.deepEqual([row.accountStatus, row.loginEligible, row.mustChangePassword],
      [account_status, login_eligible, must_change_password])
    assert.equal(row.cnic, person.cnic)
    assert.equal(row.salary, person.salary)
    assert.equal(row.bonus, person.bonus)
    assert.ok(!('password_hash' in row))
  }
})

test('creation preserves amounts, permits unassigned managers and excludes privileged fields', async () => {
  const values = { name: ' Sam ', email: 'SAM@example.invalid', salary: '9999999999.99', bonus: '0.10', role: 'owner' }
  for (const invalid of [{ name: '' }, { email: 'bad' }, { salary: '-1' }, { bonus: '0.001' },
    { salary: '10000000000' }, { joiningDate: '2026-02-29' }, { branchId: 'bad' }]) {
    await assert.rejects(saveManager({ ...values, ...invalid }))
  }
  assert.deepEqual(calls, [])
  for (const branchId of [null, branch.id]) {
    globalThis.fetch = async (url, options) => {
      assert.ok(url.endsWith('/manager'))
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body), { name: person.name, email: person.email, salary: values.salary, bonus: values.bonus, branchId })
      return Response.json({ success: true, data: { id, branch_id: branchId } })
    }
    assert.equal((await saveManager({ ...values, branchId })).branchId, branchId)
  }
})

test('profile update rejects clearing and only sends permitted changes by employee ID', async () => {
  const { rows: [profile] } = await loadManagers(id, signal, true)
  assert.deepEqual(calls, ['/manager/' + id])
  profile.joined = '2025-01-01'
  const values = { ...profile, joiningDate: profile.joined, salary: '50', email: 'changed', branchId: branch.id }
  for (const key of ['phone', 'cnic', 'joiningDate']) {
    await assert.rejects(saveManager({ ...values, [key]: ' ' }, profile), /cannot be cleared/)
  }
  await assert.rejects(saveManager(values, profile), /Change a profile/)
  globalThis.fetch = async (url, options) => {
    assert.ok(url.endsWith('/manager/' + id))
    assert.equal(options.method, 'PUT')
    assert.deepEqual(JSON.parse(options.body), { name: 'New name' })
    return Response.json({ success: true, data: person })
  }
  assert.deepEqual(await saveManager({ ...values, name: 'New name' }, profile), { id, branchId: branch.id })
})

test('manager write errors protect internal details and preserve centralized expiry', async () => {
  for (const [status, message, pattern] of [
    [400, 'internal', /fields/], [403, 'internal', /permission/], [404, 'internal', /unavailable/],
    [409, 'Active manager limit exceeded', /capacity/], [409, 'Duplicate account', /matching/],
    [422, 'below_minimum', /minimum/], [422, 'above_maximum', /maximum/], [422, 'missing_policy', /policy/],
    [500, 'internal', /could not be confirmed/], [401, 'Unauthorized', /Unauthorized/],
  ]) {
    globalThis.fetch = async () => Response.json({ success: false, message }, { status })
    await assert.rejects(saveManager({ name: person.name, email: person.email }), err => err.status === status && pattern.test(err.message) && !err.message.includes('internal'))
    assert.equal(!!snapshot().session, status !== 401)
  }
})
