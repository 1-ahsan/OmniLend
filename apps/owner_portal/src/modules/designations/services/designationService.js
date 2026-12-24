import { resolvedPolicy } from '../../organizationPolicies/salaryPolicy.js'
import { designationPayload } from '../designationFields.js'
import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'

const base = '/organization-policies/designations'

function checkId(id) {
  if (!validId(id)) throw Object.assign(new Error('Invalid designation ID.'), { status: 400 })
}

function designation(row) {
  if (!validId(row?.id) || !row.name || (row.branch_id != null && !validId(row.branch_id))) {
    throw new Error('Unexpected designation response.')
  }
  return row
}

export async function listDesignations({ scope = 'all', active, search, branchId, limit = 20, page = 1 }, signal) {
  if (branchId) checkId(branchId)
  const params = new URLSearchParams({ scope, limit: String(limit), page: String(page) })
  if (typeof active === 'boolean') params.set('active', String(active))
  if (branchId) params.set('branchId', branchId)
  if (search?.trim()) params.set('search', search.trim())
  const data = await apiRequest(base + '?' + params, { signal, cache: 'no-store' })
  if (!Array.isArray(data?.items)) throw new Error('Unexpected designation list.')
  return { items: data.items.map(designation), page, limit }
}

export async function designationNames(rows, { signal }) {
  const missing = new Set(rows.map(row => row.designation_id).filter(validId))
  const names = new Map()
  for (let page = 1; missing.size; page++) {
    const { items } = await listDesignations({ scope: 'system', limit: 100, page }, signal)
    for (const item of items) {
      if (missing.delete(item.id)) names.set(item.id, item.name)
    }
    if (items.length < 100) break
  }
  return names
}

export async function getDesignation(id, signal) {
  checkId(id)
  const row = designation(await apiRequest(base + '/' + id, { signal, cache: 'no-store' }))
  if (row.id.toLowerCase() !== id.toLowerCase()) throw new Error('Unexpected designation.')
  return row
}

export async function getSalaryPolicy(id, signal) {
  checkId(id)
  const policy = await apiRequest('/organization-policies/salary-policies/applicable/' + id, { signal, cache: 'no-store' })
  return resolvedPolicy(policy, id)
}

function writeError({ status, reason }, editing) {
  if (status === 400) return reason === 'Reserved designation' ? 'This designation name is reserved.' :
    'Check the designation name and scope.'
  if (status === 403) return 'You do not have permission to save this designation.'
  if (status === 404) return editing ? 'Designation not found or inaccessible.' : 'The selected branch is unavailable. Choose an active branch.'
  if (status === 409) return 'That name already exists in this scope. Inactive designations also reserve their names.'
  return 'Could not confirm the change. Check the designation list before submitting again.'
}

export async function saveDesignation(values, item) {
  if (item) checkId(item.id)
  const body = designationPayload(values, item)
  try {
    const saved = designation(await apiRequest(item ? base + '/' + item.id : base, {
      method: item ? 'PUT' : 'POST', body, cache: 'no-store',
    }))
    if (item && saved.id !== item.id) throw new Error()
    return saved
  } catch (error) {
    if (error.status === 401) throw error
    throw Object.assign(new Error(writeError(error, !!item)), { status: error.status })
  }
}

export async function changeDesignationStatus(item, targetActive) {
  checkId(item?.id)
  if (item.is_system !== false || typeof targetActive !== 'boolean') throw new Error('Designation is protected.')
  const action = targetActive ? 'reactivate' : 'deactivate'
  try {
    const row = designation(await apiRequest(base + '/' + item.id + '/' + action, {
      method: 'PATCH', body: {}, cache: 'no-store',
    }))
    if (row.id !== item.id || row.is_active !== targetActive) throw new Error()
    return row
  } catch (error) {
    if (error.status === 401) throw error
    let message = 'Could not confirm the change. Refresh the designation before retrying.'
    if (error.status === 400) message = 'Invalid designation request.'
    if (error.status === 403) message = 'You do not have permission to change this designation.'
    if (error.status === 404) message = 'Designation not found or inaccessible.'
    if (error.status === 409) {
      message = error.reason === 'Active employees still use this branch or designation.' ?
        error.reason + ' Deactivation is blocked until those assignments are resolved.' :
        'The designation has a conflicting change. Review the refreshed details.'
    }
    throw Object.assign(new Error(message), { status: error.status })
  }
}
