import { managerPayload } from '../managerFields.js'
import { apiRequest } from '../../../services/apiClient.js'
import { loadBranches, validId } from '../../branches/services/branchService.js'
import { designationNames } from '../../designations/services/designationService.js'

function readError(status, detail) {
  if (status === 400) return 'Invalid manager request.'
  if (status === 403) return 'You do not have permission to view managers.'
  if (status === 404) return 'Manager not found.'
  if (status === 409) return 'Manager information changed. Refresh and try again.'
  return detail ? 'Unable to load manager details. Try again.' : 'Unable to load managers. Try again.'
}

export async function loadManagers(id, signal, editing = false) {
  const detail = id !== undefined
  if (detail && !validId(id)) throw Object.assign(new Error('Invalid manager ID.'), { status: 400 })
  const options = { signal, cache: 'no-store' }
  const warnings = []
  async function optional(label, request) {
    try {
      return await request
    } catch (error) {
      if (error.status === 401 || signal?.aborted) throw error
      warnings.push(label + (error.status === 403 ? ' restricted.' : ' unavailable.'))
      return null
    }
  }

  const transfers = detail && !editing && await optional('Transfers', loadTransfers(id, options))
  let rows
  try {
    const data = await apiRequest(detail ? '/manager/' + id : '/manager', options)
    rows = detail ? [data] : data
    if (!Array.isArray(rows) || rows.some(row => !validId(row?.id) || row.role !== 'manager' ||
      !row.name || (detail && row.id.toLowerCase() !== id.toLowerCase()))) throw new Error()
  } catch (error) {
    if (error.status === 401 || signal?.aborted) throw error
    throw Object.assign(new Error(readError(error.status, detail)), { status: error.status })
  }
  if (editing && detail) {
    const row = rows[0]
    return { rows: [{ id: row.id, name: row.name, email: row.email, phone: row.phone,
      cnic: row.cnic, joined: row.joining_date?.slice(0, 10) }] }
  }
  if (!rows.length) return { rows: [], branches: [] }

  const [branchData, names, employment, assignments] = await Promise.all([
    optional('Branch information', loadBranches(undefined, signal, false)),
    optional('Designation information', designationNames(rows, options)),
    detail && optional('Employment history', apiRequest('/employees/' + id + '/history', options)),
    detail && optional('Assignment history', apiRequest('/employees/' + id + '/branch-history', options)),
  ])
  const branches = (branchData?.rows ?? []).map(row => ({ id: row.id, name: row.branch_name, code: row.code, status: row.status, deleted: !!row.deleted_at }))
  const byId = new Map(branches.map(branch => [branch.id, branch]))
  function assignment(branchId) {
    if (!branchId) return { name: 'Unassigned', id: null }
    return byId.get(branchId) ?? { name: 'Branch unavailable', id: null }
  }

  return {
    branches,
    transfers: transfers ? transfers.map(item => ({
      ...item, source: assignment(item.sourceId), destination: assignment(item.destinationId),
    })) : null,
    warning: warnings.join(' '),
    rows: rows.map(row => ({
      id: row.id, name: row.name, phone: row.phone, email: row.email,
      accountStatus: row.account_status ?? null, loginEligible: row.login_eligible === true,
      mustChangePassword: row.must_change_password ?? null,
      ...(detail && { cnic: row.cnic, salary: row.salary, bonus: row.bonus, role: row.role, designationId: row.designation_id }),
      employment: row.employment_status, joined: row.joining_date?.slice(0, 10),
      designation: row.designation_id ? names?.get(row.designation_id) || 'Designation unavailable' : 'Unresolved',
      branch: assignment(row.branch_id),
      branchId: row.branch_id ?? null,
      branchKey: row.branch_id ? byId.get(row.branch_id)?.id ?? 'unavailable' : 'unassigned',
    })),
    employmentHistory: Array.isArray(employment) ? employment.map(event => ({
      id: event.id, previous: event.previous_status, status: event.new_status, at: event.effective_at,
      ...(event.new_status === 'terminated' && { actor: event.changed_by, reason: event.reason }),
    })) : null,
    branchHistory: Array.isArray(assignments) ? assignments.map(event => ({
      id: event.id, branch: assignment(event.branch_id), from: event.effective_from, to: event.effective_to,
    })) : null,
  }
}

export function filterManagers(rows, query, branch, status) {
  const term = query.trim().toLowerCase()
  return rows.filter(row => (!branch || row.branchKey === branch) && (!status || row.employment === status) &&
    (!term || [row.name, row.email, row.phone, row.branch.name, row.designation]
      .some(value => value?.toLowerCase().includes(term))))
}

