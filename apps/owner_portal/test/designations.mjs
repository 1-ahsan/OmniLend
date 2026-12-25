import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, snapshot } = await import('../src/modules/auth/session.js')
const { changeDesignationStatus, listDesignations, getDesignation, getSalaryPolicy, designationNames, saveDesignation } =
  await import('../src/modules/designations/services/designationService.js')
const base = 'https://test.invalid/api'
process.env.EXPO_PUBLIC_API_URL = base
const id = '00000000-0000-0000-0000-000000000001'
const branchId = id.replace(/1$/, '2')
const row = { id, name: 'Clerk', is_system: false, is_active: false, is_login_eligible: false, branch_id: branchId }
const calls = []
let data, status
beforeEach(async () => {
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  calls.length = 0
  status = 200
  data = row
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    assert.equal(options.body, undefined)
    calls.push(url.slice(base.length))
    return Response.json({ success: status === 200, data, message: 'internal' }, { status })
  }
})

test('server filters preserve inactive, encoded search and page without tenant or actor fields', async () => {
  data = { items: [row], limit: 10, page: 2 }
  const result = await listDesignations({ scope: 'branch', branchId, search: '  R&D + QA ', active: false, page: 2, limit: 10 })
  assert.deepEqual(result, data)
  const url = new URL(base + calls[0])
  assert.equal(url.pathname, '/api/organization-policies/designations')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    scope: 'branch', limit: '10', page: '2', branchId, active: 'false', search: 'R&D + QA',
  })
  await listDesignations({ scope: 'tenant', active: true })
  assert.match(calls[1], /scope=tenant.*active=true/)
})

test('system name lookup batches repeated IDs and skips unresolved managers', async () => {
  data = { items: [{ id, name: 'Branch Manager' }] }
  const names = await designationNames([{ designation_id: id }, { designation_id: id }, { designation_id: null }], {})
  assert.equal(names.get(id), 'Branch Manager')
  assert.deepEqual(calls, ['/organization-policies/designations?scope=system&limit=100&page=1'])
  await designationNames([], {})
  assert.equal(calls.length, 1)
})

test('details validate IDs and reject mismatched responses', async () => {
  for (const load of [getDesignation, getSalaryPolicy]) await assert.rejects(load('invalid'), { status: 400 })
  await assert.rejects(listDesignations({ branchId: 'invalid' }), { status: 400 })
  assert.equal(calls.length, 0)
  assert.deepEqual(await getDesignation(id), row)
  assert.equal(calls[0], '/organization-policies/designations/' + id)
  await assert.rejects(getDesignation(branchId))
  await assert.rejects(listDesignations({}))
})

test('salary policy distinguishes explicit null, inherited default, direct amounts and invalid responses', async () => {
  data = null
  await assert.rejects(getSalaryPolicy(id))
  assert.equal(calls[0], '/organization-policies/salary-policies/applicable/' + id)
  for (const designation_id of [null, id]) {
    data = { designation_id, id: id, created_at: '2025-01-01', effective_from: '2025-01-01', effective_to: null,
     min_salary: '0.00', max_salary: '9999999999.99' }
    assert.deepEqual(await getSalaryPolicy(id), { ...data, configured: true, source: designation_id ? 'designation' : 'tenant' })
  }
  data = { ...data, designation_id: branchId }
  await assert.rejects(getSalaryPolicy(id))
  data = undefined
  await assert.rejects(getSalaryPolicy(id))
})

test('policy failures are independent and only a 401 expires the session', async () => {
  for (status of [403, 404, 500]) {
    await assert.rejects(getSalaryPolicy(id), { status })
    assert.ok(snapshot().session)
  }
  status = 200
  assert.deepEqual(await getDesignation(id), row)
  status = 401
  await assert.rejects(listDesignations({}), { status })
  assert.equal(snapshot().session, null)
})

test('normalized creation omits tenant-wide branch IDs and includes only the selected branch for branch scope', async () => {
  const writes = []
  globalThis.fetch = async (url, options) => {
    assert.equal(url, base + '/organization-policies/designations')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    const body = JSON.parse(options.body)
    writes.push(body)
    return Response.json({ success: true, data: { ...row, name: body.name, branch_id: body.branchId ?? null } }, { status: 201 })
  }
  const name = '  Ｃafe\u0301\t  人  '
  for (const branchSpecific of [false, true]) {
    await saveDesignation({ name, branchSpecific, branchId, is_system: true, tenantId: id })
  }
  assert.deepEqual(writes, [{ name: 'Café 人' }, { name: 'Café 人', branchId }])
  await saveDesignation({ name: '  ' + 'a'.repeat(100) + '   ' })
  assert.equal(writes[2].name.length, 100)
})

test('invalid, unchanged and protected names and missing branches never reach the API', async () => {
  for (const name of ['  ', '?!', 'x\u200By', 'x\u0000y', 'a'.repeat(101), 'ﬃ'.repeat(34),
    'ＭＡＮＡＧＥＲ', 'Operator', 'Branch_Manager', 'DATA OPERATOR', 'sales-agent', 'Recovery Agent',
    'Security Guard', 'Sweeper']) {
    await assert.rejects(saveDesignation({ name }))
  }
  await assert.rejects(saveDesignation({ name: '  Ｃlerk   ' }, row), /Change/)
  await assert.rejects(saveDesignation({ name: 'New' }, { ...row, is_system: true }), /protected/)
  await assert.rejects(saveDesignation({ name: 'New', branchSpecific: true }), /active branch/)
  await assert.rejects(saveDesignation({ name: 'New' }, { ...row, id: 'wrong' }), { status: 400 })
  assert.equal(calls.length, 0)
})

