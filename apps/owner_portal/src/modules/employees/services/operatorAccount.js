import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { validateDesignationSelection } from '../../designations/designationEligibility.js'
import { employeeDetails, operatorCredentials } from './employeeService.js'

export function canResetOperator(person) {
  return person.role === 'operator' && person.employment === 'active' && person.accountStatus === 'active' &&
    typeof person.mustChangePassword === 'boolean' && validId(person.id) && validId(person.branchId) && validId(person.designationId)
}

export async function resetOperatorPassword(person, signal) {
  if (!canResetOperator(person)) throw new Error('This operator is not eligible for password reset.')
  let result
  try {
    const current = await employeeDetails(person.id, signal, true)
    if (!canResetOperator(current) || current.branchId !== person.branchId || current.designationId !== person.designationId ||
        current.email !== person.email || current.name !== person.name || current.mustChangePassword !== person.mustChangePassword) {
      throw Object.assign(new Error(), { status: 409 })
    }
    await validateDesignationSelection({
      branchId: current.branchId, context: 'operator', selected: { id: current.designationId },
    }, signal)
    result = await apiRequest('/employees/' + current.id + '/reset-password', {
      method: 'PATCH', body: {}, cache: 'no-store', signal,
    })
  } catch (error) {
    if (error.status === 401) throw error
    const messages = {
      400: 'Invalid password reset request. Refresh employee details.',
      403: 'You do not have permission to reset this operator’s password.',
      404: 'The employee, branch or designation is no longer available.',
      409: 'Operator details or account eligibility changed. Review the refreshed employee details.',
    }
    throw new Error(messages[error.status] || 'Reset could not be confirmed. Check the employee and account before trying again.')
  }
  const credentials = operatorCredentials(result)
  if (credentials?.mustChangePassword !== true || typeof credentials.temporaryPassword !== 'string') {
    throw new Error('The reset returned no usable temporary password. Check the account before trying again.')
  }
  return credentials
}
