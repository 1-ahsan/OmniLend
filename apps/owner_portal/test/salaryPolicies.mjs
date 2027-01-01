import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { listPolicies, getPolicy, policyDetails, directory, effectivePolicy, applicablePolicy } =
  await import('../src/modules/organizationPolicies/services/salaryService.js')
const { policyStatus, validateSalary, checkPolicy, salaryRange } = await import('../src/modules/organizationPolicies/salaryPolicy.js')
const id = '00000000-0000-0000-0000-000000000001'
const designation = { id: id.replace(/1$/, '2'), name: 'Clerk', branch_id: id.replace(/1$/, '3'), is_system: false }
const row = { id, designation_id: null, min_salary: '0.00', max_salary: '90000.00',
  effective_from: '2026-01-01T00:00:00+05:00', effective_to: null, created_at: '2025-12-20T00:00:00Z' }
const specific = { ...row, designation_id: designation.id, designation_branch: designation.branch_id }
const branch = { id: designation.branch_id, branch_name: 'First' }
const root = '/api/organization-policies/salary-policies'
let calls, reply
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000 })
  calls = []
  reply = () => row
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method ?? 'GET', 'GET')
    assert.equal(options.body, undefined)
    assert.equal(options.headers.get('Authorization'), 'Bearer test')
    const path = new URL(url).pathname + new URL(url).search
    calls.push(path)
    const data = reply(path)
    return typeof data === 'number' ? Response.json({}, { status: data }) : Response.json({ success: true, data })
  }
})

test('current pages send only supported scope filters and preserve empty pages', async () => {
  reply = () => ({ items: [row], page: 1, limit: 20 })
  assert.deepEqual((await listPolicies({ default: true, tenantId: id })).items, [row])
  reply = () => ({ items: [], page: 2, limit: 10 })
  assert.deepEqual((await listPolicies({ page: 2, limit: 10, designationId: designation.id })).items, [])
  assert.deepEqual(calls, [root + '?page=1&limit=20&default=true', root + '?page=2&limit=10&designationId=' + designation.id])
  for (const options of [{ page: 0 }, { limit: 101 }, { designationId: 'bad' }]) await assert.rejects(listPolicies(options))
  assert.equal(calls.length, 2)
})

test('default detail resolves the effective scope and effective intervals are half open', async () => {
  reply = path => path.endsWith('/effective') ? { source: 'tenant', configured: true, effectiveAt: row.created_at, policy: row } : row
  const result = await policyDetails(id)
  assert.deepEqual(result.row, row)
  assert.equal(result.applicable.source, 'tenant')
  assert.deepEqual(calls, [root + '/' + id, root + '/effective'])
  const start = Date.parse('2025-12-31T19:00:00Z')
  assert.equal(policyStatus(row, start - 1), 'Scheduled')
  assert.equal(policyStatus(row, start), 'Current')
  assert.equal(policyStatus({ ...row, effective_to: new Date(start + 1).toISOString() }, start + 1), 'Ended')
})

test('missing, inherited and system-specific policies remain distinct', async () => {
  const system = { ...designation, is_system: true, branch_id: null }
  assert.equal((await applicablePolicy(designation)).label, 'Inherited tenant default')
  assert.equal((await applicablePolicy(system)).label, 'Inherited tenant default')
  reply = () => null
  await assert.rejects(applicablePolicy(system))
  reply = () => systemPolicy
  assert.equal((await applicablePolicy(system)).label, 'System default')
  reply = () => specific
  assert.equal((await applicablePolicy(system)).label, 'Designation-specific')
  assert.ok(calls.every(path => path === root + '/applicable/' + designation.id))
})

test('branch policy details resolve designation, branch and current applicability', async () => {
  reply = path => path.includes('/designations/') ? designation : path.includes('/branch/') ? branch :
    path.includes('/effective?') ? { source: 'designation', configured: true, effectiveAt: row.created_at, policy: specific } : specific
  const result = await policyDetails(id)
  assert.equal(result.designation.name, 'Clerk')
  assert.equal(result.branchName, 'First')
  assert.equal(result.applicable.label, 'Designation-specific')
  assert.equal(calls.length, 4)
})

