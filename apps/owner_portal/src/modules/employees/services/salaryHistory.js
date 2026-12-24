import { apiRequest } from '../../../services/apiClient.js'
import { snapshot } from '../../auth/session.js'
import { loadBranches, validId } from '../../branches/services/branchService.js'
import { getDesignation } from '../../designations/services/designationService.js'
import { isMoney } from '../../organizationPolicies/salaryPolicy.js'
import { salaryDifference } from './salaryAdjustment.js'

const sources = { system: 'System default', tenant: 'Organization default', designation: 'Designation-specific' }

export function canViewSalaryHistory(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('employee:history')))
}

export function historyRows(rows, id, tenant) {
  if (!validId(id) || !Array.isArray(rows)) throw new Error('Invalid salary history.')
  const seen = new Set()
  return rows.map(row => {
    if (!validId(row?.id) || seen.has(row.id) || row.employee_id !== id.toLowerCase() ||
      !validId(row.tenant_id) || (tenant && row.tenant_id !== tenant) || !isMoney(row.new_salary) ||
      (row.previous_salary !== null && !isMoney(row.previous_salary)) ||
      (row.reason != null && typeof row.reason !== 'string') ||
      [row.changed_by, row.branch_id, row.salary_policy_id].some(value => value != null && !validId(value)) ||
      (row.policy_source != null && !Object.hasOwn(sources, row.policy_source)) ||
      (row.policy_source === 'system' && row.salary_policy_id) ||
      (row.effective_at != null && (typeof row.effective_at !== 'string' ||
        !/T.*(Z|[+-]\d\d:\d\d)$/.test(row.effective_at) || !Number.isFinite(Date.parse(row.effective_at))))) {
      throw new Error('Unexpected salary history record.')
    }
    seen.add(row.id)
    const initial = row.previous_salary === null
    return {
      ...row, initial, baseline: initial && !row.changed_by && row.reason === 'migration_baseline',
      source: sources[row.policy_source] ?? 'Unavailable',
      change: initial ? null : salaryDifference(row.previous_salary, row.new_salary),
    }
  })
}

export async function salaryHistory(id, signal) {
  const session = snapshot().session
  if (!canViewSalaryHistory(session)) throw Object.assign(new Error('History access denied.'), { status: 403 })
  if (!validId(id)) throw new Error('Invalid employee ID.')
  const rows = await apiRequest('/employees/' + id + '/salary-history', { signal, cache: 'no-store' })
  if (session !== snapshot().session) throw new Error('Session changed.')
  return historyRows(rows, id, session.user.tenantId)
}

export async function salaryContext(id, signal) {
  if (!validId(id)) throw new Error('Invalid employee ID.')
  const row = await apiRequest('/employees/' + id, { signal, cache: 'no-store' })
  if (row?.id !== id.toLowerCase() || typeof row.name !== 'string' || !isMoney(row.salary)) throw new Error('Invalid employee.')
  const [designation, branch] = await Promise.allSettled([
    row.designation_id ? getDesignation(row.designation_id, signal) : null,
    row.branch_id ? loadBranches(row.branch_id, signal, false) : null,
  ])
  return {
    name: row.name, salary: row.salary,
    designation: row.designation_id ? designation.value?.name ?? 'Unavailable' : 'Unresolved',
    branch: row.branch_id ? branch.value?.rows[0]?.branch_name ?? 'Unavailable' : 'Unassigned',
  }
}
