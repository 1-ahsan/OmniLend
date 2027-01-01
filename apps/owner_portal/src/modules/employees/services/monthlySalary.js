import { snapshot } from '../../auth/session.js'
import { canOpenDirectory } from '../../auth/ownerRoutes.js'
import { validId } from '../../branches/services/branchService.js'
import { apiRequest } from '../../../services/apiClient.js'

const sessions = new WeakMap()
const conflict = () => Object.assign(new Error('Refresh salary preview'), { status: 409 })
const invalid = () => new Error('The salary evidence could not be verified.')

export function canSettle(session) {
  return canOpenDirectory(session, '/compensation') && session.user.permissions.includes('salary-policy:manage')
}

function scope(employeeId, month, write) {
  const session = snapshot().session
  if (!canOpenDirectory(session, '/compensation') || (write && !canSettle(session))) {
    throw Object.assign(new Error('Salary access is restricted.'), { status: 403 })
  }
  if (!validId(employeeId) || typeof month !== 'string' || !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw Object.assign(new Error('Select an employee and enter a month as YYYY-MM.'), { status: 400 })
  }
  if (!sessions.has(session)) sessions.set(session, new Map())
  const states = sessions.get(session)
  const path = '/compensation/months/' + month + '/employees/' + employeeId.toLowerCase()
  if (!states.has(path)) states.set(path, {})
  return { path, session, state: states.get(path) }
}

function verify(data, employeeId, month) {
  if (!validId(data?.employee_id) || data.employee_id.toLowerCase() !== employeeId.toLowerCase() ||
      data.month !== month + '-01' || !validId(data.salary_history_id) || !Array.isArray(data.entries) ||
      !data.entries.every(validId)) throw invalid()
  for (const field of ['base_salary', 'opening_balance', 'net_bonus', 'bonus_paid', 'closing_balance', 'total_paid']) {
    const signed = ['opening_balance', 'net_bonus', 'closing_balance'].includes(field)
    const pattern = signed ? /^-?\d+(?:\.\d{1,2})?$/ : /^\d+(?:\.\d{1,2})?$/
    if (typeof data[field] !== 'string' || !pattern.test(data[field])) throw invalid()
  }
  return Object.freeze(data)
}

export async function previewSalary(employeeId, month, signal) {
  const { path, session, state } = scope(employeeId, month)
  if (state.pending || state.settled) throw conflict()
  const request = {}
  state.request = request
  state.preview = null
  const data = await apiRequest(path, { signal, cache: 'no-store' })
  if (signal?.aborted || session !== snapshot().session || state.request !== request) throw conflict()
  state.preview = verify(data, employeeId, month)
  return state.preview
}

export async function settleSalary(employeeId, month, preview) {
  const { path, session, state } = scope(employeeId, month, true)
  if (state.pending || state.settled || !preview || state.preview !== preview) throw conflict()
  state.pending = true
  // A preview can authorize one submission only, even when the server response is lost.
  state.preview = null
  try {
    const body = { expectedBase: preview.base_salary, expectedBonus: preview.bonus_paid }
    const receipt = await apiRequest(path + '/settle', { method: 'POST', body })
    if (session !== snapshot().session || !validId(receipt?.id) || receipt.tenant_id !== session.user.tenantId ||
        receipt.actor_id !== session.user.id || !Number.isFinite(Date.parse(receipt.paid_at)) ||
        receipt.base_salary !== body.expectedBase || receipt.bonus_paid !== body.expectedBonus) throw invalid()
    const result = verify(receipt, employeeId, month)
    state.settled = true
    return result
  } finally {
    state.pending = false
  }
}

export function salaryMessage(error) {
  if (error.status === 409) {
    if (error.reason === 'Month still open') return 'This month is still open. Choose a closed month.'
    if (error.reason === 'No salary history at month end') return 'No salary history was available at month end.'
    if (error.reason === 'Expected next unsettled month') {
      return 'This month may already be settled or out of sequence. Check the records and choose the next unsettled month.'
    }
    return 'The preview changed or this period is unavailable. Review the latest preview before continuing.'
  }
  if (error.status === 403) return 'You do not have access to this salary action.'
  if (error.status === 400) return 'Check the employee and month. Use YYYY-MM.'
  if (error.status === 404) return 'The selected salary record is unavailable.'
  return 'Salary data unavailable. Try loading it again.'
}
