import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { salaryRange } from '../../organizationPolicies/salaryPolicy'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, Text, TextInput, View } from 'react-native'
import { BadgeCheck } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import DesignationSelector from '../../designations/components/DesignationSelector'
import { getSalaryPolicy } from '../../designations/services/designationService'
import { useDesignationResource } from '../../designations/useDesignations'
import TemporaryCredentials from '../../managers/components/TemporaryCredentials'
import { refreshEmployees } from '../useEmployees'
import { canChangeDesignation, changeEmployeeDesignation, designationRequest, needsAdjustment } from '../services/designationChange'

function Input({ label, value, onChangeText, keyboardType, disabled }) {
  return (
    <View className="gap-1">
      <Text className="font-medium text-slate-800">{label}</Text>
      <TextInput accessibilityLabel={label} editable={!disabled} value={value} onChangeText={onChangeText}
        autoCapitalize="none" keyboardType={keyboardType} autoCorrect={false}
        className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />
    </View>
  )
}

export default function DesignationManagement({ person, current, busy, lock, unlock, refreshing }) {
  const legacy = person.designationId === null
  const title = legacy ? 'Resolve legacy designation' : 'Change designation'
  const [open, setOpen] = useState(false)
  const editor = useFormDraft(['employee-designation', person.id, person.designationId], {
    context: 'employee', selected: null, salary: '', reason: '', email: person.email ?? '',
  })
  const [context, setContext] = editor.field('context')
  const [selected, setSelected] = editor.field('selected')
  const [verifiedId, setVerified] = useState(null)
  const [salary, setSalary] = editor.field('salary')
  const [reason, setReason] = editor.field('reason')
  const [email, setEmail] = editor.field('email')
  const [error, setError] = useState('')
  const policy = useDesignationResource(verifiedId, getSalaryPolicy, 'the salary policy')
  useOnReturn(() => { if (verifiedId) policy.reload() })
  const request = useRef(null)
  const credentials = useRef(null)
  const operator = context === 'operator'
  const entering = operator && person.role !== 'operator'
  const adjustment = needsAdjustment(person, policy.data)
  const ready = verifiedId && !refreshing && !policy.loading && !policy.refreshing && (legacy || policy.data)
  const impact = entering ? person.employment === 'active'
    ? 'An operator login will be created or restored. Share the temporary password privately.'
    : 'Operator classification will be recorded without provisioning a login or changing employment.'
    : !operator && person.role === 'operator'
      ? 'Operator access will be retired and existing sessions invalidated.'
      : 'Login classification will stay the same.'
  useEffect(() => () => request.current?.abort(), [])

  function reset() {
    setVerified(null)
    setError('')
    setOpen(false)
  }

  function release() {
    request.current = null
    unlock()
  }

  function finish() {
    reset()
    release()
    refreshEmployees(person.id)
  }

  function confirm() {
    if (request.current || !ready) return
    Keyboard.dismiss()
    const choice = { context, selected, verifiedId, salary, email, reason }
    let body
    try {
      body = designationRequest(person, choice, policy.data).body
    } catch (err) {
      setError(err.message)
      return
    }
    if (!lock()) return
    const session = snapshot().session
    const controller = new AbortController()
    request.current = controller
    setError('')
    const summary = [current + ' → ' + selected.name, 'Branch stays unchanged.', impact, body.email,
      body.salary ? 'Salary: ' + person.salary + ' → ' + body.salary : 'Salary stays unchanged.', body.reason]
    let submitted = false
    async function submit() {
      if (submitted || request.current !== controller || controller.signal.aborted || session !== snapshot().session) return
      submitted = true
      try {
        const saved = await changeEmployeeDesignation(person, choice, policy.data, true, controller.signal)
        if (session !== snapshot().session || !credentials.current) return
        editor.clear()
        if (saved.credentials) return credentials.current.show(saved.credentials)
        finish()
        Alert.alert(legacy ? 'Designation resolved' : 'Designation changed', saved.provision ?
          'No usable password was returned. Check the account before taking further action.' : undefined)
      } catch (err) {
        if (controller.signal.aborted || session !== snapshot().session) return
        release()
        setError(err.message)
        policy.reload()
      }
    }
    Alert.alert(title + '?', summary.filter(Boolean).join('\n\n'), [
      { text: 'Cancel', style: 'cancel', onPress: release },
      { text: 'Confirm', style: person.role === 'operator' && !operator ? 'destructive' : 'default', onPress: submit },
    ], { cancelable: false })
  }

  return (
    <View className="gap-3">
      <Text>Current · {current}</Text>
      {!canChangeDesignation(person) ? <Text>Designation management requires an assigned branch and active employment for resolved records.</Text> :
        !open ? <Pressable accessibilityRole="button" disabled={refreshing} onPress={() => setOpen(true)}
          className="flex-row items-center gap-2 py-2">
          <BadgeCheck size={18} color="#0f766e" /><Text className="font-semibold text-teal-700">{title}</Text>
        </Pressable> : <>
          <DraftBar draft={editor} disabled={busy} onDiscard={reset} />
          {legacy && <Text className="text-amber-800">Resolution preserves salary, branch and employment status. A salary policy violation may remain.</Text>}
          <Text className="font-semibold">Destination classification</Text>
          {(person.role !== 'operator' || legacy) && <View className="flex-row gap-2">
            {['employee', 'operator'].map(type => (
              <Pressable key={type} accessibilityRole="radio" accessibilityState={{ checked: type === context }}
                disabled={busy || type === context} onPress={() => { setContext(type); setSelected(null); setVerified(null); setError('') }}
                className={type === context ? 'flex-1 rounded-xl bg-teal-700 p-3' : 'flex-1 rounded-xl bg-slate-100 p-3'}>
                <Text className={type === context ? 'text-center text-white' : 'text-center text-slate-800'}>
                  {type === 'operator' ? 'Data operator' : 'Ordinary employee'}
                </Text>
              </Pressable>
            ))}
          </View>}
          <Text className="text-slate-700">{impact}</Text>
          <DesignationSelector context={context} branchId={person.branchId} excludeId={person.designationId}
            selected={selected} disabled={busy} onValidatedIdChange={setVerified}
            onSelect={item => { if (item.id !== selected?.id) { setSelected(item); setVerified(null); setError('') } }} />
          {verifiedId && <>
            <LoadFeedback state={{ ...policy, invalid: busy }} label="Loading destination salary policy" />
            {policy.data && <Text>Permitted salary · {salaryRange(policy.data)}</Text>}
            {policy.data !== undefined && <Pressable disabled={busy || policy.refreshing} onPress={policy.reload}>
              <Text className="py-2 font-semibold text-teal-700">Refresh salary policy</Text>
            </Pressable>}
            {entering && <Input label="Login email" value={email} onChangeText={setEmail} keyboardType="email-address" disabled={busy} />}
            {adjustment && <Input label="Required salary adjustment" value={salary} onChangeText={setSalary} keyboardType="decimal-pad" disabled={busy} />}
            <Input label={adjustment ? 'Reason · Required' : 'Reason · Optional'} value={reason} onChangeText={setReason} disabled={busy} />
          </>}
          {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
          <Pressable accessibilityRole="button" disabled={busy || !ready} onPress={confirm}
            className="items-center rounded-xl bg-teal-700 p-3 disabled:opacity-50">
            {busy && request.current ? <ActivityIndicator color="white" /> : <Text className="font-semibold text-white">Review change</Text>}
          </Pressable>
          <Pressable disabled={busy} onPress={reset}><Text className="py-2 text-center text-slate-700">Cancel</Text></Pressable>
        </>}
      <TemporaryCredentials ref={credentials} recipient="operator" onDismiss={finish} />
    </View>
  )
}
