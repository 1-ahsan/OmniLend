import { useEffect, useState } from 'react'
import { listDesignations } from './services/designationService'
import { eligibleDesignation } from './designationEligibility'

function useScope(scope, branch, context, search) {
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ rows: [], loading: true })
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const branchId = scope === 'branch' ? branch.id : undefined
        const { items, limit } = await listDesignations({ scope, branchId, search, active: true, page }, signal)
        if (signal.aborted) return
        const rows = items.filter(item => item.branch_id === (branchId ?? null) && eligibleDesignation(item, branch, context))
        setState(previous => ({ rows: [...previous.rows, ...rows], more: items.length === limit }))
        if (items.length === limit && !rows.length) setPage(page + 1)
      } catch (error) {
        if (signal.aborted) return
        const label = scope === 'branch' ? 'branch' : 'tenant-wide'
        setState(previous => ({
          denied: error.status === 403,
          rows: error.status === 403 ? [] : previous.rows,
          error: error.status === 403 ? 'Access denied for ' + label + ' designations.' : 'Could not load ' + label + ' designations.',
        }))
      }
    }
    setState(previous => ({ rows: previous.rows, loading: true }))
    const timer = setTimeout(load, search && page === 1 ? 300 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [scope, branch, context, search, page, attempt])
  return {
    ...state,
    reload() {
      if (state.denied) setPage(1)
      setAttempt(value => value + 1)
    },
    next: () => setPage(page + 1),
  }
}

export function useDesignationSelector(branch, context, search) {
  const tenant = useScope('tenant', branch, context, search)
  const local = useScope('branch', branch, context, search)
  const items = new Map([...tenant.rows, ...local.rows].map(item => [item.id, item]))
  return {
    rows: [...items.values()],
    loading: tenant.loading || local.loading,
    errors: [tenant, local].filter(scope => scope.error),
    more: tenant.more || local.more,
    next() {
      if (tenant.more) tenant.next()
      if (local.more) local.next()
    },
  }
}
