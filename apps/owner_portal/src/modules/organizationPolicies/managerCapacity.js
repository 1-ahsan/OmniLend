import { validId } from '../branches/services/branchService.js'

function timestamp(value) {
  return typeof value === 'string' && /T.*(Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))
}

export function capacityRecord(row, tenantId, history = false) {
  const max = row?.max_active_managers
  const cancelled = row?.cancelled_at != null
  if (!validId(row?.id) || !validId(row.tenant_id) || row.tenant_id !== tenantId ||
    (row.branch_id !== null && !validId(row.branch_id)) ||
    (row.reset_mode != null && (!history || cancelled || !['preserve', 'cancel'].includes(row.reset_mode) || !row.effective_to)) ||
    (row.original_effective_to != null && !timestamp(row.original_effective_to)) ||
    !Number.isInteger(max) || max < 1 || max > 2147483647 ||
    !timestamp(row.effective_from) || (cancelled
      ? !history || !timestamp(row.cancelled_at) || !timestamp(row.effective_to) ||
        Date.parse(row.effective_to) !== Date.parse(row.effective_from)
      : row.effective_to !== null &&
      (!timestamp(row.effective_to) || Date.parse(row.effective_to) <= Date.parse(row.effective_from))) ||
    (row.created_at != null && !timestamp(row.created_at)) ||
    (row.source !== undefined && row.source !== (row.branch_id ? 'branch' : 'tenant')) ||
    (row.configured !== undefined && row.configured !== true)) throw new Error('Unexpected manager capacity record.')
  return row
}

export function capacityStatus(row, effectiveAt) {
  if (row.cancelled_at) return 'Cancelled'
  if (!timestamp(effectiveAt)) return 'Status unavailable'
  const now = Date.parse(effectiveAt)
  if (now < Date.parse(row.effective_from)) return 'Scheduled'
  if (row.effective_to && now >= Date.parse(row.effective_to)) return 'Expired'
  return 'Current'
}

export function capacityResetPayload({ scheduled = 'preserve', reason = '' } = {}) {
  if (!['preserve', 'cancel'].includes(scheduled)) throw new Error('Choose how to handle scheduled versions.')
  if (typeof reason !== 'string' || (reason && !reason.trim()) || reason.length > 500 || reason.includes('\0')) {
    throw new Error('Leave the reason empty or enter up to 500 nonblank characters.')
  }
  return reason ? { scheduled, reason: reason.trim() } : { scheduled }
}

export function capacityResult(data, branchId, tenantId) {
  const { source, configured, effectiveAt, policy } = data ?? {}
  const invalid = () => new Error('Unexpected effective manager capacity.')
  if (!timestamp(effectiveAt) || !policy || policy.source !== source || policy.configured !== configured) throw invalid()
  if (source === 'system') {
    if (configured !== false || policy.id !== null || policy.max_active_managers !== null || policy.branch_id != null ||
        policy.tenant_id != null || policy.effective_from != null || policy.effective_to != null ||
        policy.cancelled_at != null || policy.reset_mode != null || policy.original_effective_to != null) throw invalid()
    return { ...data, label: 'System default' }
  }
  capacityRecord(policy, tenantId)
  const instant = Date.parse(effectiveAt)
  if (configured !== true || source !== (policy.branch_id ? 'branch' : 'tenant') ||
    (policy.branch_id && policy.branch_id !== branchId) || instant < Date.parse(policy.effective_from) ||
    (policy.effective_to && instant >= Date.parse(policy.effective_to))) throw invalid()
  return { ...data, label: policy.branch_id ? 'Branch override' : branchId ? 'Inherited organization default' : 'Organization default' }
}

export function activeAssignedCounts(rows, tenantId) {
  // GET /manager returns the complete tenant roster. Never count a page or a partial record.
  if (!Array.isArray(rows)) throw new Error('Manager roster unavailable.')
  const seen = new Set()
  const counts = new Map()
  for (const row of rows) {
    if (!validId(row?.id) || seen.has(row.id) || row.tenant_id !== tenantId || row.role !== 'manager' ||
      !['active', 'inactive', 'terminated'].includes(row.employment_status) ||
      (row.branch_id !== null && !validId(row.branch_id))) throw new Error('Unexpected manager roster.')
    seen.add(row.id)
    if (row.employment_status === 'active' && row.branch_id) {
      counts.set(row.branch_id, (counts.get(row.branch_id) ?? 0) + 1)
    }
  }
  return counts
}

export function canManageCapacity(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && validId(user.tenantId) && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) &&
      user.permissions.includes('manager-limit:view') && user.permissions.includes('manager-limit:manage')))
}

export function capacityValue(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return undefined
  const max = Number(value)
  return max >= 1 && max <= 2147483647 ? max : undefined
}

export function capacityPayload(scope, value, row) {
  const maxActiveManagers = capacityValue(value)
  if (!maxActiveManagers) throw new Error('Enter a whole number from 1 to 2147483647.')
  if (scope !== 'default' && !validId(scope)) throw new Error('Select an active branch.')
  if (row !== undefined) {
    if (!validId(row?.id) || row.effective_to !== null || row.cancelled_at || row.reset_mode ||
        (row.branch_id ?? 'default') !== scope) throw new Error('Choose a current open-ended policy in this scope.')
    return { maxActiveManagers }
  }
  return scope === 'default' ? { maxActiveManagers } : { maxActiveManagers, branchId: scope }
}

export function ownsCapacity(scope, result) {
  return result?.source === (scope === 'default' ? 'tenant' : 'branch')
}

export function remainingCapacity(max, active) {
  if (max === null) return 'Unlimited'
  return Number.isInteger(active) ? Math.max(0, max - active) : 'Unavailable'
}
