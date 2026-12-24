import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { validateDesignationSelection } from '../../designations/designationEligibility.js'
import { getDesignation, getSalaryPolicy } from '../../designations/services/designationService.js'
import { validateSalary } from '../employeeFields.js'

function supported(person) {
  return validId(person.id) && ['operator', 'agent', 'other'].includes(person.role)
}

export function canSchedule(person) {
  return supported(person) && person.employment === 'active' && validId(person.branchId) &&
    validId(person.designationId) && Array.isArray(person.transfers) && !person.transfers.some(t => t.status === 'pending')
}

export function transferBody(person, { branchId, designationId, reason }) {
  if (!canSchedule(person)) throw new Error('Check employment, assignment and pending transfers.')
  if (!validId(branchId) || branchId === person.branchId) throw new Error('Select a different active branch.')
  if (!validId(designationId)) throw new Error('Select a verified destination designation.')
  if (!reason?.trim() || reason.length > 1000 || reason.includes('\0')) throw new Error('Enter a reason of 1 to 1,000 characters.')
  const body = { destinationBranchId: branchId, reason: reason.trim() }
  if (designationId !== person.designationId) {
    if (person.role === 'operator') throw new Error('Operators must retain DATA_OPERATOR.')
    body.destinationDesignationId = designationId
  }
  return body
}

async function write(path, method, body, signal) {
  try {
    return await apiRequest(path, { method, body, signal, cache: 'no-store' })
  } catch (error) {
    if (error.status === 401) throw error
    const messages = {
      400: 'Check the destination and transfer reason.',
      403: 'You do not have permission to manage this transfer.',
      404: 'The branch, designation or pending transfer is no longer available.',
      409: 'Check the assignment, linked account and pending transfers before retrying.',
      422: 'Salary must satisfy the destination policy.',
    }
    throw new Error(messages[error.status] || 'Transfer could not be confirmed. Refresh before retrying.')
  }
}

export async function scheduleTransfer(person, choice, signal) {
  const body = transferBody(person, choice)
  const { branchId, designationId } = choice
  const context = person.role === 'operator' ? 'operator' : 'employee'
  const path = '/employees/' + person.id
  const [current, policy, original] = await Promise.all([
    apiRequest(path, { signal, cache: 'no-store' }),
    getSalaryPolicy(designationId, signal),
    body.destinationDesignationId ? getDesignation(person.designationId, signal) : null,
    validateDesignationSelection({ branchId, context, selected: { id: designationId } }, signal),
  ]).catch(() => {
    throw new Error('Cannot verify destination branch, designation or salary policy. Refresh and try again.')
  })
  if (current.id !== person.id || current.role !== person.role || current.employment_status !== 'active' ||
      current.branch_id !== person.branchId || current.designation_id !== person.designationId ||
      (original && (!original.branch_id || original.branch_id === branchId))) {
    throw new Error('The assignment changed. Refresh employee details before scheduling.')
  }
  validateSalary(current.salary, policy)
  return write(path + '/transfers', 'POST', body, signal)
}

export function cancelTransfer(person, id, signal) {
  if (!supported(person) || !validId(id) || !person.transfers?.some(t => t.id === id && t.status === 'pending')) {
    throw new Error('Select a pending employee transfer.')
  }
  return write('/employees/' + person.id + '/transfers/' + id + '/cancel', 'PATCH', {}, signal)
}
