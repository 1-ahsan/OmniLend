import { apiRequest } from '../../services/apiClient.js'
import { validId } from '../branches/services/branchService.js'

const text = value => typeof value === 'string' ? value.trim() : ''

export function profileFields(user, tenant) {
  const own = tenant?.id && tenant.id === user?.tenantId ? tenant : null
  return {
    name: text(user?.name) || text(user?.ownerName) || text(own?.ownerName),
    business: text(user?.businessName) || text(own?.businessName),
    email: text(user?.email),
    phone: text(user?.phone) || text(user?.ownerPhone) || text(own?.ownerPhone),
    designation: user?.accountType === 'tenant_owner' ? 'Tenant Owner' : '',
  }
}

export async function loadProfile(user, signal) {
  const profile = profileFields(user)
  if (user?.accountType !== 'tenant_owner' || !validId(user.tenantId) ||
      !Array.isArray(user.permissions) || !user.permissions.includes('tenant:view') ||
      (profile.name && profile.phone && profile.business)) return profile
  const tenant = await apiRequest('/tenant/' + user.tenantId, { signal, cache: 'no-store' })
  if (tenant?.id !== user.tenantId) throw new Error('Could not verify business details.')
  return profileFields(user, tenant)
}
