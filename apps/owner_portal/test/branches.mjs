import { test, mock, beforeEach } from 'node:test'
import { dateOnly, localDate } from '../src/components/dateOnly.js'
import assert from 'node:assert/strict'
import { branchChanges, branchPayload, branchValues } from '../src/modules/branches/branchFields.js'
import { filterBranches } from '../src/modules/branches/filterBranches.js'

mock.module('expo-secure-store', { namedExports: { deleteItemAsync: async () => {}, setItemAsync: async () => {} } })
const { loadBranches, saveBranch, changeBranchLifecycle } = await import('../src/modules/branches/services/branchService.js')
const { saveSession, snapshot, logout } = await import('../src/modules/auth/session.js')
process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
const id = '00000000-0000-0000-0000-000000000001'
const branch = { id, branch_name: 'North', code: 'B01', status: 'active', region: 'East',
  branch_phone: '+92 300-1234567', branch_address: '12 Main Road' }
const other = { ...branch, id: id.slice(0, -1) + '2', branch_name: 'South', code: 'B02', status: 'inactive' }
const manager = { branch_id: id, name: 'Example', employment_status: 'active' }
const signal = new AbortController().signal
let calls

function responses(...values) {
  globalThis.fetch = async (url, options) => {
    calls.push([url, options.headers.get('Authorization')])
    const value = values.shift()
    const status = typeof value === 'number' ? value : 200
    return Response.json({ success: status === 200, data: value }, { status })
  }
}

beforeEach(async () => {
  calls = []
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
})

test('list uses one signed collection lookup per resource and only active managers', async () => {
  responses([branch, other], [manager, { ...manager, branch_id: other.id, employment_status: 'inactive' }])
  const { rows } = await loadBranches(undefined, signal)
  assert.deepEqual(calls, ['branch', 'manager'].map(path => ['https://test.invalid/api/' + path, 'Bearer test']))
  assert.deepEqual(rows.map(row => row.manager), ['Example', 'Unassigned'])
  assert.deepEqual(filterBranches(rows, ' EXAM ', 'active'), [rows[0]])
  assert.deepEqual(filterBranches(rows, 'b02', 'active'), [])
  assert.deepEqual(filterBranches(rows, 'east', 'inactive'), [rows[1]])
})

test('details use UUID and a restricted manager lookup never implies unassigned', async () => {
  responses(branch, 403)
  const result = await loadBranches(id, signal)
  assert.equal(calls[0][0], 'https://test.invalid/api/branch/' + id)
  assert.equal(result.rows[0].manager, 'Unavailable')
  assert.match(result.warning, /restricted/)
  assert.ok(snapshot().session)
})

test('bad IDs and signed-out requests never reach fetch', async () => {
  responses()
  await assert.rejects(loadBranches('bad', signal), { status: 400 })
  await logout()
  await assert.rejects(loadBranches(id, signal), /Sign in/)
  assert.equal(calls.length, 0)
})

test('missing, forbidden and expired responses preserve central handling', async () => {
  responses(404, 403, 401)
  for (const status of [404, 403, 401]) {
    await assert.rejects(loadBranches(id, signal), { status })
    assert.equal(!!snapshot().session, status !== 401)
  }
})

test('retry and refresh fetch fresh rows and skip managers for empty lists', async () => {
  responses(500, [], [branch], [manager])
  await assert.rejects(loadBranches(undefined, signal), { status: 500 })
  assert.deepEqual((await loadBranches(undefined, signal)).rows, [])
  assert.equal(calls.length, 2)
  assert.equal((await loadBranches(undefined, signal)).rows[0].manager, manager.name)
})

test('opening dates preserve local calendar days and can be cleared', () => {
  for (const day of ['2024-02-29', '2025-03-09', '2025-11-02']) {
    const values = branchValues({ ...branch, opening_date: day + 'T00:00:00Z' })
    const selected = localDate(values.openingDate)
    assert.equal(selected.getHours(), 12)
    values.openingDate = dateOnly(selected)
    assert.equal(branchPayload(values, true).openingDate, day)
    assert.equal(branchPayload({ ...values, openingDate: '' }, true).openingDate, null)
  }
  assert.equal(dateOnly(new Date(2025, 0, 1, 0, 15)), '2025-01-01')
  assert.equal(dateOnly(new Date(2025, 0, 1, 23, 45)), '2025-01-01')
})

