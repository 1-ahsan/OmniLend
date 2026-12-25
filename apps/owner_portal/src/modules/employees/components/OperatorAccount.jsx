import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Text } from 'react-native'
import { snapshot } from '../../auth/session'
import { eligibleDesignation } from '../../designations/designationEligibility'
import AccountActions from '../../managers/components/AccountActions'
import TemporaryCredentials from '../../managers/components/TemporaryCredentials'
import { canResetOperator, resetOperatorPassword } from '../services/operatorAccount'
import { refreshEmployees } from '../useEmployees'

export default function OperatorAccount({ person, state, busy, lock, unlock }) {
  const [error, setError] = useState('')
  const request = useRef(null)
  const presentation = useRef(null)
  const branch = state.branches.find(item => item.id === person.branchId)
  const eligible = canResetOperator(person) && eligibleDesignation(state.names?.get(person.designationId), branch, 'operator')
  const disabled = busy || state.refreshing || !!state.error
  useEffect(() => () => request.current?.controller.abort(), [])

  function begin() {
    if (disabled || !eligible || !lock()) return false
    setError('')
    request.current = { controller: new AbortController(), session: snapshot().session }
    return true
  }

  function release() {
    request.current = null
    unlock()
  }

  function finish() {
    release()
    refreshEmployees(person.id)
  }

  async function reset() {
    const pending = request.current
    if (!pending || pending.submitted || pending.session !== snapshot().session || pending.controller.signal.aborted) return
    pending.submitted = true
    try {
      const credentials = await resetOperatorPassword(person, pending.controller.signal)
      if (pending.session === snapshot().session) presentation.current?.show(credentials)
    } catch (err) {
      if (pending.controller.signal.aborted || pending.session !== snapshot().session) return
      setError(err.message)
      finish()
    }
  }

  return (
    <>
      <AccountActions operator={person} eligible={eligible} disabled={disabled} onBegin={begin} onCancel={release} onAction={reset} />
      {busy && request.current && <ActivityIndicator accessibilityLabel="Resetting password" color="#0f766e" />}
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <TemporaryCredentials ref={presentation} recipient="operator" onDismiss={finish} />
    </>
  )
}
