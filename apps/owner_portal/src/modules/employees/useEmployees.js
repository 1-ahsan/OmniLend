import { useEffect, useState } from 'react'
import { useBranches } from '../branches/useBranches'
import { employeeDetails, employeeDesignations, employeePage } from './services/employeeService'

const readers = new Set()

export function refreshEmployees(id) {
  readers.forEach(refresh => refresh(id))
}

function failure(error) {
  if (error.status === 400) return 'Invalid employee ID or filters.'
  if (error.status === 403) return 'You do not have permission to view these employee records.'
  if (error.status === 404) return 'Employee not found or inaccessible.'
  return 'Could not load employee information.'
}

export function useEmployeeProfile(id) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    employeeDetails(id, signal, true).then(data => {
      if (!signal.aborted) setResult({ id, attempt, data })
    }).catch(error => {
      if (!signal.aborted) setResult({ id, attempt, error: failure(error), invalid: error.status === 400 })
    })
    return () => controller.abort()
  }, [id, attempt])
  if (result.id !== id || result.attempt !== attempt) return { loading: true }
  return { ...result, reload: () => setAttempt(value => value + 1) }
}

export function useEmployees(id) {
  const [filters, setFilters] = useState({ search: '' })
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({})
  const [catalog, setCatalog] = useState({})
  const branches = useBranches(undefined, false)
  useEffect(() => {
    function refresh(changedId) {
      if (changedId === null ? !!id : !id || id === changedId) {
        setPage(1)
        setAttempt(value => value + 1)
      }
    }
    readers.add(refresh)
    return () => readers.delete(refresh)
  }, [id])
  const current = result.filters === filters && result.id === id ? result : {}
  const pending = current.page !== page || current.attempt !== attempt

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    employeeDesignations(signal).then(names => {
      if (!signal.aborted) setCatalog({ names })
    }).catch(() => {
      if (!signal.aborted) setCatalog({ warning: 'Designation names unavailable.' })
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      try {
        const data = id === undefined ? await employeePage(filters, page, signal) : await employeeDetails(id, signal)
        if (signal.aborted) return
        setResult(previous => {
          const rows = page > 1 ? [...(previous.rows ?? []), ...data.rows] : data.rows
          return { id, filters, page, attempt, data, rows: rows && [...new Map(rows.map(row => [row.id, row])).values()] }
        })
      } catch (error) {
        if (!signal.aborted) setResult(previous => ({
          id, filters, page, attempt, error: failure(error), invalid: error.status === 400,
          data: id && previous.id === id && (!error.status || error.status >= 500) ? previous.data : undefined,
          rows: page > 1 && error.status !== 403 ? previous.rows : undefined,
        }))
      }
    }
    const timer = setTimeout(load, filters.search && page === 1 ? 300 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [filters, page, attempt, id])

  function reload(reset = false) {
    if (reset || !current.error || !current.rows) setPage(1)
    setAttempt(value => value + 1)
    branches.reload()
  }
  return {
    ...current, filters, reload: () => reload(), refresh: () => reload(true), branches: branches.rows ?? [], names: catalog.names,
    warning: [branches.error, catalog.warning, current.data?.warning].filter(Boolean).join(' '),
    error: pending ? null : current.error,
    loading: pending && !current.data && !current.rows,
    refreshing: pending && page === 1 && !!current.data, loadingMore: pending && page > 1,
    more: !pending && current.data?.next ? () => setPage(current.data.next) : undefined,
    update(changes) { setPage(1); setFilters(previous => ({ ...previous, ...changes })) },
  }
}
