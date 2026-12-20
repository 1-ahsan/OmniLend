import { apiRequest } from '../../../services/apiClient.js'
import { validId, loadBranches } from '../../branches/services/branchService.js'
import { getDesignation, getSalaryPolicy, listDesignations } from '../../designations/services/designationService.js'
import {
  applicability, canManageSalary, checkPolicy, policyStatus, resetPayload, resolvedPolicy,
  salaryPayload, successorPayload, versionActions,
} from '../salaryPolicy.js'
import { snapshot } from '../../auth/session.js'

const base = '/organization-policies/salary-policies'
const invalid = () => Object.assign(new Error('Invalid policy request.'), { status: 400 })

export async function listPolicies({ page = 1, limit = 20, default: defaults, designationId, history = false } = {}, signal) {
  if (!Number.isInteger(page) || page < 1 || page > 99999999 || !Number.isInteger(limit) || limit < 1 || limit > 100 ||
    typeof history !== 'boolean' || (defaults !== undefined && typeof defaults !== 'boolean') ||
    (designationId !== undefined && !validId(designationId))) throw invalid()
  const query = new URLSearchParams({ page: String(page), limit: String(limit) })
  if (defaults !== undefined) query.set('default', String(defaults))
  if (designationId) query.set('designationId', designationId)
  if (history) query.set('history', 'true')
  const data = await apiRequest(base + '?' + query, { signal, cache: 'no-store' })
  if (data?.page !== page || data.limit !== limit || !Array.isArray(data.items)) throw new Error('Unexpected policy list.')
  return { page, limit, items: data.items.map(checkPolicy) }
}

export async function getPolicy(id, signal) {
  if (!validId(id)) throw invalid()
  const row = checkPolicy(await apiRequest(base + '/' + id, { signal, cache: 'no-store' }))
  if (row.id !== id.toLowerCase()) throw new Error('Unexpected policy ID.')
  return row
}

export async function applicablePolicy(designation, signal) {
  const row = await getSalaryPolicy(designation.id, signal)
  return { label: applicability(designation, row), row }
}

export async function effectivePolicy(scope, signal, at) {
  const id = scope === 'default' || scope === 'all' ? undefined : scope
  if (id !== undefined && !validId(id)) throw invalid()
  const query = new URLSearchParams()
  if (id) query.set('designationId', id)
  if (at) query.set('at', at)
  const data = await apiRequest(base + '/effective' + (query.toString() ? '?' + query : ''), { signal, cache: 'no-store' })
  return effectiveResult(data, id)
}

function effectiveResult(data, id) {
  const row = resolvedPolicy(data?.policy, id)
  if (data.source !== row.source || data.configured !== row.configured ||
    typeof data.effectiveAt !== 'string' || !Number.isFinite(Date.parse(data.effectiveAt))) {
    throw new Error('Unexpected effective salary policy.')
  }
  return { ...data, label: applicability(id, row), row }
}

export async function tenantTimezone(_, signal) {
  const { policy: data } = await apiRequest('/organization-policies/attendance-policies/effective', { signal, cache: 'no-store' })
  if (typeof data?.timezone !== 'string' || !data.timezone) throw new Error('Tenant timezone unavailable.')
  new Intl.DateTimeFormat('en', { timeZone: data.timezone })
  return data.timezone
}

export function canConfigure(scope, effective) {
  return effective.source === 'system' || (scope === 'designation' && effective.source === 'tenant')
}

export async function createPolicy(form, signal) {
  const body = salaryPayload(form)
  const session = snapshot().session
  requireOwner(session)
  if (body.designationId) {
    const item = await getDesignation(body.designationId, signal)
    if (item.is_active !== true) throw new Error('This designation is inactive. Choose another designation.')
  }
  await verifyTimezone(body, form, signal)
  const effective = await effectivePolicy(body.designationId ?? 'default', signal, body.effectiveFrom)
  if (!canConfigure(form.scope, effective)) {
    throw Object.assign(new Error('A policy already covers this scope at the selected time.'), { status: 409 })
  }
  requireOwner(session)
  return savedVersion(await apiRequest(base, { method: 'POST', body, signal }), body)
}

async function verifyTimezone(body, form, signal) {
  if (body.effectiveFrom && await tenantTimezone(null, signal) !== form.timezone) {
    throw new Error('The tenant timezone changed. Refresh it and review the date.')
  }
}

function savedVersion(data, body) {
  const row = checkPolicy(data)
  if (row.designation_id !== (body.designationId?.toLowerCase() ?? null) || row.cancelled_at ||
      Number(row.min_salary) !== Number(body.minSalary) || row.max_salary === null ||
      Number(row.max_salary) !== Number(body.maxSalary)) throw new Error('Unexpected saved policy. Refresh before retrying.')
  return row
}

