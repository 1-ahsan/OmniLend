import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { validId } from '../../branches/services/branchService'
import { getSalaryPolicy } from '../../designations/services/designationService'
import { refreshResource, useDesignationResource } from '../../designations/useDesignations'
import { canViewSalaryHistory } from '../services/salaryHistory'
import { Choice } from '../../organizationPolicies/components/PolicyChoices'
import { adjustSalary, adjustmentError, canAdjust, salaryChange } from '../services/salaryAdjustment'

function loadPolicy(key, signal) {
  return getSalaryPolicy(key.split(':')[0], signal)
}

export default function Compensation({ person, designation, branch, state, busy, lock, unlock }) {
  const [editing, setEditing] = useState(false)
  const editor = useFormDraft(['adjustment', person.id], {
    salary: '', reason: '',
  })
  const [salary, setSalary] = editor.field('salary')
  const [reason, setReason] = editor.field('reason')
  const [error, setError] = useState('')
  const pending = useRef(false)
  const eligible = canAdjust(snapshot().session, person)
  const resource = useDesignationResource(editing && eligible ? person.designationId + ':' + state.attempt : null,
    loadPolicy, 'salary adjustment requirements')
  useOnReturn(() => { if (editing) resource.reload() })
  const policy = resource.data
  const unavailable = !!busy || state.refreshing || !!state.error || !eligible
  const disabled = unavailable || resource.refreshing || !policy
  function close() {
    if (pending.current) return
    setEditing(false)
    setError('')
  }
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
          editor.clear()
          setEditing(false)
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
  return <View className="gap-3">
    <Text>Current salary · {person.salary ?? 'Unavailable'}</Text>
    <Text>Bonus · {person.bonus ?? 'Unavailable'}</Text>
    {!editing && validId(person.id) && canViewSalaryHistory(snapshot().session) &&
      <Choice label="Salary History" disabled={!!busy} onPress={() => router.push({
        pathname: '/employees/salary-history', params: { id: person.id },
      })} />}
    {!editing && eligible && <Choice label="Adjust Salary" selected disabled={unavailable} onPress={() => {
      resource.reload()
      setEditing(true)
    }} />}
    {editing && <>
      <DraftBar draft={editor} disabled={!!busy} onDiscard={close} />
      <LoadFeedback state={resource} label="Checking salary adjustment requirements" />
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
