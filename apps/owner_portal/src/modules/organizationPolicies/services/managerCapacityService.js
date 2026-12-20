import { apiRequest } from '../../../services/apiClient.js'
import { snapshot } from '../../auth/session.js'
import { loadBranches, validId } from '../../branches/services/branchService.js'
import {
  activeAssignedCounts, canManageCapacity, capacityPayload, capacityRecord, capacityResetPayload, capacityResult, ownsCapacity,
} from '../managerCapacity.js'

const base = '/organization-policies/manager-limits'
const options = signal => ({ signal, cache: 'no-store' })

function ownerTenant() {
  const { user } = snapshot().session ?? {}
  if (user?.accountType !== 'tenant_owner' || !validId(user.tenantId) ||
    (user.permissions != null && (!Array.isArray(user.permissions) || !user.permissions.includes('manager-limit:view')))) {
    throw Object.assign(new Error('Manager capacity access denied.'), { status: 403 })
  }
  return user.tenantId
}

function selectedBranch(scope) {
  if (scope === 'all' || scope === 'default') return undefined
  if (!validId(scope)) throw new Error('Invalid capacity scope.')
  return scope.toLowerCase()
}

export async function effectiveCapacity(scope, signal) {
  const tenant = ownerTenant()
  const branch = selectedBranch(scope)
  const data = await apiRequest(base + '/effective' + (branch ? '?branchId=' + branch : ''), options(signal))
  return capacityResult(data, branch, tenant)
}

export async function listCapacity({ scope = 'all', page = 1, limit = 20, history = false } = {}, signal) {
  const tenant = ownerTenant()
  const branch = selectedBranch(scope)
  if (typeof history !== 'boolean' || !Number.isInteger(page) || page < 1 || page > 99999999 ||
    !Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid page or limit.')
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (branch) query.set('branchId', branch)
  if (scope === 'default') query.set('default', 'true')
  if (history) query.set('history', 'true')
  const data = await apiRequest(base + '?' + query, options(signal))
  if (data?.page !== page || data.limit !== limit || !Array.isArray(data.items) || data.items.length > limit) {
    throw new Error('Unexpected capacity page.')
  }
  const items = data.items.map(item => {
    const row = capacityRecord(item, tenant, history)
    if (scope !== 'all' && row.branch_id !== (branch ?? null)) throw new Error('Unexpected capacity scope.')
    return row
  })
  return { items, page, limit }
}

export async function capacityBranches(_, signal) {
  ownerTenant()
  const { rows } = await loadBranches(undefined, signal, false)
  return rows.map(row => ({ id: row.id, name: row.branch_name, code: row.code, status: row.status, deleted: !!row.deleted_at }))
}

async function managerCounts(signal) {
  const tenant = ownerTenant()
  const permissions = snapshot().session.user.permissions
  if (permissions && !permissions.includes('manager:view')) {
    throw Object.assign(new Error('Manager roster access denied.'), { status: 403 })
  }
  const rows = await apiRequest('/manager', options(signal))
  return activeAssignedCounts(rows, tenant)
}

export async function branchUsage(branchId, signal) {
  if (!validId(branchId)) throw new Error('Invalid branch.')
  return (await managerCounts(signal)).get(branchId) ?? 0
}

export async function capacityPreview(scope, signal) {
  if (scope !== 'default') return [{ id: scope, active: await branchUsage(scope, signal) }]
  const counts = await managerCounts(signal)
  const overrides = new Set()
  for (let page = 1; ; page++) {
    const { items } = await listCapacity({ page, limit: 100 }, signal)
    for (const row of items) if (row.branch_id) overrides.add(row.branch_id)
    if (items.length < 100) break
  }
  const branches = await capacityBranches(null, signal)
  const names = new Map(branches.map(branch => [branch.id, branch.name]))
  const ids = new Set([...names.keys(), ...counts.keys()])
  return [...ids].filter(id => !overrides.has(id)).map(id => ({
    id, name: names.get(id) ?? id, active: counts.get(id) ?? 0,
  }))
}

export async function saveCapacity(scope, value, row, signal) {
  const session = snapshot().session
  const tenant = ownerTenant()
  if (!canManageCapacity(session)) throw Object.assign(new Error('Manager capacity access denied.'), { status: 403 })
  const body = capacityPayload(scope, value, row)
  if (row) capacityRecord(row, tenant)
  // The effective endpoint also verifies that a branch is active and accessible.
  const current = await effectiveCapacity(scope, signal)
  if (row ? current.policy.id !== row.id || current.policy.effective_to !== null : ownsCapacity(scope, current)) {
    throw Object.assign(new Error('Capacity configuration changed.'), { status: 409 })
  }
  if (snapshot().session !== session) throw new Error('Sign in again before saving.')
  const data = await apiRequest(row ? base + '/' + row.id : base, { method: row ? 'PUT' : 'POST', body, signal })
  const saved = capacityRecord(data, tenant)
  if (saved.branch_id !== (scope === 'default' ? null : scope) || saved.max_active_managers !== body.maxActiveManagers ||
      (row && (saved.id === row.id || Date.parse(saved.effective_from) <= Date.parse(row.effective_from)))) {
    throw new Error('Unexpected saved version. Refresh before retrying.')
  }
  return saved
}

export function capacityError(error) {
  if (error.status === 409) {
    const conflict = /^Branch ([\da-f-]{36}) has (\d+) active managers\. Limit: (\d+)\.$/i.exec(error.reason)
    return conflict ? 'Branch ' + conflict[1] + ' has ' + conflict[2] + ' active managers. Choose a limit of at least ' + conflict[2] + '.'
      : 'A policy already exists or the version changed. Review the refreshed capacity before trying again.'
  }
  if (error.status === 400) return 'Check the selected scope and maximum active managers.'
  if (error.status === 403) return 'You do not have permission to manage capacity.'
  if (error.status === 404) return 'The policy or branch is no longer available.'
  return 'Could not confirm the change. Check the refreshed policy before retrying.'
}

export async function resetCapacity(scope, effective, draft, confirmedCancel = false, signal) {
  const tenant = ownerTenant()
  if (!canManageCapacity(snapshot().session)) throw Object.assign(new Error('Capacity management denied.'), { status: 403 })
  const branch = selectedBranch(scope)
  const { policy } = capacityResult(effective, branch, tenant)
  if (scope === 'all' || !ownsCapacity(scope, effective) || !validId(policy.id)) {
    throw new Error('Only a current configuration in the selected scope can be reset.')
  }
  const body = capacityResetPayload(draft)
  if (body.scheduled === 'cancel' && confirmedCancel !== true) throw new Error('Confirm scheduled cancellation first.')
  const result = await apiRequest(base + '/' + policy.id + '/reset', { method: 'PATCH', body, signal })
  const ids = result?.cancelledPolicyIds
  if (typeof result?.changed !== 'boolean' || !Array.isArray(ids) || !ids.every(validId) ||
      ((!result.changed || body.scheduled === 'preserve') && ids.length)) {
    throw new Error('Unexpected reset response.')
  }
  return capacityResult(result, branch, tenant)
}

export function resetError(error) {
  if (error.status === 409) {
    const conflict = /^Branch ([\da-f-]{36}) has (\d+) active managers\. Limit: (\d+)\.$/i.exec(error.reason)
    return conflict
      ? 'Reset blocked. Branch ' + conflict[1] + ' has ' + conflict[2] + ' active managers and would inherit a limit of ' +
        conflict[3] + '. Review staffing or the organization default before retrying.'
      : 'Reset conflicts with the current version or a previous reset. Review the refreshed policies.'
  }
  return capacityError(error)
}
