import { DraftBar, useFormDraft } from '../../../drafts/useFormDraft'
import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Save } from 'lucide-react-native'
import DatePicker from '../../../components/DatePicker'
import { snapshot } from '../../auth/session'
import { fields, branchValues, branchChanges, fieldChanged, fieldError } from '../branchFields'
import { saveBranch } from '../services/branchService'
import { refreshBranches } from '../useBranches'

export default function BranchForm({ branch }) {
  const initial = branchValues(branch)
  const draft = useFormDraft(['branch', branch?.id ?? 'create'], initial)
  const { values, set: setValues } = draft
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const submitting = useRef(false)
  const changes = branch ? branchChanges(values, initial) : values
  const dirty = branch ? Object.keys(changes).length > 0 : Object.values(values).some(value => value.trim())
  const scroll = useRef(null)
  const offsets = useRef({})

  const allowExit = usePreventRemove(!leaving && busy, ({ repeat }) => {
    if (!snapshot().session) repeat()
  })

  async function submit() {
    if (submitting.current) return
    Keyboard.dismiss()
    if (branch && !dirty) {
      Alert.alert('No changes', 'Change at least one field before saving.')
      return
    }
    submitting.current = true
    setBusy(true)
    setErrors({})
    const session = snapshot().session
    try {
      const saved = await saveBranch(changes, branch?.id)
      if (snapshot().session !== session) return
      draft.clear()
      setLeaving(true)
      allowExit()
      refreshBranches(saved.id)
      if (branch && router.canGoBack()) router.back()
      else router.replace({ pathname: '/branches/[id]', params: { id: saved.id } })
      Alert.alert(branch ? 'Branch updated' : 'Branch created', saved.branch_name)
    } catch (err) {
      submitting.current = false
      setBusy(false)
      if (err.status === 401 || snapshot().session !== session) return
      if (err.fieldErrors) {
        setErrors(err.fieldErrors)
        const first = Object.keys(err.fieldErrors)[0]
        scroll.current?.scrollTo({ y: offsets.current[first] ?? 0, animated: true })
      } else {
        Alert.alert(branch ? 'Could not update branch' : 'Could not create branch',
          err.message || 'Check your connection and try again.')
      }
    }
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16 }}>
        <View className="gap-5 rounded-2xl border border-slate-200 bg-white p-4">
          <DraftBar draft={draft} disabled={busy} onDiscard={() => setErrors({})} />
          {fields.map(field => {
            const { key, label, required, keyboard } = field
            const locked = !!branch && key === 'code'
            const update = value => {
              setValues(previous => ({ ...previous, [key]: value }))
              if (errors[key]) {
                const reverted = branch && !fieldChanged(value, initial[key])
                setErrors(previous => ({ ...previous, [key]: reverted ? '' : fieldError(field, value) }))
              }
            }
            return (
              <View key={key} className="gap-2" onLayout={event => { offsets.current[key] = event.nativeEvent.layout.y }}>
                <Text className="font-semibold text-slate-800">{label}
                  {required && !locked ? <Text className="text-red-700"> *</Text> :
                    <Text className="font-normal text-slate-500"> · {locked ? 'Read only' : 'Optional'}</Text>}
                </Text>
                {key === 'openingDate' ? (
                  <DatePicker label={label} value={values[key]} disabled={busy} onChange={update} />
                ) : (
                  <TextInput accessibilityLabel={label} value={values[key]} editable={!busy && !locked}
                    autoCapitalize={key === 'code' ? 'none' : 'sentences'} autoCorrect={false}
                    keyboardType={keyboard || 'default'}
                    multiline={key === 'branchAddress'} onChangeText={update}
                    className={locked ? 'rounded-xl bg-slate-100 px-3 py-3 text-base text-slate-600' :
                      'rounded-xl border border-slate-300 px-3 py-3 text-base text-slate-900'} />
                )}
                {!!errors[key] && <Text accessibilityRole="alert" className="text-sm text-red-700">{errors[key]}</Text>}
              </View>
            )
          })}
          <Pressable accessibilityRole="button" disabled={busy} onPress={submit}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-4 active:bg-teal-800 disabled:opacity-50">
            {busy ? <ActivityIndicator color="white" /> : <Save color="white" size={18} />}
            <Text className="text-base font-semibold text-white">{busy ? 'Saving…' : branch ? 'Save changes' : 'Create Branch'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
