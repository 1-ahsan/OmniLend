import { useEffect, useState } from 'react'
import { loadBranches } from './services/branchService'

const readers = new Set()

export function refreshBranches(id) {
  readers.forEach(refresh => refresh(id))
}

export function useBranches(id, includeManagers = true) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const current = result?.id === id ? result : null

  useEffect(() => {
    if (!includeManagers) return
    function refresh(changedId) {
      if (!id || id === changedId) setAttempt(value => value + 1)
    }
    readers.add(refresh)
    return () => readers.delete(refresh)
  }, [id, includeManagers])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    loadBranches(id, signal, includeManagers).then(data => {
      if (!signal.aborted) setResult({ id, attempt, ...data })
    }).catch(error => {
      if (signal.aborted) return
      let message = error.status === 403 ? error.message : 'Could not load branches. Try again.'
      if (error.status === 400) message = 'Invalid branch ID.'
      if (id && error.status === 404) message = 'Branch not found.'
      setResult({ id, attempt, error: message, invalid: error.status === 400 })
    })
    return () => controller.abort()
  }, [id, attempt, includeManagers])

  return {
    ...current,
    loading: !current || (!current.rows && current.attempt !== attempt),
    refreshing: !!current?.rows && current.attempt !== attempt,
    reload: () => setAttempt(value => value + 1),
  }
}
