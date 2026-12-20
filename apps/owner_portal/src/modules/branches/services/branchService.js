import { apiRequest } from '../../../services/apiClient.js'

export function validId(id) {
  return typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)
}

export async function loadBranches(id, signal) {
  const options = { signal, cache: 'no-store' }
  const data = await apiRequest(id ? '/branch/' + id : '/branch', options)
  if (id && !data) throw Object.assign(new Error('Branch not found.'), { status: 404 })
  const rows = id ? [data] : data
  if (!Array.isArray(rows) || rows.some(row => !validId(row?.id) || !row.branch_name)) {
    throw new Error('Unexpected branch response.')
  }
  const managers = new Map()
  let warning
  if (rows.length && !signal.aborted) {
    try {
      const people = await apiRequest('/manager', options)
      for (const person of people) {
        if (person.employment_status !== 'active' || !person.branch_id) continue
        const names = managers.get(person.branch_id) ?? []
        names.push(person.name)
        managers.set(person.branch_id, names)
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
      manager: warning ? 'Unavailable' : managers.get(row.id)?.join(', ') || 'Unassigned',
    })),
  }
}