test('directory batches designations and branches without requesting managers', async () => {
  reply = path => path === '/api/branch' ? [branch] : { items: [designation, { ...designation, id }] }
  const result = await directory(null, new AbortController().signal)
  assert.equal(result.names.size, 2)
  assert.equal(result.branches.get(branch.id), 'First')
  assert.equal(calls.length, 2)
})

test('denied, inaccessible and malformed results fail closed and retry succeeds', async () => {
  for (const status of [403, 404, 500]) {
    reply = () => status
    await assert.rejects(getPolicy(id), { status })
  }
  reply = () => ({ ...row, id: designation.id })
  await assert.rejects(getPolicy(id))
  reply = () => row
  assert.deepEqual(await getPolicy(id), row)
})

test('policy routes belong to signed-in stack and password change blocks reads', async () => {
  const layout = readFileSync('app/_layout.jsx', 'utf8')
  const protectedRoutes = layout.split('<Stack.Protected guard={signedIn}>')[1].split('        </Stack.Protected>\n      </Stack>')[0]
  for (const route of ['index', 'salary/index', 'salary/create', 'salary/[id]']) {
    assert.ok(protectedRoutes.includes('name="organization-policies/' + route + '"'))
  }
  await saveSession({ accessToken: 'test', expiresAt: Date.now() + 60000, mustChangePassword: true })
  await assert.rejects(listPolicies())
  assert.equal(calls.length, 0)
})

const systemPolicy = { id: null, source: 'system', configured: false, min_salary: '0.00', max_salary: null }

test('effective scopes, inherited and overridden ranges, and invalid responses', async () => {
  const wrap = policy => ({ policy, source: policy.source, configured: policy.configured, effectiveAt: row.created_at })
  reply = () => wrap(systemPolicy)
  assert.equal((await effectivePolicy('all')).row.id, null)
  assert.equal(calls[0], root + '/effective')
  assert.match(salaryRange(systemPolicy), /Unlimited/)
  reply = () => wrap({ ...row, configured: true, source: 'tenant' })
  assert.equal((await effectivePolicy('default')).label, 'Tenant default')
  assert.equal((await effectivePolicy(designation.id)).label, 'Inherited tenant default')
  assert.equal(calls.at(-1), root + '/effective?designationId=' + designation.id)
  reply = () => wrap({ ...specific, configured: true, source: 'designation' })
  assert.equal((await effectivePolicy(designation.id)).label, 'Designation-specific')
  await assert.rejects(effectivePolicy('default'))
  for (const bad of [null, 403, 500, {}, { ...wrap(systemPolicy), configured: true },
    wrap({ ...systemPolicy, min_salary: '1' }), wrap({ ...systemPolicy, id })]) {
    reply = () => bad
    await assert.rejects(effectivePolicy('all'))
  }
  reply = () => ({ items: [systemPolicy], page: 1, limit: 20 })
  await assert.rejects(listPolicies())
  await assert.rejects(getPolicy(null))
})

test('salary limits remain in effect with an unlimited maximum', () => {
  for (const value of ['0', '0.00', '9999999999.99']) validateSalary(value, systemPolicy)
  for (const value of ['-1', '0.001', '10000000000', '', null, '1e2']) assert.throws(() => validateSalary(value, systemPolicy))
  assert.throws(() => validateSalary('1', { ...row, min_salary: '2', max_salary: null }), /at least/)
  assert.throws(() => validateSalary('90000.01', row), /between/)
  assert.throws(() => validateSalary('1', { ...row, max_salary: undefined }))
})

test('empty intervals require cancellation metadata', () => {
  const empty = { ...row, effective_to: row.effective_from }
  assert.throws(() => checkPolicy(empty))
  assert.equal(policyStatus(checkPolicy({ ...empty, cancelled_at: row.created_at })), 'Cancelled')
})
