import { apiRequest } from '../../../services/apiClient.js'
import { snapshot } from '../../auth/session.js'
import { validId } from '../../branches/services/branchService.js'
import { canOpenDirectory } from '../../auth/ownerRoutes.js'

export const salePolicies = {
  'commercial-pricing': {
    title: 'Commercial pricing',
    description: 'Cash and installment markup use purchase cost. The minimum down payment uses the total selling price.',
    fields: [
      ['minimumCashMarkupPercent', 'Minimum cash markup'],
      ['minimumInstallmentMarkupPercent', 'Minimum installment markup'],
      ['minimumDownPaymentPercent', 'Minimum down payment'],
    ],
  },
  'installment-duration': {
    title: 'Installment duration',
    description: 'One duration applies to all items in an installment sale.',
    fields: [['minimumMonths', 'Minimum months'], ['maximumMonths', 'Maximum months']],
  },
}

const invalid = () => new Error('Unexpected policy response. Refresh to check the current version.')
const denied = () => Object.assign(new Error('Policy access is unavailable.'), { status: 403 })
const conflict = () => Object.assign(new Error('The current policy has changed.'), { status: 409 })

export function canManageSalePolicy(session, resource) {
  return Object.hasOwn(salePolicies, resource) &&
    canOpenDirectory(session, '/organization-policies/' + resource) &&
    session.user.permissions.includes(resource + ':manage')
}

function authorize(resource, write = false) {
  const session = snapshot().session
  if (!Object.hasOwn(salePolicies, resource) || !canOpenDirectory(session, '/organization-policies/' + resource) ||
      (write && !canManageSalePolicy(session, resource))) throw denied()
  return session
}

export function policyPayload(resource, form) {
  if (!Object.hasOwn(salePolicies, resource)) throw denied()
  const body = {}
  for (const [key, label] of salePolicies[resource].fields) {
    const value = typeof form?.[key] === 'string' ? form[key].trim() : ''
    if (resource === 'commercial-pricing') {
      const maximum = key === 'minimumDownPaymentPercent' ? 100 : 1000
      const [whole, fraction = ''] = value.split('.')
      if (!/^\d+(?:\.\d{1,2})?$/.test(value) || Number(whole) > maximum ||
          (Number(whole) === maximum && /[1-9]/.test(fraction))) {
        throw new Error(label + ' must be between 0 and ' + maximum + ' with up to two decimal places.')
      }
      body[key] = value
    } else {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 2147483647) {
        throw new Error(label + ' must be a whole number from 1 through 2147483647.')
      }
      body[key] = Number(value)
    }
  }
  if (resource === 'installment-duration' && body.maximumMonths < body.minimumMonths) {
    throw new Error('Maximum months must be at least minimum months.')
  }
  return body
}

function checkPolicy(resource, policy, session, requireId = true) {
  if (!policy || (requireId && !validId(policy.id)) ||
      (policy.tenantId != null && policy.tenantId !== session.user.tenantId) ||
      (policy.tenant_id != null && policy.tenant_id !== session.user.tenantId)) throw invalid()
  const form = {}
  for (const [key] of salePolicies[resource].fields) {
    if (!['string', 'number'].includes(typeof policy[key])) throw invalid()
    form[key] = String(policy[key])
  }
  try {
    policyPayload(resource, form)
  } catch {
    throw invalid()
  }
  return { id: requireId ? policy.id : null, form,
    effectiveFrom: policy.effectiveFrom, effectiveTo: policy.effectiveTo }
}

const base = '/organization-policies/'

export async function effectiveSalePolicy(resource, signal) {
  const session = authorize(resource)
  const data = await apiRequest(base + resource + '/effective', { signal, cache: 'no-store' })
  if (session !== snapshot().session) throw denied()
  if (typeof data?.configured !== 'boolean' || (!data.configured && (data.source !== null || data.policy !== null)) ||
      (data.configured && data.source !== 'tenant')) throw invalid()
  const policy = !data.configured && data.policy === null ? null :
    checkPolicy(resource, data.policy, session, data.configured)
  return { configured: data.configured, source: typeof data.source === 'string' ? data.source : '', policy }
}

export async function salePolicyHistory(resource, signal, page = 1) {
  const session = authorize(resource)
  if (!Number.isSafeInteger(page) || page < 1) throw invalid()
  const data = await apiRequest(base + resource + '?page=' + page + '&limit=20', { signal, cache: 'no-store' })
  if (session !== snapshot().session) throw denied()
  const rows = data?.items
  if (data?.page !== page || data.limit !== 20 || !Array.isArray(rows) || rows.length > 20) throw invalid()
  const history = rows.map(row => checkPolicy(resource, row, session))
  if (new Set(history.map(row => row.id)).size !== history.length) throw invalid()
  return history
}

const pending = new WeakMap()

export async function publishSalePolicy(resource, currentId, form, signal) {
  const session = authorize(resource, true)
  if (currentId !== null && !validId(currentId)) throw invalid()
  const body = policyPayload(resource, form)
  const writes = pending.get(session) ?? new Set()
  if (writes.has(resource)) throw new Error('Publication already in progress.')
  writes.add(resource)
  pending.set(session, writes)
  try {
    const current = await effectiveSalePolicy(resource, signal)
    if (signal?.aborted || session !== snapshot().session) throw denied()
    if ((current.policy?.id ?? null) !== currentId) throw conflict()
    const path = base + resource + (currentId ? '/' + currentId : '')
    const saved = await apiRequest(path, { method: currentId ? 'PUT' : 'POST', body, signal })
    if (session !== snapshot().session) throw denied()
    return checkPolicy(resource, saved, session)
  } finally {
    writes.delete(resource)
  }
}