test('create and update send only supported fields with bearer authorization', async () => {
  const values = { ...branchValues(branch), region: ' East ', tenantId: 'ignored', status: 'inactive', openingDate: '2024-02-29' }
  const requests = []
  globalThis.fetch = async (url, { method, headers, body }) => {
    requests.push([url, method, headers.get('Authorization'), JSON.parse(body)])
    return Response.json({ success: true, data: branch }, { status: method === 'POST' ? 201 : 200 })
  }
  const fields = { branchName: 'North', region: 'East', openingDate: '2024-02-29',
    branchPhone: '+92 300-1234567', branchAddress: '12 Main Road' }
  assert.equal((await saveBranch(values)).id, id)
  const changes = branchChanges(values, branchValues(branch))
  assert.equal((await saveBranch({ ...changes, code: 'ignored' }, id)).id, id)
  assert.deepEqual(requests, [
    ['https://test.invalid/api/branch', 'POST', 'Bearer test', { ...fields, code: 'B01' }],
    ['https://test.invalid/api/branch/' + id, 'PUT', 'Bearer test', { openingDate: '2024-02-29' }],
  ])
})

test('form checks required fields, database lengths, calendar dates and UUIDs before transport', async () => {
  responses()
  const values = branchValues(branch)
  for (const [key, value] of Object.entries({ branchName: ' ', code: '', branchPhone: 'x'.repeat(31),
    region: 'x'.repeat(101), openingDate: '2025-02-29' })) {
    await assert.rejects(saveBranch({ ...values, [key]: value }))
  }
  assert.throws(() => branchPayload({ ...values, branchName: 'a'.repeat(151) }), /150/)
  assert.throws(() => branchPayload({ ...values, code: 'b'.repeat(31) }), /30/)
  await assert.rejects(saveBranch(values, 'bad'), /Invalid branch ID/)
  assert.equal(calls.length, 0)
})

test('create collects every field error and validates partial edits without transport', async () => {
  responses()
  await assert.rejects(saveBranch({ openingDate: '2026-04-31' }), error => {
    assert.deepEqual(Object.keys(error.fieldErrors).sort(), Object.keys(branchValues()).sort())
    return true
  })
  for (const [key, invalid] of Object.entries({
    branchName: ['1234', '!!!', 42, 'A'.repeat(151)],
    branchPhone: ['123456789', '1234567890123456', '+ 1234567890', '123--4567890', '1234567890-', '123456789a'],
    region: [' ', '123', null, 'A'.repeat(101)],
    branchAddress: ['123 / 2', 'A'.repeat(501), ''],
    openingDate: ['0000-01-01', '2023-02-29', '2026-1-01', '2025-12-01T00:00:00Z'],
  })) {
    for (const value of invalid) {
      await assert.rejects(saveBranch({ [key]: value }, id), error => !!error.fieldErrors[key])
    }
  }
  for (const code of ['.A', 'A-', 'A..1', 'A-_B', 'A 2', '_', 123]) {
    await assert.rejects(saveBranch({ ...branchValues(branch), code }), error => !!error.fieldErrors.code)
  }
  assert.equal(calls.length, 0)
})

test('trimmed Unicode text, numeric codes and international phone formats are accepted', () => {
  const valid = { branchName: 'ش'.repeat(150), region: '東'.repeat(100), branchAddress: 'A'.repeat(500),
    code: '012345', branchPhone: '+' + Array(15).fill('1').join('-'), openingDate: null }
  const spaced = Object.fromEntries(Object.entries(valid).map(([key, value]) => [key, ' ' + (value ?? '') + ' ']))
  assert.deepEqual(branchPayload(spaced), valid)
  assert.equal(branchPayload({ ...valid, code: '01-A_b.3', branchPhone: '0123456789' }).code, '01-A_b.3')
})

