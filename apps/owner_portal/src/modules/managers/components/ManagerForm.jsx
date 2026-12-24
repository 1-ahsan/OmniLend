import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, usePreventRemove } from 'expo-router'
import { Check, Save } from 'lucide-react-native'
import DatePicker from '../../../components/DatePicker'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { refreshBranches } from '../../branches/useBranches'
import { fields, managerValues } from '../managerFields'
import { saveManager } from '../services/managerService'
import { refreshManagers } from '../useManagers'
import TemporaryCredentials from './TemporaryCredentials'

function Assignment({ state, selected, select, disabled }) {
  const active = state.rows?.filter(row => row.status === 'active' && !row.deleted_at) ?? []
  return (
    <View className="gap-2">
      <Text className="font-semibold text-slate-800">Initial branch · Optional</Text>
      <LoadFeedback state={state} label="Loading active branches" />
      {[{ id: null, branch_name: 'Unassigned' }, ...active].map(row => (
        <Pressable key={row.id ?? 'none'} accessibilityRole="radio" accessibilityState={{ checked: selected === row.id }}
          disabled={disabled} onPress={() => select(row.id)}
          className="flex-row items-center rounded-xl border border-slate-200 px-4 py-3">
          <Text className="flex-1 text-base text-slate-800">{row.branch_name}</Text>
          {selected === row.id && <Check color="#0f766e" size={20} />}
        </Pressable>
      ))}
    </View>
  )
}

export default function ManagerForm({ manager, branchState }) {
  const initial = managerValues(manager)
  const draft = useFormDraft(['manager', manager?.id ?? 'create'], initial)
  const { values, set: setValues } = draft
  useOnReturn(() => branchState?.reload())
  const unavailable = !!values.branchId && !branchState?.rows?.some(row =>
    row.id === values.branchId && row.status === 'active' && !row.deleted_at)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const locked = useRef(false)
  const presentation = useRef(null)
  const dirty = Object.keys(initial).some(key => values[key] !== initial[key])
  const allowExit = usePreventRemove(!leaving && busy, ({ repeat }) => {
    if (!snapshot().session) repeat()
  })

  function finish() {
    setLeaving(true)
    allowExit()
    if (manager && router.canGoBack()) router.back()
    else router.dismissTo('/managers')
  }

  function change(key, value) {
    setError('')
    setValues(previous => ({ ...previous, [key]: value }))
  }

  async function submit() {
    if (locked.current || unavailable || branchState?.refreshing) return
    Keyboard.dismiss()
    const session = snapshot().session
    locked.current = true
    setBusy(true)
    setError('')
    let saved
    try {
      saved = await saveManager(values, manager)
    } catch (err) {
      locked.current = false
      setBusy(false)
      if (err.status !== 401) setError(err.message)
      return
    }
    if (session !== snapshot().session || !presentation.current) return
    draft.clear()
    refreshManagers(saved.id)
    if (saved.branchId) refreshBranches(saved.branchId)
    if (manager) {
      finish()
      Alert.alert('Manager updated')
    } else if (saved.credentials.temporaryPassword && Date.parse(saved.credentials.temporaryPasswordExpiresAt) > Date.now()) {
      presentation.current.show(saved.credentials)
    } else {
      finish()
      Alert.alert('Manager created', 'No usable temporary password was returned. Do not create this manager again.')
    }
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16 }}>
        <View className="gap-5 rounded-2xl border border-slate-200 bg-white p-4">
          <DraftBar draft={draft} disabled={busy} onDiscard={() => setError('')} />
          {fields.map(({ key, label, required, keyboard, placeholder }) => {
            if (manager && (key === 'salary' || key === 'bonus')) return null
            const readOnly = !!manager && key === 'email'
            return (
              <View key={key} className="gap-2">
                <Text className="font-semibold text-slate-800">{label}
                  <Text className="font-normal text-slate-500"> · {readOnly ? 'Read only' : required ? 'Required' : 'Optional'}</Text>
                </Text>
                {key === 'joiningDate' ? (
                  <DatePicker label={label} value={values[key]} disabled={busy} required={!!manager && !!initial.joiningDate}
                    onChange={value => change(key, value)} />
                ) : (
                  <TextInput accessibilityLabel={label} editable={!readOnly && !busy} value={values[key]}
                    onChangeText={value => change(key, value)} autoCapitalize={key === 'name' ? 'words' : 'none'}
                    autoCorrect={false} keyboardType={keyboard || 'default'} placeholder={placeholder} placeholderTextColor="#64748b"
                    className={readOnly ? 'rounded-xl bg-slate-100 p-3 text-base text-slate-600' :
                      'rounded-xl border border-slate-300 p-3 text-base text-slate-900'} />
                )}
              </View>
            )
          })}
          {!manager && <>
            <Text className="text-slate-600">Blank amounts default to zero. The system range applies unless a manager or tenant range is configured.</Text>
            {unavailable && !branchState.loading && <Text role="alert">Select an active branch or leave the manager unassigned.</Text>}
            <Assignment state={branchState} selected={values.branchId} disabled={busy} select={id => change('branchId', id)} />
          </>}
          {!!error && <Text accessibilityRole="alert" className="text-base text-red-700">{error}</Text>}
          <Pressable accessibilityRole="button" disabled={busy || unavailable || branchState?.refreshing || (!!manager && !dirty)} onPress={submit}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-4 active:bg-teal-800 disabled:opacity-50">
            {busy ? <ActivityIndicator color="white" /> : <Save size={18} color="white" />}
            <Text className="font-semibold text-white">{busy ? 'Saving…' : manager ? 'Save changes' : 'Create Manager'}</Text>
          </Pressable>
        </View>
      </ScrollView>
      <TemporaryCredentials ref={presentation} onDismiss={finish} />
    </SafeAreaView>
  )
}