function capacityConflict(reason) {
  return reason === 'Active manager limit exceeded' ||
    (typeof reason === 'string' && /^Branch [\da-f-]{36} has \d+ active managers\. Limit: \d+\.$/i.test(reason))
}

function writeError(error, editing) {
  const { status, reason } = error
  if (status === 400) return 'Check the profile fields, amounts and dates.'
  if (status === 403) return error.message
  if (status === 404) return editing ? 'Manager not found or inaccessible.' : 'The branch or manager designation is unavailable.'
  if (status === 409) {
    if (capacityConflict(reason)) return 'This branch is at capacity. Choose another branch or leave the manager unassigned.'
    if (reason?.includes('Duplicate') || reason?.includes('already exists')) return 'A matching employee or account exists. Check the email and CNIC.'
    return 'The account or assignment conflicts with existing records. Refresh and review the manager.'
  }
  if (status === 422) {
    if (reason === 'below_minimum') return 'Salary is below the policy minimum.'
    if (reason === 'above_maximum') return 'Salary exceeds the policy maximum.'
    return 'Salary does not meet the applicable policy.'
  }
  return editing ? 'Could not confirm the update. Refresh the profile.' :
    'Creation could not be confirmed. Check the manager list before submitting again.'
}

export async function saveManager(values, manager) {
  if (manager && !validId(manager.id)) throw new Error('Invalid manager ID.')
  const body = managerPayload(values, manager)
  let data
  try {
    data = await apiRequest(manager ? '/manager/' + manager.id : '/manager', {
      method: manager ? 'PUT' : 'POST', body, cache: 'no-store',
    })
  } catch (error) {
    if (error.status === 401) throw error
    throw Object.assign(new Error(writeError(error, !!manager)), { status: error.status })
  }
  if (!validId(data?.id) || (manager && data.id !== manager.id)) throw new Error(writeError({}, !!manager))
  if (manager) return { id: data.id, branchId: data.branch_id }
  const { id, branch_id: branchId, temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword } = data
  return { id, branchId, credentials: { temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword } }
}

async function attendanceZones(options) {
  const policies = []
  for (let page = 1; ; page++) {
    const { items } = await apiRequest('/organization-policies/attendance-policies?history=true&limit=100&page=' + page, options)
    policies.push(...items)
    if (items.length < 100) return policies
  }
}

export function transferTime(instant, policies) {
  const date = new Date(instant)
  if (!Number.isFinite(date.getTime())) return 'Time unavailable'
  if (policies) {
    try {
      // Boundaries use the incoming zone, including Karachi after a reset.
      const versions = policies.filter(row => !row.cancelled_at)
      const starts = new Set(versions.map(row => row.effective_from))
      const gaps = versions.filter(row => row.effective_to && !starts.has(row.effective_to))
        .map(row => ({ effective_from: row.effective_to, timezone: 'Asia/Karachi' }))
      const transitions = [...versions, ...gaps].sort((a, b) => b.effective_from.localeCompare(a.effective_from))
      for (const policy of [...transitions, { timezone: 'Asia/Karachi' }]) {
        const zone = policy.timezone
        if (!zone) continue
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23',
          hour: '2-digit', minute: '2-digit', second: '2-digit',
        }).formatToParts(date)
        const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
        const day = [values.year, values.month, values.day].join('-')
        if (policy.effective_from && day < policy.effective_from) continue
        const time = [values.hour, values.minute, values.second].join(':')
        return day + ' · ' + time + ' · ' + zone
      }
    } catch {
      return date.toUTCString()
    }
  }
  return date.toUTCString()
}

export async function loadTransfers(id, options) {
  const rows = await apiRequest('/employees/' + id + '/transfers', options)
  if (!Array.isArray(rows)) throw new Error()
  let policies
  if (rows.length) {
    try {
      policies = await attendanceZones(options)
    } catch (error) {
      if (error.status === 401 || options.signal?.aborted) throw error
    }
  }
  return rows.map(row => ({
    id: row.id, sourceId: row.source_branch_id, destinationId: row.destination_branch_id,
    sourceDesignationId: row.source_designation_id, destinationDesignationId: row.destination_designation_id,
    status: row.status, reason: row.reason, failure: row.failure_reason,
    effectiveAt: row.effective_at, effectiveLabel: transferTime(row.effective_at, policies),
  }))
}