test('legacy edits skip unchanged invalid values, reject empty PUTs and clear dates explicitly', async () => {
  const initial = branchValues({ ...branch, branch_name: '123', branch_address: null,
    branch_phone: '12', opening_date: '2025-03-01' })
  responses()
  const unchanged = branchChanges({ ...initial, code: 'changed', region: ' East ' }, initial)
  assert.deepEqual(unchanged, {})
  await assert.rejects(saveBranch(unchanged, id), /No changes/)
  await assert.rejects(saveBranch({ code: 'ignored' }, id), /No changes/)
  assert.equal(calls.length, 0)
  const bodies = []
  globalThis.fetch = async (_, options) => {
    bodies.push(JSON.parse(options.body))
    return Response.json({ success: true, data: branch })
  }
  await saveBranch(branchChanges({ ...initial, branchName: ' West ' }, initial), id)
  await saveBranch(branchChanges({ ...initial, openingDate: '' }, initial), id)
  assert.deepEqual(bodies, [{ branchName: 'West' }, { openingDate: null }])
})

test('server validation keeps the actual message and maps only unambiguous submitted fields', async () => {
  for (const [message, key] of [
    ['branchPhone is invalid', 'branchPhone'], ['Branch name is required', 'branchName'],
    ['Invalid opening date', 'openingDate'], ['Branch address exceeds the limit', 'branchAddress'],
    ['Region is invalid', 'region'], ['code must be unique', 'code'],
    ['Region and address do not match', null], ['Invalid tenant package', null],
  ]) {
    globalThis.fetch = async () => Response.json({ message }, { status: 400 })
    await assert.rejects(saveBranch(branchValues(branch)), error => {
      assert.equal(error.message, message)
      assert.deepEqual(error.fieldErrors, key ? { [key]: message } : undefined)
      return true
    })
  }
})

test('edit prefill skips manager lookup and maps legacy fields', async () => {
  responses({ ...branch, branch_phone: '123', branch_address: 'Address', opening_date: '2025-01-02' })
  const { rows } = await loadBranches(id, signal, false)
  assert.deepEqual(branchValues(rows[0]), { branchName: 'North', code: 'B01', branchPhone: '123',
    region: 'East', branchAddress: 'Address', openingDate: '2025-01-02' })
  assert.equal(calls.length, 1)
})

test('duplicate code uses the server conflict without fetching a list, even for deleted codes', async () => {
  const values = branchValues(branch)
  globalThis.fetch = async (url, options) => {
    calls.push(options.method)
    return Response.json({ message: 'Branch code already exists' }, { status: 409 })
  }
  await assert.rejects(saveBranch(values), error => /already in use/.test(error.fieldErrors.code))
  assert.deepEqual(calls, ['POST'])
  responses(409, 500)
  await assert.rejects(saveBranch(values), /conflict/)
  await assert.rejects(saveBranch(values), /Could not confirm/)
  assert.equal(calls.length, 3)
})

test('tenant unavailability blocks writes without ending the session', async () => {
  globalThis.fetch = async () => Response.json({ message: 'Tenant unavailable' }, { status: 403 })
  await assert.rejects(saveBranch(branchValues(branch)), /tenant is unavailable/)
  await assert.rejects(changeBranchLifecycle(branch, 'delete'), /tenant is unavailable/)
  assert.ok(snapshot().session)
})

test('branch limit, invalid packages, server errors and unauthorized writes', async () => {
  const values = branchValues(branch)
  for (const [status, message, match] of [
    [403, 'Your subscription package has reached its branch limit', /branch limit/],
    [400, 'Invalid or unsupported tenant package', /unsupported tenant package/],
    [400, 'Invalid opening date', /Invalid opening date/],
    [422, 'Private stack trace', /Check the branch fields/],
    [403, 'Private stack trace', /permission/],
    [500, 'Private stack trace', /Could not confirm/],
  ]) {
    globalThis.fetch = async () => Response.json({ message }, { status })
    await assert.rejects(saveBranch(values), match)
    assert.ok(snapshot().session)
  }
  responses(401)
  await assert.rejects(saveBranch(values, id), { status: 401 })
  assert.equal(snapshot().session, null)
})

test('status transitions and soft deletion send only the authenticated path and method', async () => {
  for (const [status, target] of [['active', 'inactive'], ['inactive', 'active'], ['active', 'delete'], ['inactive', 'delete']]) {
    const initial = { ...branch, status }
    const deleting = target === 'delete'
    const saved = deleting ? { ...initial, deleted_at: '2026-01-01' } : { ...initial, status: target }
    let request
    globalThis.fetch = async (url, options) => {
      request = [url, options.method, options.headers.get('Authorization'), options.body]
      return Response.json({ success: true, data: saved })
    }
    const result = await changeBranchLifecycle(initial, target)
    assert.deepEqual(result, saved)
    assert.deepEqual(request, ['https://test.invalid/api/branch/' + id + (deleting ? '' : '/' + target),
      deleting ? 'DELETE' : 'PATCH', 'Bearer test', undefined])
    assert.equal(filterBranches([result], 'north', deleting ? '' : target).length, deleting ? 0 : 1)
    assert.equal(filterBranches([result], 'north', status).length, 0)
  }
})