test('both active and inactive custom designations can be renamed with a name-only payload', async () => {
  for (const is_active of [true, false]) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, base + '/organization-policies/designations/' + id)
      assert.equal(options.method, 'PUT')
      assert.deepEqual(JSON.parse(options.body), { name: 'New Clerk' })
      return Response.json({ success: true, data: { ...row, is_active, name: 'New Clerk' } })
    }
    const saved = await saveDesignation({ name: 'New  Clerk', branchId: id, branchSpecific: true, is_login_eligible: true }, { ...row, is_active })
    assert.equal(saved.branch_id, branchId)
    assert.equal(saved.is_active, is_active)
    assert.equal(saved.is_login_eligible, false)
  }
})

test('designation write errors use safe feedback and centralized session expiry', async () => {
  for (const [code, reason, pattern] of [
    [400, 'Reserved designation', /reserved/], [403, 'private', /permission/],
    [404, 'Branch unavailable', /branch/], [409, 'Designation name already exists in this scope', /Inactive/],
    [500, 'private', /confirm/], [401, 'Unauthorized', /Unauthorized/],
  ]) {
    globalThis.fetch = async () => Response.json({ message: reason }, { status: code })
    await assert.rejects(saveDesignation({ name: 'Clerk', branchSpecific: true, branchId }),
      err => err.status === code && pattern.test(err.message) && !err.message.includes('private'))
    assert.equal(!!snapshot().session, code !== 401)
  }
})

test('explicit lifecycle targets send only PATCH with an empty body and validate the returned state', async () => {
  for (const active of [true, false]) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, base + '/organization-policies/designations/' + id + (active ? '/reactivate' : '/deactivate'))
      assert.equal(options.method, 'PATCH')
      assert.equal(options.headers.get('Authorization'), 'Bearer test')
      assert.deepEqual(JSON.parse(options.body), {})
      return Response.json({ success: true, data: { ...row, is_active: active } })
    }
    const result = await changeDesignationStatus({ ...row, is_active: !active }, active)
    assert.equal(result.is_active, active)
  }
  globalThis.fetch = async () => Response.json({ success: true, data: row })
  await assert.rejects(changeDesignationStatus(row, true), /confirm/)
})

test('invalid targets and system designations never reach transport', async () => {
  await assert.rejects(changeDesignationStatus({ ...row, id: 'bad' }, true), { status: 400 })
  await assert.rejects(changeDesignationStatus({ ...row, is_system: true }, false), /protected/)
  await assert.rejects(changeDesignationStatus(row, 'delete'), /protected/)
  assert.deepEqual(calls, [])
})

test('active assignment conflict is actionable and only 401 expires the session', async () => {
  for (const [code, pattern] of [[400, /Invalid/], [403, /permission/], [404, /inaccessible/],
    [409, /Active employees still use this branch or designation/], [500, /confirm/], [401, /Unauthorized/]]) {
    const message = code === 409 ? 'Active employees still use this branch or designation.' : code === 401 ? 'Unauthorized' : 'internal'
    globalThis.fetch = async () => Response.json({ message }, { status: code })
    await assert.rejects(changeDesignationStatus({ ...row, is_active: true }, false), error =>
      error.status === code && pattern.test(error.message) && !error.message.includes('internal'))
    assert.equal(!!snapshot().session, code !== 401)
  }
})

const { eligibleDesignation, validateDesignationSelection } = await import('../src/modules/designations/designationEligibility.js')
const branch = { id: branchId, branch_name: 'North', status: 'active' }
const custom = { ...row, is_active: true }
const operator = { ...custom, branch_id: null, is_system: true, system_code: 'DATA_OPERATOR', is_login_eligible: true }

test('eligibility distinguishes scope, availability, employee type and login classification', () => {
  for (const target of [null, undefined, { ...branch, status: 'inactive' }, { ...branch, deleted_at: '2026-01-01' }]) {
    assert.equal(eligibleDesignation(custom, target, 'employee'), false)
  }
  assert.ok(eligibleDesignation(custom, branch, 'employee'))
  assert.ok(eligibleDesignation({ ...custom, branch_id: null }, branch, 'employee'))
  assert.ok(eligibleDesignation({ ...operator, is_login_eligible: false, system_code: 'SALES_AGENT' }, branch, 'employee'))
  assert.ok(eligibleDesignation(operator, branch, 'operator'))
  assert.equal(eligibleDesignation(custom, branch, 'operator'), false)
  assert.equal(eligibleDesignation({ ...operator, system_code: 'BRANCH_MANAGER' }, branch, 'operator'), false)
  for (const blocked of [operator, row, { ...custom, branch_id: id }, { ...operator, system_code: 'BRANCH_MANAGER' }]) {
    assert.equal(eligibleDesignation(blocked, branch, 'employee'), false)
  }
})

test('submission guard rechecks both records instead of trusting a stale selection', async () => {
  const selection = { branchId, selected: custom, context: 'employee' }
  let current = custom
  let currentBranch = branch
  globalThis.fetch = async url => Response.json({ success: true, data: url.endsWith('/branch/' + branchId) ? currentBranch : current })
  assert.equal(await validateDesignationSelection(selection), id)
  current = row
  await assert.rejects(validateDesignationSelection(selection), /unavailable/)
  current = custom
  currentBranch = { ...branch, status: 'inactive' }
  await assert.rejects(validateDesignationSelection(selection), /unavailable/)
  await assert.rejects(validateDesignationSelection({ ...selection, branchId: null }), /Select/)
  globalThis.fetch = async () => Response.json({ message: 'Unavailable' }, { status: 404 })
  await assert.rejects(validateDesignationSelection(selection), { status: 404 })
})
