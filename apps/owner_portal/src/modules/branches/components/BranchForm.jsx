import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { router, usePreventRemove } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Save } from 'lucide-react-native'
import DatePicker from '../../../components/DatePicker'
import { snapshot } from '../../auth/session'
import { fields, branchValues } from '../branchFields'
import { saveBranch } from '../services/branchService'
import { refreshBranches } from '../useBranches'

export default function BranchForm({ branch }) {
  const initial = branchValues(branch)
  const [values, setValues] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const submitting = useRef(false)
  const dirty = fields.some(({ key }) => values[key] !== initial[key])

  const allowExit = usePreventRemove(!leaving && (dirty || busy), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    if (submitting.current) return
    Alert.alert('Discard changes?', 'Your unsaved changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { setLeaving(true); repeat() } },
    ])
  })

  async function submit() {
    if (submitting.current) return
    Keyboard.dismiss()
    submitting.current = true
    setBusy(true)
    setError('')
    const session = snapshot().session
    try {
      const saved = await saveBranch(values, branch?.id)
      if (snapshot().session !== session) return
      setLeaving(true)
      allowExit()
      refreshBranches(saved.id)
      if (branch && router.canGoBack()) router.back()
      else router.replace({ pathname: '/branches/[id]', params: { id: saved.id } })
      Alert.alert(branch ? 'Branch updated' : 'Branch created', saved.branch_name)
    } catch (err) {
      submitting.current = false
      setBusy(false)
      if (err.status !== 401) setError(err.message)
    }
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16 }}>
        <View className="gap-5 rounded-2xl border border-slate-200 bg-white p-4">
          {fields.map(({ key, label, required, keyboard, placeholder }) => {
            const locked = !!branch && key === 'code'
            return (
              <View key={key} className="gap-2">
                <Text className="font-semibold text-slate-800">{label}
                  <Text className="font-normal text-slate-500"> · {locked ? 'Read only' : required ? 'Required' : 'Optional'}</Text>
                </Text>
                {key === 'openingDate' ? (
                  <DatePicker label={label} value={values[key]} disabled={busy}
                    onChange={value => { setValues(previous => ({ ...previous, [key]: value })); setError('') }} />
                ) : <TextInput accessibilityLabel={label} value={values[key]} editable={!busy && !locked}
                  autoCapitalize={key === 'code' ? 'none' : 'sentences'} autoCorrect={false}
                  keyboardType={keyboard || 'default'} placeholder={placeholder} placeholderTextColor="#64748b"
                  multiline={key === 'branchAddress'}
                  onChangeText={value => {
                    setValues(previous => ({ ...previous, [key]: value }))
                    setError('')
                  }}
                  className={locked ? 'rounded-xl bg-slate-100 px-3 py-3 text-base text-slate-600' :
                    'rounded-xl border border-slate-300 px-3 py-3 text-base text-slate-900'} />}
              </View>
            )
          })}
          {!!error && <Text accessibilityRole="alert" className="text-base text-red-700">{error}</Text>}
          <Pressable accessibilityRole="button" disabled={busy || (!!branch && !dirty)} onPress={submit}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-4 active:bg-teal-800 disabled:opacity-50">
            {busy ? <ActivityIndicator color="white" /> : <Save color="white" size={18} />}
            <Text className="text-base font-semibold text-white">{busy ? 'Saving…' : branch ? 'Save changes' : 'Create Branch'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
