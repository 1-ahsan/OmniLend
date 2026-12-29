import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const apiRequest = mock.fn()
mock.module('../src/services/apiClient.js', { namedExports: { apiRequest } })
const { loadProfile, profileFields } = await import('../src/modules/auth/profile.js')
const tenantId = '00000000-0000-0000-0000-000000000001'
const user = { tenantId, email: 'owner@example.invalid', accountType: 'tenant_owner' }

test('minimal login exposes no internal ID or invented name', async () => {
  assert.deepEqual(await loadProfile(user), {
    email: user.email, designation: 'Tenant Owner', name: '', business: '', phone: '',
  })
  await loadProfile({ ...user, permissions: [] })
  assert.equal(apiRequest.mock.callCount(), 0)
})

test('session identity takes precedence and unrelated tenant data is ignored', () => {
  const data = profileFields({ ...user, name: 'Owner A', phone: '123' }, { id: 'other', businessName: 'Other' })
  assert.equal(data.name, 'Owner A')
  assert.equal(data.phone, '123')
  assert.equal(data.business, '')
})

test('authorized tenant lookup exposes only verified profile fields', async () => {
  const actor = { ...user, permissions: ['tenant:view'] }
  apiRequest.mock.mockImplementation(async path => {
    assert.equal(path, '/tenant/' + tenantId)
    return { id: tenantId, businessName: 'Shop', ownerName: 'Owner A', ownerPhone: '123', ownerCnic: 'private' }
  })
  assert.deepEqual(await loadProfile(actor), {
    name: 'Owner A', email: user.email, designation: 'Tenant Owner', business: 'Shop', phone: '123',
  })
  apiRequest.mock.mockImplementation(async () => ({ id: 'other' }))
  await assert.rejects(loadProfile(actor), /verify/)
})
