import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')
const { salaryPayload } = await import('../src/modules/organizationPolicies/salaryPolicy.js')
const { createPolicy, creationError, effectivePolicy } = await import('../src/modules/organizationPolicies/services/salaryService.js')
const base = '/api/organization-policies/salary-policies'
const id = '00000000-0000-0000-0000-000000000001'
const designationId = id.replace(/1$/, '2')
const form = { scope: 'default', minSalary: '0', maxSalary: '9999999999.99', timing: 'now' }
const override = { ...form, scope: 'designation', designationId }
const dated = { ...override, timing: 'date', date: '2032-02-29', timezone: 'America/New_York' }
const system = { id: null, source: 'system', configured: false, min_salary: '0.00', max_salary: null }
const instant = '2032-02-29T05:00:00Z'
const stored = { id, designation_id: null, min_salary: '0.00', max_salary: form.maxSalary,
  effective_from: instant, effective_to: null, created_at: instant }
let item, policy, writes, reads, status
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession({ accessToken: 'owner', user: { accountType: 'tenant_owner', permissions: ['salary-policy:manage'] }, expiresAt: Date.now() + 60000 })
  item = { id: designationId, name: 'Manager', is_system: true, is_active: true, branch_id: null }
  policy = system
  writes = []
  reads = []
  status = 201
  globalThis.fetch = async (url, options) => {
    const { pathname, search } = new URL(url)
    assert.equal(options.headers.get('Authorization'), 'Bearer owner')
    const ok = data => Response.json({ success: true, data })
    if (options.method === 'POST') {
      assert.equal(pathname, base)
      const body = JSON.parse(options.body)
      writes.push(body)
      if (status !== 201) return Response.json({ message: 'Conflict' }, { status })
      const data = { ...stored, designation_id: body.designationId ?? null }
      policy = { ...data, configured: true, source: body.designationId ? 'designation' : 'tenant' }
      return Response.json({ success: true, data }, { status })
    }
    assert.equal(options.method ?? 'GET', 'GET')
    reads.push(pathname + search)
    if (pathname.endsWith('/designations/' + designationId)) return ok(item)
    if (pathname.endsWith('/attendance-policies/effective')) return ok({ policy: { timezone: dated.timezone } })
    assert.equal(pathname, base + '/effective')
    return ok({ policy, source: policy.source, configured: policy.configured, effectiveAt: instant })
  }
})

test('immediate default sends only bounds and is inherited after refresh', async () => {
  await createPolicy({ ...form, designationId, date: dated.date, tenantId: id, source: 'system' })
  assert.deepEqual(writes, [{ minSalary: '0', maxSalary: form.maxSalary }])
  assert.equal((await effectivePolicy(designationId)).label, 'Inherited tenant default')
  await assert.rejects(createPolicy(form), { status: 409 })
  assert.equal(writes.length, 1)
})

test('system override can replace inheritance but never overwrite its own version', async () => {
  await createPolicy(form)
  await createPolicy(override)
  assert.equal((await effectivePolicy(designationId)).source, 'designation')
  await assert.rejects(createPolicy(override), { status: 409 })
  assert.equal(writes.length, 2)
})

test('custom branch and tenant-wide scopes preserve calendar dates without conversion', async () => {
  for (const branch_id of [null, id]) {
    policy = system
    item = { ...item, is_system: false, branch_id }
    await createPolicy(dated)
    assert.equal(reads.at(-1), base + '/effective?designationId=' + designationId + '&at=' + dated.date)
    assert.deepEqual(writes.at(-1), { designationId, minSalary: '0', maxSalary: form.maxSalary, effectiveFrom: dated.date })
  }
})

test('inactive, invalid, inaccessible and changed timezone selections fail before POST', async () => {
  item.is_active = false
  await assert.rejects(createPolicy(override), /inactive/)
  item.is_active = true
  await assert.rejects(createPolicy({ ...dated, timezone: 'Asia/Karachi' }), /timezone/)
  await assert.rejects(createPolicy({ ...override, designationId: 'bad' }), /active/)
  item.id = id
  await assert.rejects(createPolicy(override))
  assert.equal(writes.length, 0)
})

test('both configured limits are mandatory, ordered and precise', () => {
  for (const field of ['minSalary', 'maxSalary']) {
    for (const value of [null, undefined, '', '-1', '1.234', '1e3', '10000000000']) {
      assert.throws(() => salaryPayload({ ...form, [field]: value }))
    }
  }
  assert.throws(() => salaryPayload({ ...form, minSalary: '1', maxSalary: '0.99' }))
  assert.equal(salaryPayload({ ...form, maxSalary: '0.00' }).maxSalary, '0.00')
  for (const date of ['2031-02-29', '2032-04-31', '2032-01-01Z', '']) assert.throws(() => salaryPayload({ ...dated, date }))
})

test('concurrent conflict, denied and failed writes never retry or PUT', async () => {
  for (status of [409, 403, 404, 500]) {
    await assert.rejects(createPolicy(form), error => error.status === status && creationError(error) !== 'Conflict')
  }
  assert.equal(writes.length, 4)
})
