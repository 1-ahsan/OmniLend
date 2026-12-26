import { rememberDirectory } from '../dashboard/directoryCounts'
import { Alert, AppState } from 'react-native'
import { refreshBranches } from '../branches/useBranches'
import { useEffect, useRef, useState } from 'react'
import { usePreventRemove } from 'expo-router'
import { snapshot } from '../auth/session'
import { changeAssignment, changeManagerLifecycle, loadManagers } from './services/managerService'

const readers = new Set()

export function refreshManagers(id) {
  readers.forEach(refresh => refresh(id))
}

export function useManagers(id, editing = false) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const current = result?.id === id ? result : null

  useEffect(() => {
    if (editing) return
    function refresh(changedId) {
      if (changedId === null ? !!id : !id || id === changedId) setAttempt(value => value + 1)
    }
    readers.add(refresh)
    return () => readers.delete(refresh)
  }, [id, editing])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const session = snapshot().session
    loadManagers(id, signal, editing).then(data => {
      if (!signal.aborted) {
        if (!id) rememberDirectory(session, 'managers', data.rows)
        setResult({ id, attempt, ...data })
      }
    }).catch(error => {
      if (!signal.aborted && !id) rememberDirectory(session, 'managers', null)
      if (!signal.aborted) setResult({ id, attempt, error: error.message, invalid: error.status === 400 })
    })
    return () => controller.abort()
  }, [id, attempt, editing])

  return {
    ...current,
    loading: !current || (!current.rows && current.attempt !== attempt),
    refreshing: !!current?.rows && current.attempt !== attempt,
    reload: () => setAttempt(value => value + 1),
  }
}

export function usePendingTransfer(id, pending, refreshing, refreshDetails = refreshManagers) {
  useEffect(() => {
    if (!pending || refreshing) return
    const due = Date.parse(pending.effectiveAt)
    if (!Number.isFinite(due)) return
    function refresh() {
      if (Date.now() < due || AppState.currentState === 'background') return
      refreshDetails(id)
      refreshBranches(pending.sourceId)
      refreshBranches(pending.destinationId)
    }
    const delay = due - Date.now()
    const timer = setTimeout(refresh, delay > 0 ? delay + 500 : 30000)
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh()
    })
    return () => {
      clearTimeout(timer)
      subscription.remove()
    }
  }, [id, pending, refreshing, refreshDetails])
}

const success = {
  deactivate: 'Employment deactivated', reactivate: 'Employment reactivated', terminate: 'Employment terminated',
  assign: 'Branch assigned', schedule: 'Transfer scheduled', cancel: 'Transfer cancelled',
}

export function useManagerActions(manager, state) {
  const [busy, setBusy] = useState(null)
  const locked = useRef(false)
  const presentation = useRef(null)
  const disabled = !!busy || state.refreshing
  usePreventRemove(!!busy, ({ repeat }) => {
    if (!snapshot().session) repeat()
  })

  function release() {
    locked.current = false
    setBusy(null)
  }

  async function run(action, request, destinationId) {
    const session = snapshot().session
    if (!session || disabled || locked.current || !manager) return false
    locked.current = true
    setBusy(action)
    let presenting = false
    try {
      const credentials = await request()
      if (session !== snapshot().session) return false
      refreshManagers(manager.id)
      const pending = state.transfers?.find(item => item.status === 'pending')
      for (const id of new Set([manager.branchId, pending?.destinationId, destinationId])) {
        if (id) refreshBranches(id)
      }
      if (credentials && presentation.current) {
        presentation.current.show(credentials)
        presenting = true
      } else if (!credentials) Alert.alert(success[action])
      return true
    } catch (error) {
      if (session === snapshot().session && error.status !== 401) {
        if (error.refresh) refreshManagers(manager.id)
        Alert.alert('Manager action', error.message)
      }
      return false
    } finally {
      if (!presenting) release()
    }
  }

  return {
    busy, disabled, presentation, release,
    lockSalary() {
      if (disabled || locked.current) return false
      locked.current = true
      setBusy('salary')
      return true
    },
    lifecycle: (action, reason) => run(action, () => changeManagerLifecycle(manager.id, action, reason)),
    assign: (action, target, reason) => run(action, () => changeAssignment(manager.id, action, target, reason),
      action === 'cancel' ? null : target),
  }
}
