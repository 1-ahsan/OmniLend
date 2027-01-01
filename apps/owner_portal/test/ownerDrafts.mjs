import { beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession, logout } = await import('../src/modules/auth/session.js')
const { canOpenDirectory } = await import('../src/modules/auth/ownerRoutes.js')
const { draftPage, draftDetails } = await import('../src/modules/finance/drafts.js')
const id = '00000000-0000-0000-0000-000000000001'
const branchId = '00000000-0000-0000-0000-000000000002'
const grants = ['sale_draft:view', 'person:view']
const actor = (permissions = grants) => ({ accessToken: 'fixture', expiresAt: Date.now() + 900000,
  user: { id: 'owner', tenantId: 'tenant', accountType: 'tenant_owner', permissions } })
const row = { id, branchId, version: 3, number: 'D-7', buyer: { kind: 'existing', phone: 'private' },
  guarantors: [{ kind: 'provisional', profile: { name: 'private' } }] }
const terms = { id, version: 3, mode: 'installment', months: 4, items: [{ sellingPrice: '100.00' }],
  quote: { sellingPrice: '100.00', minimumDownPayment: '10.00', downPayment: '20.00', balance: '80.00',
    installments: [{ fromMonth: 1, toMonth: 4, amount: '20.00' }] } }

let calls
function respond(detail = row, commercial = terms) {
  globalThis.fetch = async (url, options) => {
    const path = url.split('/api')[1]
    calls.push([options.method ?? 'GET', path])
    const data = path.includes('?') ? [detail] : path.endsWith('/commercial') ? commercial : detail
    return Response.json({ data })
  }
}
beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_URL = 'https://test.invalid/api'
  await saveSession(actor())
  calls = []
  respond()
})

test('navigation hides unsupported modules and protects draft detail separately', () => {
  const routes = readFileSync('app/_layout.jsx', 'utf8')
  const menu = readFileSync('src/config/modules.js', 'utf8')
  assert.ok(!menu.includes('Audit Logs'))
  assert.ok(menu.includes('/account-settings'))
  for (const route of ['/sale-drafts', '/sale-drafts/detail', '/account-settings']) {
    assert.ok(routes.includes("guard={canOpenDirectory(session, '" + route + "')}"))
    assert.equal(canOpenDirectory({ ...actor(), mustChangePassword: true }, route), false)
  }
  assert.equal(canOpenDirectory(actor([]), '/account-settings'), true)
  assert.equal(canOpenDirectory(actor(['sale_draft:view']), '/sale-drafts/detail'), false)
})

test('summary and masked detail allow only read requests and discard sensitive fields', async () => {
  const list = await draftPage({ page: 2 })
  const detail = await draftDetails({ id })
  assert.equal(list[0].buyer, undefined)
  assert.ok(!JSON.stringify([list, detail]).includes('private'))
  assert.match(detail.buyer, /Existing/)
  assert.match(detail.guarantors[0], /Provisional/)
  assert.equal(detail.terms.balance, '80.00')
  assert.equal(detail.terms.schedule[0].amount, '20.00')
  assert.deepEqual(calls, [['GET', '/sale-drafts?page=2&limit=20'],
    ['GET', '/sale-drafts/' + id], ['GET', '/sale-drafts/' + id + '/commercial']])
})

test('draft and person grants are both necessary for details, check before dispatch', async () => {
  for (const grants of [[], ['person:view'], ['sale_draft:view']]) {
    await saveSession(actor(grants))
    await assert.rejects(draftDetails({ id }), { status: 403 })
  }
  await saveSession(actor([]))
  await assert.rejects(draftPage({ page: 1 }), { status: 403 })
  assert.equal(calls.length, 0)
})

test('incomplete drafts stay available but mismatched identities, versions and tenant fail closed', async () => {
  respond({ ...row, buyer: null, guarantors: [] }, { id, version: 3, items: [], quote: null })
  const result = await draftDetails({ id })
  assert.equal(result.buyer, 'Not selected')
  assert.equal(result.terms.price, undefined)
  for (const patch of [{ id: branchId }, { version: 4 }, { tenantId: 'other' }, { buyer: { kind: 'unknown' } }]) {
    respond({ ...row, ...patch })
    await assert.rejects(draftDetails({ id }))
  }
})

test('late reads cannot publish after logout', async () => {
  const pending = Promise.withResolvers()
  globalThis.fetch = () => pending.promise
  const result = draftPage({ page: 1 })
  await logout()
  pending.resolve(Response.json({ data: [row] }))
  await assert.rejects(result, { status: 403 })
})
