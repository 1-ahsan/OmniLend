import { apiRequest } from '../../../services/apiClient.js'

export async function tenantTimezone(_, signal) {
  const { policy: data } = await apiRequest('/organization-policies/attendance-policies/effective', { signal, cache: 'no-store' })
  if (typeof data?.timezone !== 'string' || !data.timezone) throw new Error('Tenant timezone unavailable.')
  new Intl.DateTimeFormat('en', { timeZone: data.timezone })
  return data.timezone
}
