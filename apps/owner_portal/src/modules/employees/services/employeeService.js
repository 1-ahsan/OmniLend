import { employeePayload, validateSalary } from '../employeeFields.js'
import { validateDesignationSelection } from '../../designations/designationEligibility.js'
import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { getSalaryPolicy, listDesignations } from '../../designations/services/designationService.js'
import { loadTransfers } from '../../managers/services/managerService.js'

export const categories = { manager: 'Manager', operator: 'Data operator', agent: 'Ordinary employee', other: 'Ordinary employee' }

function summary(row) {
  if (!validId(row?.id) || !row.name || !Object.hasOwn(categories, row.role)) throw new Error('Unexpected employee.')
  return {
    id: row.id, name: row.name, role: row.role, phone: row.phone, email: row.email,
    branchId: row.branch_id, designationId: row.designation_id, designation: row.designation_name,
    employment: row.employment_status,
  }
}

export async function employeePage(filters, page, signal) {
  const unique = new Map()
  const limit = 20
  const { category, search, employmentStatus, branchId, designationId } = filters
  const params = new URLSearchParams({ limit: String(limit) })
  if (search?.trim()) params.set('search', search.trim())
  if (employmentStatus) params.set('employmentStatus', employmentStatus)
  if (branchId) params.set('branchId', branchId)
  if (designationId) params.set('designationId', designationId)
  if (category === 'unresolved') params.set('unresolved', 'true')
  let more
  do {
    params.set('page', String(page++))
    const { items } = await apiRequest('/employees?' + params, { signal, cache: 'no-store' })
    for (const item of items) {
      const row = summary(item)
      const type = ['agent', 'other'].includes(row.role) ? 'ordinary' : row.role
      if (!category || category === type || (category === 'unresolved' && !row.designationId)) unique.set(row.id, row)
    }
    more = items.length === limit
  } while (!signal.aborted && more && !unique.size)
  return { rows: [...unique.values()], next: more ? page : null }
}

export async function employeeDesignations(signal) {
  const names = new Map()
  for (let page = 1; !signal.aborted; page++) {
    const { items } = await listDesignations({ page, limit: 100 }, signal)
    for (const item of items) names.set(item.id, item)
    if (items.length < 100) break
  }
  return names
}

export async function employeeDetails(id, signal, profileOnly = false) {
  if (!validId(id)) throw Object.assign(new Error('Invalid employee ID.'), { status: 400 })
  const path = '/employees/' + id
  const options = { signal, cache: 'no-store' }
  const row = await apiRequest(path, options)
  const employee = summary(row)
  if (employee.id.toLowerCase() !== id.toLowerCase()) throw new Error('Unexpected employee.')
  if (employee.role === 'manager') return employee
  const profile = { ...employee, cnic: row.cnic, joined: row.joining_date?.slice(0, 10) }
  if (employee.role === 'operator') {
    profile.accountStatus = row.account_status
    profile.loginEligible = row.login_eligible
    profile.mustChangePassword = row.must_change_password
  }
  if (profileOnly) return profile
  const warnings = []
  async function history(label, request) {
    try {
      const events = await request
      if (!Array.isArray(events)) throw new Error()
      return events
    } catch (error) {
      if (signal.aborted || error.status === 401) throw error
      warnings.push(label + (error.status === 403 ? ' restricted.' : ' unavailable.'))
      return null
    }
  }
  const [employmentHistory, designationHistory, branchHistory, transfers] = await Promise.all([
    history('Employment history', apiRequest(path + '/history', options)),
    history('Designation history', apiRequest(path + '/designation-history', options)),
    history('Branch history', apiRequest(path + '/branch-history', options)),
    history('Transfers', loadTransfers(id, options)),
  ])
  return {
    ...profile, salary: row.salary,
    bonus: row.bonus, violation: row.salary_violation, employmentHistory, designationHistory,
    branchHistory, transfers, warning: warnings.join(' '),
  }
}

export async function saveEmployee(values, person, selection, signal) {
  const body = employeePayload(values, person, selection?.context)
  if (!person) {
    if (!selection.verifiedId || selection.verifiedId !== selection.selected?.id) {
      throw new Error('Select a verified branch and eligible designation.')
    }
    body.branchId = selection.branchId
    try {
      body.designationId = await validateDesignationSelection(selection, signal)
    } catch {
      throw new Error('Branch or designation could not be verified. Check your selection and try again.')
    }
    const policy = await getSalaryPolicy(body.designationId, signal).catch(() => {
      throw new Error('Unable to verify the salary policy. Retry before saving.')
    })
    validateSalary(body.salary, policy)
  }
  const path = person ? '/employees/' + person.id : '/employees'
  let result
  try {
    result = await apiRequest(path, { method: person ? 'PUT' : 'POST', body, signal })
  } catch (error) {
    const messages = {
      400: 'Check the profile fields. Login email cannot be changed here.',
      403: 'You do not have permission to save this employee.',
      404: 'Employee, branch or designation unavailable.',
      409: 'Check for an existing CNIC or email and confirm the branch and designation are still available.',
      422: 'Check the applicable salary policy and permitted salary range.',
    }
    throw new Error(messages[error.status] || 'Save could not be confirmed. Check the employee list before retrying.')
  }
  return { id: person?.id ?? result?.id, credentials: !person && selection.context === 'operator' ? operatorCredentials(result) : null }
}

export function operatorCredentials(result) {
  const { temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword } = result ?? {}
  return temporaryPassword &&
    Date.parse(temporaryPasswordExpiresAt) > Date.now()
    ? { temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword } : null
}
