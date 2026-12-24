import { outsideRange } from '../../organizationPolicies/salaryPolicy.js'
import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { validateDesignationSelection } from '../../designations/designationEligibility.js'
import { getSalaryPolicy } from '../../designations/services/designationService.js'
import { fields, profilePayload } from '../../profileFields.js'
import { validateSalary } from '../employeeFields.js'
import { operatorCredentials } from './employeeService.js'

export function canChangeDesignation(person) {
  return validId(person.id) && validId(person.branchId) && ['other', 'agent', 'operator'].includes(person.role) &&
    (person.designationId === null ? ['active', 'inactive', 'terminated'].includes(person.employment) :
      validId(person.designationId) && person.employment === 'active')
}

export function needsAdjustment(person, policy) {
  return !!person.designationId && !!policy && outsideRange(person.salary, policy)
}

export function designationRequest(person, choice, policy) {
  const { context, selected, verifiedId, reason, email, salary } = choice
  if (!canChangeDesignation(person) || !['employee', 'operator'].includes(context) ||
      !validId(verifiedId) || selected?.id !== verifiedId || verifiedId === person.designationId) {
    throw new Error('Choose a different eligible designation.')
  }
  const operator = context === 'operator'
  const changingLogin = operator !== (person.role === 'operator')
  const adjustment = needsAdjustment(person, policy)
  const definitions = fields.filter(field => (field.key === 'email' && changingLogin && operator) ||
    (field.key === 'salary' && adjustment)).map(field => ({ ...field, required: true }))
  const body = { designationId: verifiedId, ...profilePayload(definitions, { email, salary }) }
  if (reason?.trim()) {
    if (reason.trim().length > 1000 || reason.includes('\0')) throw new Error('Enter a valid reason of up to 1,000 characters.')
    body.reason = reason.trim()
  }
  if (adjustment && !body.reason) throw new Error('Explain the required salary adjustment.')
  if (person.designationId) {
    validateSalary(body.salary ?? person.salary, policy)
  }
  return { body, changingLogin, provision: changingLogin && operator && person.employment === 'active' }
}

export async function changeEmployeeDesignation(person, choice, policy, confirmed, signal) {
  if (confirmed !== true) throw new Error('Confirm the designation change first.')
  const { body, changingLogin, provision } = designationRequest(person, choice, policy)
  const path = '/employees/' + person.id
  const legacy = person.designationId === null
  if (changingLogin) body.confirmAccountChange = true
  const [current, fresh] = await Promise.all([
    apiRequest(path, { signal, cache: 'no-store' }),
    legacy ? null : getSalaryPolicy(body.designationId, signal),
    validateDesignationSelection({ ...choice, branchId: person.branchId }, signal),
  ]).catch(() => {
    throw new Error('Could not verify the employee, branch or designation. Refresh and try again.')
  })
  if (current.id !== person.id || current.branch_id !== person.branchId || current.designation_id !== person.designationId ||
      current.role !== person.role || current.employment_status !== person.employment || current.email !== person.email ||
      String(current.salary) !== String(person.salary)) throw new Error('Employee information changed. Refresh before continuing.')
  if (!legacy && (!fresh || fresh.min_salary !== policy.min_salary || fresh.max_salary !== policy.max_salary)) {
    throw new Error('The salary policy changed. Review the new range and confirm again.')
  }
  let result
  try {
    result = await apiRequest(path + (legacy ? '/resolve-designation' : '/designation'), { method: 'PATCH', body, signal })
  } catch (error) {
    const messages = {
      400: 'Check the destination, login email and reason.',
      403: 'You do not have permission to change this designation.',
      404: 'Employee, branch or designation no longer available.',
      409: 'The employee or designation may have changed. Check for a duplicate email or unavailable account.',
      422: 'Salary does not meet the destination policy. Review the permitted range.',
    }
    throw new Error(messages[error.status] || 'Change could not be confirmed. Refresh the employee before retrying.')
  }
  return { credentials: provision ? operatorCredentials(result) : null, provision }
}
