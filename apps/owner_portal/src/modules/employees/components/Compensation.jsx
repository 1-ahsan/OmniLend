import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput, View } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { validId } from '../../branches/services/branchService'
import { getSalaryPolicy } from '../../designations/services/designationService'
import { refreshResource, useDesignationResource } from '../../designations/useDesignations'
import { canViewSalaryHistory } from '../services/salaryHistory'
import { Choice } from '../../organizationPolicies/components/PolicyChoices'
import { applicability, isMoney, outsideRange, salaryRange } from '../../organizationPolicies/salaryPolicy'
import { adjustSalary, adjustmentError, canAdjust, salaryChange } from '../services/salaryAdjustment'

function loadPolicy(key, signal) {
  return getSalaryPolicy(key.split(':')[0], signal)
}

export default function Compensation({ person, designation, branch, state, busy, lock, unlock }) {
  const [editing, setEditing] = useState(false)
  const [salary, setSalary] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const pending = useRef(false)
  const resolved = validId(person.designationId)
  const resource = useDesignationResource(resolved ? person.designationId + ':' + state.attempt : null,
    loadPolicy, 'the applicable salary policy')
  const policy = resource.data
  const eligible = canAdjust(snapshot().session, person)
  const disabled = !!busy || state.refreshing || !!state.error || resource.refreshing || !policy || !eligible
  const dirty = !!(salary || reason)
  function clear() {
    setEditing(false)
    setSalary('')
    setReason('')
    setError('')
  }
  function close(repeat) {
    if (pending.current) return
    if (!dirty) return clear()
    Alert.alert('Discard salary adjustment?', 'Your proposed salary and reason will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { clear(); repeat?.() } },
    ])
  }
  usePreventRemove(editing && dirty, ({ repeat }) => {
    if (!snapshot().session) return repeat()
    close(repeat)
  })
  function release() {
    pending.current = false
    unlock()
  }
  function review() {
    if (disabled || pending.current) return
    Keyboard.dismiss()
    let draft
    try {
      draft = salaryChange(person, policy, salary, reason)
    } catch (err) {
      return setError(err.message)
    }
    if (!lock()) return
    const session = snapshot().session
    pending.current = true
    setError('')
    Alert.alert('Confirm salary adjustment', [
      person.name, designation + ' · ' + branch, 'Current salary · ' + person.salary,
      'Proposed salary · ' + salary, draft.change, 'Reason · ' + draft.body.reason,
      'This changes the salary immediately. The bonus stays unchanged.',
    ].join('\n'), [
      { text: 'Edit', style: 'cancel', onPress: release },
      { text: 'Adjust salary', onPress: async () => {
        if (pending.current !== true) return
        if (session !== snapshot().session) return release()
        pending.current = 'saving'
        try {
          const saved = await adjustSalary(person, policy, salary, reason)
          if (session !== snapshot().session) return
          clear()
          refreshResource('salary-history:' + person.id)
          state.reload()
          Alert.alert('Salary adjusted', person.name + ' · ' + saved.salary)
        } catch (err) {
          if (session !== snapshot().session) return
          setError(adjustmentError(err))
          if (![400, 403].includes(err.status)) state.reload()
        } finally {
          release()
        }
      } },
    ], { cancelable: false })
  }
  const known = policy && isMoney(person.salary) && !state.error && !state.refreshing && !resource.refreshing
  return <View className="gap-3">
    <Text>Current salary · {person.salary ?? 'Unavailable'}</Text>
    <Text>Bonus · {person.bonus ?? 'Unavailable'} · Read-only</Text>
    {!editing && validId(person.id) && canViewSalaryHistory(snapshot().session) &&
      <Choice label="Salary History" disabled={!!busy} onPress={() => router.push({
        pathname: '/employees/salary-history', params: { id: person.id },
      })} />}
    {resolved ? <LoadFeedback state={resource} label="Loading salary policy" /> :
      <Text>Resolve the designation before adjusting salary.</Text>}
    {policy && <>
      <Text>Salary policy · {applicability(person.designationId, policy)}</Text>
      <Text>Permitted range · {salaryRange(policy)}</Text>
    </>}
    {!known ? <Text>Salary compliance unavailable</Text> : outsideRange(person.salary, policy) ?
      <Text className="font-semibold text-amber-800">Current salary is {Number(person.salary) < Number(policy.min_salary) ?
        'below the policy minimum' : 'above the policy maximum'}. An adjustment is required to meet this range.</Text> :
      <Text className="font-semibold text-teal-800">Salary meets the applicable policy</Text>}
    {person.employment === 'terminated' && <Text>Salary adjustments are unavailable for terminated employees.</Text>}
    {!editing && eligible && <Choice label="Adjust Salary" selected disabled={disabled} onPress={() => setEditing(true)} />}
    {editing && <>
      <Text className="font-semibold">{person.name} · {designation}</Text>
      <Text>Branch · {branch}</Text>
      <Text>Proposed salary</Text>
      <TextInput accessibilityLabel="Proposed salary" keyboardType="decimal-pad" editable={!busy} value={salary}
        onChangeText={value => { setSalary(value); setError('') }} className="rounded-xl border border-slate-300 p-3 text-base" />
      <Text>Adjustment reason · Required · {reason.length}/1000</Text>
      <TextInput accessibilityLabel="Adjustment reason" multiline editable={!busy} value={reason}
        onChangeText={value => { setReason(value); setError('') }} className="min-h-24 rounded-xl border border-slate-300 p-3 text-base" />
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <Choice label="Review adjustment" selected disabled={disabled} onPress={review} />
      <Choice label="Cancel adjustment" disabled={!!busy} onPress={() => close()} />
    </>}
  </View>
}