function assignmentError({ status, reason }) {
  if (status === 400) return 'Check the manager, branch and transfer reason.'
  if (status === 403) return 'You do not have permission to change this assignment.'
  if (status === 404) return 'The branch, designation, manager or pending transfer is no longer available.'
  if (status === 409) {
    if (capacityConflict(reason)) return 'This branch is at manager capacity. Choose another branch.'
    if (reason === 'Linked account unavailable') return 'The linked manager account is unavailable.'
    if (reason === 'Already in destination branch') return 'This manager is already assigned to that branch.'
    return 'The assignment changed or a transfer is already pending. Review the refreshed details.'
  }
  if (status === 422) return 'The manager does not meet the applicable salary policy.'
  return 'Could not confirm the change. Check the assignment before trying again.'
}

export async function changeAssignment(id, action, targetId, reason = '') {
  if (!validId(id) || !validId(targetId)) throw new Error('Invalid manager, branch or transfer ID.')
  let path = '/employees/' + id
  let body
  if (action === 'assign') {
    path += '/assign-branch'
    body = { branchId: targetId }
  } else if (action === 'schedule') {
    if (!reason.trim() || reason.length > 1000 || reason.includes('\0')) throw new Error('Enter a reason of 1 to 1,000 characters.')
    path += '/transfers'
    body = { destinationBranchId: targetId, reason: reason.trim() }
  } else if (action === 'cancel') {
    path += '/transfers/' + targetId + '/cancel'
    body = {}
  } else throw new Error('Invalid assignment action.')
  try {
    await apiRequest(path, { method: action === 'schedule' ? 'POST' : 'PATCH', body, cache: 'no-store' })
  } catch (error) {
    if (error.status === 401) throw error
    throw Object.assign(new Error(assignmentError(error)), { status: error.status, refresh: true })
  }
}

function lifecycleError(error, action) {
  const { status, reason } = error
  if (status === 400) return reason === 'Login email required' ? 'A login email is required to provision the account.' :
    'Check the manager ID, designation and required fields.'
  if (status === 403) return 'You do not have permission to perform this manager action.'
  if (status === 404) {
    if (reason === 'Branch unavailable') return 'The assigned branch is inactive or unavailable.'
    if (reason === 'Active designation unavailable') return 'An active manager designation is required.'
    return 'The manager or a required record is unavailable.'
  }
  if (status === 409) {
    if (capacityConflict(reason)) return 'The branch has reached its active manager limit.'
    if (reason === 'Rehire required') return 'Terminated managers require rehire.'
    if (reason === 'Manager designation mismatch') return 'The manager designation needs to be resolved first.'
    if (reason === 'Account unavailable') return 'The linked account is locked, missing or unavailable for this action.'
    return 'The employment, account or transfer state conflicts with this action. Review the refreshed details.'
  }
  if (status === 422) return writeError(error, false)
  return action === 'reset-password' || action === 'reactivate'
    ? 'Could not confirm the outcome. A new password may already have been issued. Check the account before retrying.'
    : 'Could not confirm the change. Review employment history before retrying.'
}

export async function changeManagerLifecycle(id, action, reason = '') {
  if (!validId(id)) throw new Error('Invalid manager ID.')
  if (!['deactivate', 'reactivate', 'terminate', 'reset-password'].includes(action)) throw new Error('Invalid manager action.')
  const termination = action === 'terminate'
  if (termination && (!reason.trim() || reason.length > 1000 || reason.includes('\0'))) {
    throw new Error('Enter a termination reason of 1 to 1,000 characters.')
  }
  const path = (termination ? '/employees/' : '/manager/') + id + '/' + action
  let data
  try {
    data = await apiRequest(path, {
      method: 'PATCH', body: termination ? { reason: reason.trim() } : {}, cache: 'no-store',
    })
  } catch (error) {
    if (error.status === 401) throw error
    throw Object.assign(new Error(lifecycleError(error, action)), { status: error.status, refresh: true })
  }
  if (data?.id !== id) throw Object.assign(new Error(lifecycleError({}, action)), { refresh: true })
  if (action !== 'reset-password' && action !== 'reactivate') return
  const { temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword } = data
  if (action === 'reactivate' && !temporaryPassword) return
  if (!temporaryPassword || !(Date.parse(temporaryPasswordExpiresAt) > Date.now()) || mustChangePassword !== true) {
    throw Object.assign(new Error('The operation succeeded but no usable password was returned. Check the account before resetting again.'), { refresh: true })
  }
  return { temporaryPassword, temporaryPasswordExpiresAt, mustChangePassword }
}