function requireOwner(session) {
  if (!canManageSalary(session) || snapshot().session !== session) {
    throw Object.assign(new Error('Salary management permission required.'), { status: 403 })
  }
}

export async function publishPolicy(row, form, signal) {
  const session = snapshot().session
  requireOwner(session)
  checkPolicy(row)
  if (row.effective_to !== null || row.cancelled_at || row.reset_mode) throw invalid()
  const body = successorPayload(form)
  await verifyTimezone(body, form, signal)
  const scope = row.designation_id ?? 'default'
  const effective = await effectivePolicy(scope, signal, body.effectiveFrom)
  if (effective.row.id !== row.id || effective.row.effective_to !== null ||
      Date.parse(effective.effectiveAt) <= Date.parse(row.effective_from)) {
    throw Object.assign(new Error('Choose a later start within this open version.'), { status: 409 })
  }
  requireOwner(session)
  const data = await apiRequest(base + '/' + row.id, { method: 'PUT', body, signal })
  const saved = savedVersion(data, { ...body, designationId: row.designation_id })
  if (saved.id === row.id || Date.parse(saved.effective_from) <= Date.parse(row.effective_from)) {
    throw new Error('Unexpected successor. Refresh the policy before retrying.')
  }
  return saved
}

export async function resetPolicy(row, effective, options, confirmedCancel = false, signal) {
  requireOwner(snapshot().session)
  checkPolicy(row)
  const body = resetPayload(options)
  if (!versionActions(row, effective).reset || (body.scheduled === 'cancel' && confirmedCancel !== true)) throw invalid()
  const data = await apiRequest(base + '/' + row.id + '/reset', { method: 'PATCH', body, signal })
  if (typeof data?.changed !== 'boolean' || !Array.isArray(data.cancelledPolicyIds) ||
      !data.cancelledPolicyIds.every(validId) || ((!data.changed || body.scheduled === 'preserve') && data.cancelledPolicyIds.length)) {
    throw new Error('Unexpected reset response. Refresh the policy before retrying.')
  }
  return effectiveResult(data, row.designation_id ?? undefined)
}

async function versionContext(row, signal) {
  const scope = row.designation_id ?? 'default'
  const effective = await effectivePolicy(scope, signal)
  const scheduled = []
  const filter = row.designation_id ? { designationId: scope } : { default: true }
  if (versionActions(row, effective).reset && row.effective_to !== null) {
    for (let page = 1; !signal?.aborted; page++) {
      const { items } = await listPolicies({ ...filter, page, limit: 100, history: true }, signal)
      scheduled.push(...items.filter(item => item.designation_id === row.designation_id &&
        policyStatus(item, Date.parse(effective.effectiveAt)) === 'Scheduled'))
      if (items.length < 100) break
    }
    scheduled.sort((a, b) => Date.parse(a.effective_from) - Date.parse(b.effective_from))
  }
  return { row, applicable: effective, scheduled }
}

export function creationError(error) {
  if (error.status === 409) return 'A policy already exists or overlaps this period. Review the latest configuration or choose another date. Nothing was overwritten.'
  if (error.status === 403) return 'You do not have permission to complete this action.'
  if (error.status === 404) return 'This scope is no longer available. Review your selection.'
  if (error.status >= 500) return 'Server error. Check the current policy before retrying.'
  return error.message || 'Unable to create the policy. Review the current configuration before retrying.'
}

export async function policyDetails(id, signal) {
  const row = await getPolicy(id, signal)
  if (!row.designation_id) return versionContext(row, signal)
  const designation = await getDesignation(row.designation_id, signal)
  const [context, branch] = await Promise.all([
    versionContext(row, signal),
    designation.branch_id ? loadBranches(designation.branch_id, signal, false) : null,
  ])
  return { ...context, designation, branchName: branch?.rows[0]?.branch_name }
}

export async function directory(_, signal) {
  const names = new Map()
  for (let page = 1; !signal.aborted; page++) {
    const { items } = await listDesignations({ page, limit: 100 }, signal)
    for (const item of items) names.set(item.id, item)
    if (items.length < 100) break
  }
  const branches = new Map()
  const activeBranches = new Set()
  if (!signal.aborted && [...names.values()].some(item => item.branch_id)) {
    const { rows } = await loadBranches(undefined, signal, false)
    for (const row of rows) {
      branches.set(row.id, row.branch_name)
      if (row.status === 'active' && !row.deleted_at) activeBranches.add(row.id)
    }
  }
  return { names, branches, activeBranches }
}
