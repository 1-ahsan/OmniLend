import { useEffect, useRef, useState } from 'react'
import { loadBranches } from '../branches/services/branchService'
import { listDesignations } from './services/designationService'

const readers = new Set()
const resourceReaders = new Set()

export function refreshResource(id) {
  resourceReaders.forEach(refresh => refresh(id))
}

export function refreshDesignations(id) {
  readers.forEach(refresh => refresh(id))
  refreshResource(id)
  refreshResource('designation-directory')
}

function message(error, label) {
  if (error.status === 403) return 'You do not have permission to view ' + label + '.'
  if (error.status === 404) return label === 'this designation' ? 'Designation not found.' : 'Unable to find ' + label + '.'
  if (error.status === 400) return 'Invalid designation ID or filters.'
  return 'Unable to load ' + label + '. Try again.'
}

export function useDesignations() {
  const [filters, setFilters] = useState({ search: '', scope: 'all', active: undefined, branchId: null })
  const { search, scope, active, branchId } = filters
  const [result, setResult] = useState({})
  const [attempt, setAttempt] = useState(0)
  const [page, setPage] = useState(1)
  const request = useRef(null)
  useEffect(() => {
    readers.add(refresh)
    return () => readers.delete(refresh)
  }, [])
  const key = JSON.stringify([search, scope, active, branchId])
  const current = result.key === key ? result : {}
  const pending = current.attempt !== attempt || current.page !== page

  useEffect(() => {
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    async function load() {
      try {
        const { items, limit } = await listDesignations({ search, scope, active, branchId, page }, signal)
        if (signal.aborted) return
        setResult(previous => {
          const rows = page > 1 && key === previous.key ? previous.rows : []
          const unique = new Map([...rows, ...items].map(row => [row.id, row]))
          return { key, attempt, page, rows: [...unique.values()], more: items.length === limit }
        })
      } catch (error) {
        if (!signal.aborted) setResult(previous => ({
          ...(error.status !== 403 && previous.key === key && previous.rows ? { rows: previous.rows } : {}),
          key, attempt, page, error: message(error, 'designations'),
        }))
      }
    }
    const timer = setTimeout(load, page === 1 && search ? 300 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key, search, scope, active, branchId, page, attempt])

  function refresh() {
    request.current?.abort()
    setPage(1)
    setAttempt(value => value + 1)
  }

  return {
    filters,
    updateFilters(changes) {
      setFilters(previous => ({ ...previous, ...changes }))
      refresh()
    },
    rows: current.rows, error: pending ? null : current.error,
    loading: pending && !current.rows, refreshing: pending && !!current.rows && page === 1,
    loadingMore: pending && page > 1,
    reload: current.rows ? () => setAttempt(value => value + 1) : refresh, refresh,
    loadMore: !pending && current.more ? () => setPage(page + 1) : undefined,
  }
}

export function useDesignationResource(id, load, label, refreshId) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!refreshId) return
    function refresh(changedId) {
      if (changedId === refreshId) setAttempt(value => value + 1)
    }
    resourceReaders.add(refresh)
    return () => resourceReaders.delete(refresh)
  }, [refreshId])
  const current = result?.id === id ? result : null
  useEffect(() => {
    if (id == null) return
    const controller = new AbortController()
    const { signal } = controller
    load(id, signal).then(data => {
      if (!signal.aborted) setResult({ id, attempt, data })
    }).catch(error => {
      if (!signal.aborted) setResult({ id, attempt, error: message(error, label), invalid: error.status === 400 })
    })
    return () => controller.abort()
  }, [id, load, label, attempt])
  return {
    ...current, loading: current?.attempt !== attempt && current?.data === undefined,
    refreshing: current?.attempt !== attempt && current?.data !== undefined,
    reload: () => setAttempt(value => value + 1),
  }
}

async function getBranch(id, signal) {
  const { rows } = await loadBranches(id, signal, false)
  return rows[0]
}

export function useDesignationBranch(id, refreshId) {
  const state = useDesignationResource(id, getBranch, 'this branch', refreshId)
  const branch = state.data
  let warning
  if (branch?.deleted_at) warning = 'The assigned branch was deleted.'
  else if (state.error || (branch && !['active', 'inactive'].includes(branch.status))) warning = 'Branch availability could not be verified.'
  else if (branch?.status === 'inactive') warning = 'The assigned branch is inactive.'
  return {
    ...state, name: branch?.branch_name ?? (state.loading ? 'Loading…' : 'Unavailable'),
    warning: warning && warning + ' This designation cannot be used for new assignments here until the branch is verified active.',
  }
}
