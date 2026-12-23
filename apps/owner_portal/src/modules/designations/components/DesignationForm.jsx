import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, usePreventRemove } from 'expo-router'
import { Save } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import BranchSelector from '../../managers/components/BranchSelector'
import { normalizeName } from '../designationFields'
import { saveDesignation } from '../services/designationService'
import { refreshDesignations } from '../useDesignations'

export default function DesignationForm({ item, branch, branches }) {
  const draft = useFormDraft(['designation', item?.id ?? 'create'], { name: item?.name ?? '', branchSpecific: false, branchId: null })
  const [name, setName] = draft.field('name')
  const [branchSpecific, setBranchSpecific] = draft.field('branchSpecific')
  const [branchId, setBranchId] = draft.field('branchId')
  useOnReturn(() => branches?.reload())
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  const locked = useRef(false)
  const dirty = normalizeName(name) !== normalizeName(item?.name ?? '') || branchSpecific
  const choices = (branches?.rows ?? []).filter(row => row.status === 'active' && !row.deleted_at)
    .map(row => ({ id: row.id, name: row.branch_name, code: row.code, status: row.status }))

  const allowExit = usePreventRemove(!leaving && busy, ({ repeat }) => {
    if (!snapshot().session) repeat()
  })

  async function submit() {
    if (locked.current || (branchSpecific && branches?.refreshing) || (item && !dirty)) return
    Keyboard.dismiss()
    if (branchSpecific && !choices.some(choice => choice.id === branchId)) {
      setError('Select an active branch.')
      return
    }
    const session = snapshot().session
    if (!session) return
    locked.current = true
    setBusy(true)
    setError('')
    let saved
    try {
      saved = await saveDesignation({ name, branchSpecific, branchId }, item)
    } catch (err) {
      locked.current = false
      setBusy(false)
      if (session !== snapshot().session || err.status === 401) return
      if (err.status === 409) refreshDesignations(item?.id)
      if (err.status === 404 && branchSpecific) branches.reload()
      setError(err.message)
      return
    }
    if (session !== snapshot().session) return
    draft.clear()
    refreshDesignations(saved.id)
    setLeaving(true)
    allowExit()
    if (item && router.canGoBack()) router.back()
    else router.dismissTo('/designations')
    Alert.alert(item ? 'Designation renamed' : 'Designation created')
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16 }}>
        <View className="gap-4 rounded-2xl border border-slate-200 bg-white p-4">
          <DraftBar draft={draft} disabled={busy} onDiscard={() => setError('')} />
          {branchSpecific && branchId && !branches?.loading && !choices.some(row => row.id === branchId) && <Text role="alert">Select an active branch.</Text>}
          <Text className="font-semibold text-slate-800">Designation name · Required</Text>
          <TextInput accessibilityLabel="Designation name" editable={!busy} value={name} autoCorrect={false}
            onChangeText={value => { setName(value); setError('') }} placeholder="Enter designation name"
            placeholderTextColor="#64748b" className="rounded-xl border border-slate-300 p-3 text-base text-slate-900" />
          <Text className="text-slate-600">Use up to 100 characters. Custom designations grant no login access or RBAC permissions.</Text>
          {item ? <>
            <Text className="font-semibold text-slate-800">Scope · Read only</Text>
            <Text>{item.branch_id ? 'Branch-specific · ' + branch.name : 'Tenant-wide'}</Text>
            {branch.warning && <Text className="text-amber-800">{branch.warning}</Text>}
            {branch.error && <LoadFeedback state={branch} label="Loading branch" />}
          </> : <>
            <Text className="font-semibold text-slate-800">Scope</Text>
            <View className="flex-row flex-wrap gap-2">
              {[false, true].map(specific => (
                <Pressable key={String(specific)} accessibilityRole="radio" accessibilityState={{ checked: specific === branchSpecific }}
                  disabled={busy || specific === branchSpecific}
                  onPress={() => { setBranchSpecific(specific); setBranchId(null); setError('') }}
                  className={specific === branchSpecific ? 'rounded-xl bg-teal-700 p-3' : 'rounded-xl bg-slate-100 p-3'}>
                  <Text className={specific === branchSpecific ? 'font-semibold text-white' : 'text-slate-700'}>
                    {specific ? 'Branch-specific' : 'Tenant-wide'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text className="text-slate-600">Tenant-wide designations are available across all branches. Branch-specific designations apply only to the selected branch. Scope cannot be changed later.</Text>
            {branchSpecific && <>
              <LoadFeedback state={branches} label="Loading branches" />
              {branches.rows && <BranchSelector label="Branch · Required" choices={choices} disabled={busy}
                selected={branchId} onSelect={id => { setBranchId(id); setError('') }} />}
            </>}
          </>}
          {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
          <Pressable accessibilityRole="button" disabled={busy || (branchSpecific && branches?.refreshing) || (!!item && !dirty)} onPress={submit}
            className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-4 disabled:opacity-50">
            {busy ? <ActivityIndicator color="white" /> : <Save size={18} color="white" />}
            <Text className="font-semibold text-white">{busy ? 'Saving…' : item ? 'Save changes' : 'Create Designation'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
