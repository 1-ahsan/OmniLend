import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { validateDesignationSelection } from '../../designations/designationEligibility.js'
import { getSalaryPolicy } from '../../designations/services/designationService.js'
import { fields, profilePayload } from '../../profileFields.js'
import { validateSalary } from '../employeeFields.js'
import { operatorCredentials } from './employeeService.js'

const transitions = {
  active: ['deactivate', 'terminate'],
  inactive: ['reactivate', 'terminate'],
  terminated: ['rehire'],
}

export function employmentRequest(person, action, input = {}) {
  if (!validId(person.id) || !['other', 'agent', 'operator'].includes(person.role) ||
      !transitions[person.employment]?.includes(action)) throw new Error('This employment action is unavailable.')
  const reason = input.reason?.trim()
  if (reason && (reason.length > 1000 || reason.includes('\0'))) throw new Error('Enter a reason of up to 1,000 characters.')
  if (action === 'terminate' && !reason) throw new Error('Enter a termination reason.')
  const body = reason ? { reason } : {}
  if (action === 'reactivate' && (!validId(person.branchId) || !validId(person.designationId))) {
    throw new Error('Reactivation requires a branch and a resolved designation.')
  }
  if (action !== 'rehire') return body
  const { context, branchId, selected, verifiedId, salary, email } = input
  if (!['operator', 'employee'].includes(context) || !validId(branchId) || !validId(verifiedId) || selected?.id !== verifiedId) {
    throw new Error('Choose an active branch and verified designation.')
  }
  const operator = context === 'operator'
  const needsEmail = operator && (person.role !== 'operator' || !person.email)
  const definitions = fields.filter(field => field.key === 'salary' || (needsEmail && field.key === 'email'))
    .map(field => ({ ...field, required: true }))
  const values = profilePayload(definitions, { salary, email })
  if (Number(values.salary) !== Number(person.salary) && !reason) throw new Error('Explain the change in salary for this rehire.')
  if (values.email === person.email) delete values.email
  return { ...body, ...values, branchId, designationId: verifiedId }
}

async function verifyAssignment(person, action, input, body, signal) {
  const rehire = action === 'rehire'
  const branchId = rehire ? body.branchId : person.branchId
  const selected = rehire ? input.selected : { id: person.designationId }
  const context = rehire ? input.context : person.role === 'operator' ? 'operator' : 'employee'
  const [policy] = await Promise.all([
    getSalaryPolicy(selected.id, signal),
    validateDesignationSelection({ branchId, selected, context }, signal),
  ]).catch(() => {
    throw new Error('Verify the branch is active and the designation and salary policy are available.')
  })
  validateSalary(rehire ? body.salary : person.salary, policy)
}

export async function changeEmployment(person, action, input, confirmed, signal) {
  if (confirmed !== true) throw new Error('Confirm the employment action first.')
  const body = employmentRequest(person, action, input)
  const rehire = action === 'rehire'
  const operator = rehire ? input.context === 'operator' : person.role === 'operator'
  if (rehire && operator !== (person.role === 'operator')) body.confirmAccountChange = true
  const path = '/employees/' + person.id
  let result
  try {
    const current = await apiRequest(path, { signal, cache: 'no-store' })
    if (current?.id !== person.id || current.role !== person.role || current.employment_status !== person.employment ||
        current.branch_id !== person.branchId || current.designation_id !== person.designationId ||
        current.email !== person.email || String(current.salary) !== String(person.salary)) {
      throw Object.assign(new Error(), { status: 409 })
    }
    if (rehire || action === 'reactivate') await verifyAssignment(person, action, input, body, signal)
    result = await apiRequest(path + '/' + action, { method: 'PATCH', body, signal, cache: 'no-store' })
  } catch (error) {
    if (error.status === 401) throw error
    const messages = {
      400: 'Check the reason, assignment and login email.',
      403: 'You do not have permission to change this employment.',
      404: 'Employee, branch or designation is no longer available.',
      409: 'Check for changed employment, an unavailable account or a duplicate email. Refresh before retrying.',
      422: 'Salary does not satisfy the applicable policy.',
    }
    if (error.reason === 'Account unavailable') throw new Error('The linked account is unavailable or locked. This action cannot unlock it.')
    if (!error.status && error.message) throw error
    throw new Error(messages[error.status] || 'Could not confirm the change. Refresh employee details before retrying.')
  }
  const credentials = operator && (rehire || action === 'reactivate') ? operatorCredentials(result) : null
  return { credentials, missingPassword: operator && !credentials && (rehire || !!result?.temporaryPassword) }
}
