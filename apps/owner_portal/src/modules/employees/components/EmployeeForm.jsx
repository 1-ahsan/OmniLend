import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { salaryRange } from '../../organizationPolicies/salaryPolicy'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, usePreventRemove } from 'expo-router'
import { Save } from 'lucide-react-native'
import DatePicker from '../../../components/DatePicker'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import BranchDropdown from './BranchDropdown'
import TemporaryCredentials from '../../managers/components/TemporaryCredentials'
import DesignationSelector from '../../designations/components/DesignationSelector'
import { branchAvailable } from '../../designations/designationEligibility'
import { getSalaryPolicy } from '../../designations/services/designationService'
import { useDesignationResource } from '../../designations/useDesignations'
import { employeeFields, employeeValues } from '../employeeFields'
import { saveEmployee } from '../services/employeeService'
import { refreshEmployees } from '../useEmployees'

export default function EmployeeForm({ person, branches }) {
  const initial = employeeValues(person)
  const draft = useFormDraft(['employee', person?.id ?? 'create'], { ...initial, context: 'employee', branchId: null, selected: null })
  const { values, set: setValues } = draft
  const [context, setContext] = draft.field('context')
  const [branchId, setBranch] = draft.field('branchId')
  const [selected, setSelected] = draft.field('selected')
  const [verifiedId, setVerified] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const request = useRef(null)
  const presentation = useRef(null)
  const policy = useDesignationResource(verifiedId, getSalaryPolicy, 'the salary policy')
  useOnReturn(() => {
    if (!person) branches.reload()
    if (verifiedId) policy.reload()
  })
  const activeBranch = branches?.rows?.some(row => row.id === branchId && branchAvailable(row))
  const operator = person ? person.role === 'operator' : context === 'operator'
  const dirty = !!branchId || !!selected || context === 'operator' || Object.keys(initial).some(key => values[key] !== initial[key])
  const ready = person ? dirty : activeBranch && !branches.refreshing && !!verifiedId && !!policy.data && !policy.refreshing
  const allowExit = usePreventRemove(!leaving && busy, ({ repeat }) => {
    if (!snapshot().session) repeat()
  })
  useEffect(() => () => request.current?.abort(), [])

  function finish() {
    setLeaving(true)
    allowExit()
    if (person && router.canGoBack()) router.back()
    else router.dismissTo('/employees')
  }

  function choose(set, value) {
    if (request.current) return
    setError('')
    setVerified(null)
    if (set === setContext) setSelected(null)
    set(value)
  }

  async function submit() {
    if (request.current || !ready) return
    Keyboard.dismiss()
    const session = snapshot().session
    request.current = new AbortController()
    setBusy(true)
    setError('')
    let saved
    try {
      saved = await saveEmployee(values, person, { context, branchId, selected, verifiedId }, request.current.signal)
    } catch (err) {
      if (session !== snapshot().session || request.current.signal.aborted) return
      request.current = null
      setBusy(false)
      setError(err.message)
      if (verifiedId) policy.reload()
      return
    }
    if (session !== snapshot().session || !presentation.current) return
    draft.clear()
    refreshEmployees(saved.id)
    if (saved.credentials) return presentation.current.show(saved.credentials)
    finish()
    if (!person && operator) Alert.alert('Operator created', 'No usable temporary password was returned. Do not create this operator again.')
    else Alert.alert(person ? 'Employee updated' : 'Employee created')
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16 }}>
        <View className="gap-5 rounded-2xl border border-slate-200 bg-white p-4">
          <DraftBar draft={draft} disabled={busy} onDiscard={() => { setVerified(null); setError('') }} />
          {!person && <>
            <View className="flex-row gap-2">
              {['employee', 'operator'].map(type => (
                <Pressable key={type} disabled={busy || type === context} accessibilityRole="radio"
                  accessibilityState={{ checked: type === context }} onPress={() => choose(setContext, type)}
                  className={context === type ? 'flex-1 rounded-xl bg-teal-700 p-3' : 'flex-1 rounded-xl bg-slate-100 p-3'}>
                  <Text className={context === type ? 'text-center font-semibold text-white' : 'text-center text-slate-800'}>
                    {type === 'operator' ? 'Data operator' : 'Ordinary employee'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <LoadFeedback state={branches} label="Loading branches" />
            <BranchDropdown choices={(branches.rows ?? []).filter(branchAvailable).map(row => ({ ...row, name: row.branch_name }))}
              selected={branchId} onSelect={id => { if (id !== branchId) choose(setBranch, id) }} label="Branch · Required" disabled={busy || branches.loading || branches.refreshing || !branches.rows} />
            {branchId && !branches.loading && !activeBranch && <Text role="alert">Choose an active branch to continue.</Text>}
            <DesignationSelector branchId={activeBranch ? branchId : null} context={context} selected={selected} disabled={busy}
              onSelect={item => { if (item.id !== selected?.id) choose(setSelected, item) }} onValidatedIdChange={setVerified} />
            <View className="flex-row flex-wrap gap-4">
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => router.push('/designations')}>
                <Text className="py-2 font-semibold text-teal-700">Manage designations</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => router.push('/organization-policies')}>
                <Text className="py-2 font-semibold text-teal-700">Organization policies</Text>
              </Pressable>
            </View>
          </>}
          {employeeFields(operator, !!person).map(({ key, label, required, keyboard, readOnly, placeholder }) => (
            <View key={key} className="gap-2">
              <Text className="font-semibold text-slate-800">{label} · {readOnly ? 'Read only' : required ? 'Required' : 'Optional'}</Text>
              {key === 'salary' && verifiedId && <>
                <LoadFeedback state={policy} label="Loading salary policy" />
                {policy.data && <Text>Permitted salary · {salaryRange(policy.data)}</Text>}
                {policy.data !== undefined && <Pressable disabled={busy || policy.refreshing} onPress={policy.reload}>
                  <Text className="py-2 font-semibold text-teal-700">Refresh salary policy</Text>
                </Pressable>}
              </>}
              {key === 'joiningDate' ? (
                <DatePicker label={label} value={values[key]} disabled={busy} required={!!person && !!initial.joiningDate}
                  onChange={value => { setError(''); setValues(previous => ({ ...previous, [key]: value })) }} />
              ) : (
                <TextInput accessibilityLabel={label} editable={!busy && !readOnly} value={values[key]}
                  onChangeText={value => { setError(''); setValues(previous => ({ ...previous, [key]: value })) }}
                  autoCapitalize={key === 'name' ? 'words' : 'none'} keyboardType={keyboard || 'default'} autoCorrect={false}
                  placeholder={placeholder} placeholderTextColor="#64748b"
                  className={readOnly ? 'rounded-xl bg-slate-100 p-3 text-base text-slate-600' :
                    'rounded-xl border border-slate-300 p-3 text-base text-slate-900'} />
              )}
            </View>
          ))}
          {!!error && <Text accessibilityRole="alert" className="text-base text-red-700">{error}</Text>}
          <Pressable accessibilityRole="button" disabled={busy || !ready} onPress={submit}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-4 disabled:opacity-50">
            {busy ? <ActivityIndicator color="white" /> : <Save size={18} color="white" />}
            <Text className="font-semibold text-white">{busy ? 'Saving…' : person ? 'Save changes' : 'Create employee'}</Text>
          </Pressable>
        </View>
      </ScrollView>
      <TemporaryCredentials ref={presentation} recipient="operator" onDismiss={finish} />
    </SafeAreaView>
  )
}
