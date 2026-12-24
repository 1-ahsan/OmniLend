import { validId } from '../branches/services/branchService.js'

export function isMoney(value) {
  return ['string', 'number'].includes(typeof value) && /^\d{1,10}(\.\d{1,2})?$/.test(String(value))
}

function validRange(row) {
  return isMoney(row?.min_salary) && (row.max_salary === null ||
    (isMoney(row.max_salary) && Number(row.min_salary) <= Number(row.max_salary)))
}

export function outsideRange(value, row) {
  return Number(value) < Number(row.min_salary) ||
    (row.max_salary !== null && Number(value) > Number(row.max_salary))
}

export function validateSalary(value, row) {
  if (!isMoney(value)) throw new Error('Enter a valid nonnegative salary with up to two decimal places.')
  if (!validRange(row)) throw new Error('Unable to verify the salary policy range. Refresh and try again.')
  if (outsideRange(value, row)) throw new Error(row.max_salary === null
    ? 'Salary must be at least ' + row.min_salary + '.'
    : 'Salary must be between ' + row.min_salary + ' and ' + row.max_salary + '.')
}

export function salaryRange(row) {
  return row.min_salary + ' – ' + (row.max_salary ?? 'Unlimited (amounts up to 9999999999.99)')
}

export function salaryPayload({ scope, designationId, minSalary, maxSalary, timing, date }) {
  if (!['default', 'designation'].includes(scope)) throw new Error('Choose a policy scope.')
  const body = {}
  if (scope === 'designation') {
    if (!validId(designationId)) throw new Error('Choose an active designation.')
    body.designationId = designationId
  }
  for (const [field, value] of Object.entries({ minSalary, maxSalary })) {
    if (typeof value !== 'string' || !isMoney(value.trim())) {
      throw Object.assign(new Error('Enter both amounts from 0 to 9999999999.99 with up to two decimal places.'), { field })
    }
    body[field] = value.trim()
  }
  if (Number(body.minSalary) > Number(body.maxSalary)) throw Object.assign(new Error('Minimum salary cannot exceed maximum salary.'), { field: 'maxSalary' })
  if (timing === 'date') {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
      throw Object.assign(new Error('Enter a valid calendar date in YYYY-MM-DD format.'), { field: 'date' })
    }
    body.effectiveFrom = date
  } else if (timing !== 'now') throw new Error('Choose when this policy takes effect.')
  return body
}

export function checkPolicy(row) {
  const start = Date.parse(row?.effective_from)
  const end = Date.parse(row?.effective_to)
  if (!validId(row?.id) || (row.designation_id !== null && !validId(row.designation_id)) ||
    !validRange(row) || (row.configured !== undefined && row.configured !== true) ||
    (row.source !== undefined && row.source !== (row.designation_id ? 'designation' : 'tenant')) ||
    !Number.isFinite(Date.parse(row.created_at)) || !Number.isFinite(Date.parse(row.effective_from)) ||
    (row.cancelled_at != null ? !Number.isFinite(Date.parse(row.cancelled_at)) || end !== start
      : row.effective_to !== null && !(end > start))) {
    throw new Error('Unexpected salary policy.')
  }
  return row
}

export function policyStatus(row, now = Date.now()) {
  if (row.cancelled_at) return 'Cancelled'
  if (now < Date.parse(row.effective_from)) return 'Scheduled'
  if (row.effective_to && now >= Date.parse(row.effective_to)) return 'Ended'
  return 'Current'
}

export function canManageSalary(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('salary-policy:manage')))
}

export function versionActions(row, effective) {
  const now = Date.parse(effective?.effectiveAt)
  if (!validId(row?.id) || !Number.isFinite(now) || row.cancelled_at || row.reset_mode) return {}
  const status = policyStatus(row, now)
  const current = status === 'Current' && effective.row?.id === row.id
  const scheduled = status === 'Scheduled'
  return { reset: current, publish: (current || scheduled) && row.effective_to === null, scheduled }
}

export function successorPayload(form) {
  return salaryPayload({ ...form, scope: 'default' })
}

export function resetPayload({ scheduled = 'preserve', reason = '' }) {
  if (!['preserve', 'cancel'].includes(scheduled)) throw new Error('Choose how to handle scheduled policies.')
  if (typeof reason !== 'string' || (reason && !reason.trim()) || reason.length > 500) {
    throw Object.assign(new Error('Leave the reason empty or enter up to 500 nonblank characters.'), { field: 'reason' })
  }
  return reason ? { scheduled, reason: reason.trim() } : { scheduled }
}

export function resolvedPolicy(row, designationId) {
  if (row?.source === 'system' && row.configured === false && row.id === null &&
    row.designation_id == null && row.min_salary === '0.00' && row.max_salary === null) return row
  checkPolicy(row)
  if (row.cancelled_at || (row.designation_id && row.designation_id.toLowerCase() !== designationId?.toLowerCase())) {
    throw new Error('Unexpected salary policy scope.')
  }
  return { ...row, source: row.designation_id ? 'designation' : 'tenant', configured: true }
}

export function applicability(designation, policy) {
  if (policy.source === 'system') return 'System default'
  if (policy.source === 'designation') return 'Designation-specific'
  return designation ? 'Inherited tenant default' : 'Tenant default'
}