test('invalid and redundant lifecycle actions are rejected before transport', async () => {
  responses()
  for (const target of ['active', 'archive', 'restore', 'invalid']) {
    await assert.rejects(changeBranchLifecycle(branch, target), /unavailable/)
  }
  await assert.rejects(changeBranchLifecycle({ ...branch, deleted_at: '2026-01-01' }, 'delete'), /unavailable/)
  await assert.rejects(changeBranchLifecycle({ ...branch, id: 'bad' }, 'inactive'), /Invalid branch ID/)
  assert.equal(calls.length, 0)
})

test('dependency, subscription, concurrency and authorization errors are safe', async () => {
  for (const [status, message, expected] of [
    [409, 'Resolve outstanding branch obligations before deletion', /Settle outstanding/],
    [409, 'Active employees still use this branch or designation.', /Reassign active employees/],
    [409, 'private database error', /linked records/],
    [412, 'conflict', /changed/],
    [403, 'Your subscription package has reached its branch limit', /branch limit/],
    [403, 'denied', /permission/],
    [404, 'missing', /not found/],
    [400, 'invalid', /not allowed/],
    [500, 'private database error', /Could not confirm/],
  ]) {
    globalThis.fetch = async () => Response.json({ message }, { status })
    await assert.rejects(changeBranchLifecycle(branch, 'delete'), expected)
    assert.ok(snapshot().session)
  }
  responses(401)
  await assert.rejects(changeBranchLifecycle(branch, 'inactive'), { status: 401 })
  assert.equal(snapshot().session, null)
})

test('deletion preserves dependency reasons and suggests deactivation only for active branches', async () => {
  const message = 'Branch has linked invoices.'
  for (const status of [200, 400, 409, 422]) {
    globalThis.fetch = async () => Response.json({ success: false, message }, { status })
    const current = Object.freeze({ ...branch })
    await assert.rejects(changeBranchLifecycle(current, 'delete'), error =>
      error.message.startsWith(message) && error.message.includes('deactivating'))
    assert.deepEqual(current, branch)
    await assert.rejects(changeBranchLifecycle({ ...branch, status: 'inactive' }, 'delete'), { message })
  }
})

test('deletion handles lost connections, missing reasons and invalid deletion markers', async () => {
  globalThis.fetch = async () => { throw new TypeError('Network request failed') }
  await assert.rejects(changeBranchLifecycle(branch, 'delete'), /connection/)
  for (const message of ['   ', null, { detail: 'internal' }]) {
    globalThis.fetch = async () => Response.json({ message }, { status: 409 })
    await assert.rejects(changeBranchLifecycle(branch, 'delete'), /linked records/)
  }
  responses({ ...branch, deleted_at: 'false' }, { ...other, deleted_at: '2026-01-01' })
  for (let i = 0; i < 2; i++) {
    await assert.rejects(changeBranchLifecycle(branch, 'delete'), /may have changed/)
  }
})

test('unexpected lifecycle results never report success', async () => {
  responses(branch, other, branch, null)
  for (const action of ['inactive', 'inactive', 'delete', 'delete']) {
    await assert.rejects(changeBranchLifecycle(branch, action), /may have changed/)
  }
})

test('soft deletion removes the row and subsequent reads and writes report missing branches', async () => {
  const deleted = { ...branch, deleted_at: '2026-01-01' }
  responses(deleted, [], 404, 404, 404)
  await changeBranchLifecycle(branch, 'delete')
  assert.deepEqual((await loadBranches(undefined, signal)).rows, [])
  await assert.rejects(loadBranches(id, signal), { status: 404 })
  await assert.rejects(saveBranch(branchValues(branch), id), /not found/)
  await assert.rejects(changeBranchLifecycle(branch, 'inactive'), /not found/)
})
