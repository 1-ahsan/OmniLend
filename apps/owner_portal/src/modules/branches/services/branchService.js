import { apiRequest } from '../../../services/apiClient.js'
import { branchPayload, branchValidationError } from '../branchFields.js'

export function validId(id) {
  return typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
}

export async function loadBranches(id, signal, includeManagers = true) {
  if (id !== undefined && !validId(id)) {
    throw Object.assign(new Error('Invalid branch ID.'), { status: 400 })
  }
  const options = { signal, cache: 'no-store' }
  const data = await apiRequest(id ? '/branch/' + id : '/branch', options)
  if (id && !data) throw Object.assign(new Error('Branch not found.'), { status: 404 })
  const rows = id ? [data] : data
  if (!Array.isArray(rows) || rows.some(row => !validId(row?.id) || !row.branch_name)) {
    throw new Error('Unexpected branch response.')
  }
  if (id && data.id.toLowerCase() !== id.toLowerCase()) throw new Error('Unexpected branch response.')
  if (!includeManagers) return { rows }
  const managers = new Map()
  let warning
  if (rows.length && !signal.aborted) {
    try {
      const people = await apiRequest('/manager', options)
      for (const person of people) {
        if (person.employment_status !== 'active' || !person.branch_id) continue
        const assigned = managers.get(person.branch_id) ?? []
        assigned.push({ id: person.id, name: person.name })
        managers.set(person.branch_id, assigned)
      }
    } catch (error) {
      if (error.status === 401 || signal.aborted) throw error
      warning = error.status === 403 ? 'Manager information is restricted.' : 'Could not load manager information.'
    }
  }
  return {
    warning,
    rows: rows.map(row => ({
      ...row,
      assignedManagers: warning ? [] : managers.get(row.id) ?? [],
      manager: warning ? 'Unavailable' : managers.get(row.id)?.map(person => person.name).join(', ') || 'Unassigned',
    })),
  }
}

function checkBranchAccess(error) {
  if (error.status === 403 && error.reason === 'Tenant unavailable') {
    throw new Error('Your tenant is unavailable. Check your account status before making changes.')
  }
  if (error.status === 403 && error.reason === 'Your subscription package has reached its branch limit') {
    throw new Error(error.reason)
  }
  if (error.status === 401 || error.status === 403) throw error
  if (error.status === 404) throw new Error('Branch not found. Refresh the branch list.')
}

export async function saveBranch(values, id) {
  const editing = id !== undefined
  if (editing && !validId(id)) throw new Error('Invalid branch ID.')
  const body = branchPayload(values, editing)
  let saved
  try {
    saved = await apiRequest(editing ? '/branch/' + id : '/branch', {
      method: editing ? 'PUT' : 'POST', body,
    })
  } catch (error) {
    checkBranchAccess(error)
    if (error.status === 400 && typeof error.reason === 'string' && error.reason.trim()) {
      throw branchValidationError(error.reason.trim(), body)
    }
    if (error.status === 400 || error.status === 422) throw new Error('Check the branch fields and try again.')
    if (!editing && error.status === 409 && /\bcode\b|branchCode/i.test(error.reason)) {
      throw branchValidationError('This branch code is already in use. Choose another code.', body)
    }
    if (error.status === 409) throw new Error('Branch conflict. Review the branch information and try again.')
    throw new Error('Could not confirm the save. Check your connection and refresh branches before retrying.')
  }
  if (!validId(saved?.id) || (editing && saved.id !== id)) {
    throw new Error('Could not confirm the save. Refresh branches before retrying.')
  }
  return saved
}

function deletionMessage(error, branch) {
  const { status, reason } = error
  if (!status) return 'Could not confirm deletion. Check your connection and refresh the branch before retrying.'
  if (status >= 500) return 'Could not confirm deletion due to a server error. Refresh the branch and try again later.'

  const message = typeof reason === 'string' ? reason.trim() : ''
  const usable = message && !/^(invalid|conflict|error|bad request|request failed)\.?$/i.test(message) &&
    !/database error|stack trace|SQLSTATE|violates .*constraint|\n\s*at |<html/i.test(message)
  let detail = usable ? message : ''
  if (message === 'Resolve outstanding branch obligations before deletion') {
    detail += '. Settle outstanding sales, installments and vendor balances first.'
  } else if (message === 'Active employees still use this branch or designation.') {
    detail += ' Reassign active employees, including any active manager, to another branch first.'
  }
  if (status === 409 || /linked|dependenc|obligations|assigned|still use/i.test(detail)) {
    const suggestion = branch.status === 'active' && !/deactivat/i.test(detail)
      ? ' Consider deactivating the branch instead.' : ''
    return (detail || 'Check for linked records or recent changes before deleting this branch.') + suggestion
  }
  if (detail) return detail
  if (status === 412) return 'The branch may have changed. Refresh it before trying again.'
  return 'Deletion is not allowed. Refresh the branch and check its status.'
}

export async function changeBranchLifecycle(branch, target) {
  if (!validId(branch?.id)) throw new Error('Invalid branch ID.')
  const deleting = target === 'delete'
  const transition = (branch.status === 'active' && target === 'inactive') ||
    (branch.status === 'inactive' && target === 'active')
  if (branch.deleted_at || (!deleting && !transition)) {
    throw new Error('This action is unavailable. Refresh the branch to check its status.')
  }

  const path = '/branch/' + branch.id
  let result
  try {
    result = await apiRequest(deleting ? path : path + '/' + target, {
      method: deleting ? 'DELETE' : 'PATCH',
    })
  } catch (error) {
    checkBranchAccess(error)
    if (deleting) throw new Error(deletionMessage(error, branch))
    if (error.status === 409 && error.reason === 'Resolve outstanding branch obligations before deletion') {
      throw new Error('Settle outstanding sales, installments and vendor balances before deleting this branch.')
    }
    if (error.status === 409 && error.reason === 'Active employees still use this branch or designation.') {
      throw new Error('Reassign active employees, including any active manager, to another branch before trying again.')
    }
    if (error.status === 400 || error.status === 422) {
      throw new Error('This change is not allowed. Refresh the branch and check its status.')
    }
    if (error.status === 409 || error.status === 412) {
      throw new Error('The branch may have changed or have linked records. Refresh and review the branch before trying again.')
    }
    throw new Error('Could not confirm the change. Refresh the branch before trying again.')
  }
  const deleted = typeof result?.deleted_at === 'string' && Number.isFinite(Date.parse(result.deleted_at))
  if (result?.id !== branch.id || (deleting ? !deleted : result.deleted_at || result.status !== target)) {
    throw new Error('The branch may have changed. Refresh to check its current status.')
  }
  return result
}
