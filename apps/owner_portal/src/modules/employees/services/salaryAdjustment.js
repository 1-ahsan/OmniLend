import { apiRequest } from '../../../services/apiClient.js'
import { snapshot } from '../../auth/session.js'
import { validId } from '../../branches/services/branchService.js'
import { getSalaryPolicy } from '../../designations/services/designationService.js'
import { isMoney, validateSalary } from '../../organizationPolicies/salaryPolicy.js'

export function canAdjust(session, person) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('employee:salary'))) &&
    validId(person?.id) && validId(person.designationId) && isMoney(person.salary) &&
    ['active', 'inactive'].includes(person.employment) &&
    (person.role === 'manager' || (['agent', 'other', 'operator'].includes(person.role) && validId(person.branchId)))
}

// The largest supported amount is under 10^12 cents, within exact integer range.
function cents(value) {
  if (!isMoney(value)) throw new Error('Salary unavailable.')
  const [whole, part = ''] = String(value).split('.')
  return Number(whole + part.padEnd(2, '0'))
}

export function salaryDifference(previous, salary) {
  const delta = cents(salary) - cents(previous)
  if (!delta) return null
  const magnitude = Math.abs(delta)
  const difference = Math.floor(magnitude / 100) + '.' + String(magnitude % 100).padStart(2, '0')
  return (delta > 0 ? 'Increase' : 'Decrease') + ' · ' + difference
}

export function salaryChange(person, policy, salary, reason) {
  validateSalary(salary, policy)
  const change = salaryDifference(person.salary, salary)
  if (!change) throw new Error('Enter a salary different from the current salary.')
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 1000 || reason.includes('\0')) {
    throw new Error('Enter a nonblank adjustment reason of up to 1,000 characters.')
  }
  return { body: { salary, reason: reason.trim() }, change }
}

export async function adjustSalary(person, policy, salary, reason) {
  const session = snapshot().session
  if (!canAdjust(session, person)) throw Object.assign(new Error('Salary adjustment unavailable.'), { status: 403 })
  const { body } = salaryChange(person, policy, salary, reason)
  const path = '/employees/' + person.id
  const [current, fresh] = await Promise.all([
    apiRequest(path, { cache: 'no-store' }), getSalaryPolicy(person.designationId),
  ])
  if (snapshot().session !== session || current?.id !== person.id || current.role !== person.role ||
    current.employment_status !== person.employment || current.designation_id !== person.designationId ||
    (current.branch_id ?? null) !== (person.branchId ?? null) || cents(current.salary) !== cents(person.salary) ||
    fresh.id !== policy.id || fresh.min_salary !== policy.min_salary || fresh.max_salary !== policy.max_salary) {
    throw Object.assign(new Error('Employee or policy changed.'), { status: 409 })
  }
  validateSalary(salary, fresh)
  const saved = await apiRequest(path + '/salary', { method: 'PATCH', body })
  if (saved?.id !== person.id || cents(saved.salary) !== cents(salary)) throw new Error('Unexpected salary response.')
  return saved
}

export function adjustmentError(error) {
  if (error.status === 400) return 'Check the salary, reason and branch assignment.'
  if (error.status === 403) return 'You do not have permission to complete this adjustment.'
  if (error.status === 404) return 'The employee, designation or branch is unavailable.'
  if (error.status === 409) return 'Employee details, eligibility or salary policy changed. Review the refreshed information before confirming again.'
  if (error.status === 422) return 'The proposed salary violates the applicable policy. Review the refreshed limits.'
  return 'Could not confirm the adjustment. Check the refreshed salary before retrying.'
}
