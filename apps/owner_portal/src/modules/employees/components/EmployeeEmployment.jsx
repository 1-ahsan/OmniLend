import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Text } from 'react-native'
import { snapshot } from '../../auth/session'
import EmploymentActions from '../../managers/components/EmploymentActions'
import TemporaryCredentials from '../../managers/components/TemporaryCredentials'
import { validateSalary } from '../employeeFields'
import { changeEmployment, employmentRequest } from '../services/employment'
import { refreshEmployees } from '../useEmployees'
import RehireForm from './RehireForm'

const titles = {
  deactivate: 'Deactivate employment', reactivate: 'Reactivate employment',
  terminate: 'Terminate employment', rehire: 'Rehire employee',
}

function consequences(person, action, input, branches) {
  const operator = person.role === 'operator'
  if (action === 'rehire') {
    const branch = branches.find(row => row.id === input.branchId)
    const login = input.context === 'operator'
    return [
      'Start a new employment period. Previous records will be preserved.',
      branch.branch_name + ' · ' + input.selected.name, 'Salary · ' + input.salary,
      operator !== login && (login ? 'Change ordinary employee to data operator.' : 'Change data operator to ordinary employee and retire operator access.'),
      login && 'Create or restore operator access for ' + input.email.trim() + ' with a new temporary password. Previous credentials will no longer work.',
    ]
  }
  if (action === 'reactivate') return [
    'The current branch, designation and salary must meet policy requirements.',
    operator && 'Existing credentials are retained. A missing operator account may be provisioned. Locked accounts cannot be unlocked here.',
  ]
  return [
    action === 'terminate' ? 'Termination cancels any pending transfer. History is retained and returning requires rehire.' :
      'The branch assignment stays unchanged. Pending transfers remain scheduled and may fail.',
    operator && 'Operator access will be disabled and active sessions invalidated.',
  ]
}

export default function EmployeeEmployment({ person, state, busy, lock, unlock }) {
  const [error, setError] = useState('')
  const credentials = useRef(null)
  const request = useRef(null)
  const disabled = busy || state.refreshing || !!state.error
  useEffect(() => () => request.current?.abort(), [])

  function release() {
    request.current = null
    unlock()
  }

  function finish() {
    release()
    refreshEmployees(person.id)
  }

  function review(action, input, policy, onSaved) {
    if (disabled || request.current) return
    Keyboard.dismiss()
    let body
    try {
      body = employmentRequest(person, action, input)
      if (action === 'rehire') validateSalary(body.salary, policy)
    } catch (err) {
      setError(err.message)
      return
    }
    if (!lock()) return
    setError('')
    const session = snapshot().session
    const controller = new AbortController()
    request.current = controller
    const message = [person.name, ...consequences(person, action, input, state.branches), body.reason].filter(Boolean).join('\n\n')
    const changesLogin = action === 'rehire' && (input.context === 'operator') !== (person.role === 'operator')
    let submitted = false
    async function submit() {
      if (submitted || request.current !== controller || controller.signal.aborted || session !== snapshot().session) return
      submitted = true
      try {
        const saved = await changeEmployment(person, action, input, true, controller.signal)
        if (session !== snapshot().session || !credentials.current) return
        onSaved?.()
        if (saved.credentials) return credentials.current.show(saved.credentials)
        finish()
        Alert.alert('Employment updated', saved.missingPassword ? 'No usable temporary password was returned. Check the account before retrying.' : undefined)
      } catch (err) {
        if (session !== snapshot().session || controller.signal.aborted) return
        setError(err.message)
        finish()
      }
    }
    Alert.alert(titles[action] + '?', message, [
      { text: 'Cancel', style: 'cancel', onPress: release },
      { text: changesLogin ? 'Confirm account change and rehire' : titles[action],
        style: action === 'terminate' ? 'destructive' : 'default', onPress: submit },
    ], { cancelable: false })
  }

  return (
    <>
      {person.employment === 'terminated' ?
        <RehireForm person={person} branches={state.branches} disabled={disabled} review={review} /> :
        <EmploymentActions employee={person} disabled={disabled} onAction={(action, reason, onSaved) => review(action, { reason }, null, onSaved)} />}
      {busy && request.current && <ActivityIndicator accessibilityLabel="Updating employment" color="#0f766e" />}
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <TemporaryCredentials ref={credentials} recipient="operator" onDismiss={finish} />
    </>
  )
}
