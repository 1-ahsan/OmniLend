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
