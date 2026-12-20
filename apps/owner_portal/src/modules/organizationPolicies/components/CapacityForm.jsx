import { useRef, useState } from 'react'
import { Alert, Keyboard, ScrollView, Text, TextInput, View } from 'react-native'
import { usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import BranchSelector from '../../managers/components/BranchSelector'
import { capacityPayload, capacityValue, ownsCapacity, remainingCapacity } from '../managerCapacity'
import { capacityError, capacityPreview, effectiveCapacity, saveCapacity } from '../services/managerCapacityService'
import { Choice } from './PolicyChoices'

export default function CapacityForm({ initialScope, row, catalog, close }) {
  const [scope, setScope] = useState(initialScope)
  const initial = row ? String(row.max_active_managers) : ''
  const [value, setValue] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(null)
  const specific = scope !== 'default'
  const branches = (catalog.data ?? []).filter(item => item.status === 'active' && !item.deleted)
  const branch = branches.find(item => item.id === scope)
  const target = specific ? branch?.name ?? scope : 'Organization-wide default'
  const effective = useDesignationResource(scope, effectiveCapacity, 'current manager capacity')
  const usage = useDesignationResource(effective.data ? scope : null, capacityPreview, 'current manager usage')
  const current = effective.data?.policy
  const proposed = capacityValue(value)
  const exceeded = usage.data?.some(item => item.active > proposed)
  const conflict = row ? current && (current.id !== row.id || current.effective_to !== null)
    : ownsCapacity(scope, effective.data)
  const dirty = value !== initial || scope !== initialScope
  const blocked = busy || !current || effective.refreshing || usage.loading || usage.refreshing || conflict ||
    (specific && !branch) || exceeded

  function cancel() {
    if (lock.current) return
    if (!dirty) return close()
    Alert.alert('Discard changes?', 'Your unsaved capacity changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => close() },
    ])
  }
  usePreventRemove(true, ({ repeat }) => {
    if (!snapshot().session) return repeat()
    cancel()
  })

  function select(next) {
    setScope(next)
    setError('')
  }

  function unlock() {
    lock.current = null
    setBusy(false)
  }

  function review() {
    if (lock.current || blocked) return
    Keyboard.dismiss()
    try {
      capacityPayload(scope, value, row)
    } catch (err) {
      setError(err.message)
      return
    }
    const session = snapshot().session
    lock.current = 'review'
    setBusy(true)
    setError('')
    const summary = [target, 'Current capacity · ' + (current.max_active_managers ?? 'Unlimited'),
      'Proposed capacity · ' + proposed + (specific ? '' : ' per inheriting branch'),
      'Effective immediately. Existing assignments stay unchanged.']
    if (!usage.data) summary.push('Usage unavailable. The server will check staffing.')
    Alert.alert(row ? 'Publish replacement?' : 'Create capacity policy?', summary.join('\n'), [
      { text: 'Go back', style: 'cancel', onPress: unlock },
      { text: row ? 'Publish' : 'Create', onPress: async () => {
        if (lock.current !== 'review' || session !== snapshot().session) return
        lock.current = 'submit'
        try {
          await saveCapacity(scope, value, row)
        } catch (err) {
          unlock()
          if (session !== snapshot().session || err.status === 401) return
          setError(capacityError(err))
          effective.reload()
          usage.reload()
          catalog.reload()
          return
        }
        if (session !== snapshot().session) return
        close(scope)
        Alert.alert(row ? 'Replacement published' : 'Capacity policy created', target)
      } },
    ], { cancelable: false })
  }

  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
    <View className="gap-3 p-5 pb-12">
      <Text accessibilityRole="header" className="text-xl font-bold text-slate-900">
        {row ? 'Update manager capacity' : 'Configure manager capacity'}
      </Text>
      <Text>Branch overrides take precedence. The organization default applies separately to each branch without an override.</Text>
      {row ? <>
        <Text className="font-semibold">Fixed scope · {target}</Text>
        <Text>Publishing starts a new version immediately and preserves earlier records.</Text>
      </> : <>
        <Choice label="Organization-wide default" selected={!specific} disabled={busy} onPress={() => select('default')} />
        <Choice label="Branch-specific override" selected={specific} disabled={busy} onPress={() => select(specific ? scope : null)} />
      </>}
      {specific && <>
        <LoadFeedback state={catalog} label="Loading active branches" />
        {!row && catalog.data && <BranchSelector label="Active branches" choices={branches} selected={scope}
          disabled={busy} onSelect={select} />}
        {scope && catalog.data && !branch && <Text>This branch is no longer active or available.</Text>}
      </>}
      {scope && <LoadFeedback state={effective} label="Checking current capacity" />}
      {current && <Text>{effective.data.label} · Current capacity · {current.max_active_managers ?? 'Unlimited'}</Text>}
      {!!conflict && <Text accessibilityRole="alert" className="text-amber-800">
        {row ? 'This version can no longer be updated.' : 'This scope already has a policy. Open its current version to update it.'}
      </Text>}
      <Text className="font-semibold">Maximum active managers · Required</Text>
      <TextInput accessibilityLabel="Maximum active managers" value={value} keyboardType="number-pad" editable={!busy}
        placeholder="Whole number from 1 to 2147483647" className="rounded-xl border border-slate-300 bg-white p-3 text-base"
        onChangeText={text => { setValue(text); setError('') }} />
      {!!value && !proposed && <Text className="text-red-700">Enter a whole number from 1 to 2147483647.</Text>}
      {current && <View className="gap-2 rounded-xl bg-teal-50 p-4">
        <Text className="font-semibold">Proposed capacity · {proposed ?? 'Enter a valid limit'}{!specific && ' per inheriting branch'}</Text>
        <LoadFeedback state={usage} label="Checking active assignments" />
        {usage.error && <Text>Usage unavailable. The server will check staffing on submission.</Text>}
        {usage.data?.length === 0 && <Text>No branches currently inherit the default.</Text>}
        {usage.data?.map(item => <View key={item.id}>
          <Text className="font-semibold">{item.name ?? target}</Text>
          <Text>Active assigned managers · {item.active}</Text>
          {!!proposed && <Text>Remaining organizational capacity · {remainingCapacity(proposed, item.active)}</Text>}
          {item.active > proposed && <Text accessibilityRole="alert" className="text-red-700">
            Below current staffing. Set capacity to at least {item.active}.
          </Text>}
        </View>)}
        <Choice label="Refresh usage" disabled={busy || usage.refreshing} onPress={usage.reload} />
      </View>}
      <Text>Changes apply immediately. No managers are moved or deactivated. Subscription restrictions still apply.</Text>
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <Choice label={busy ? 'Please wait…' : 'Review capacity'} selected disabled={!!blocked} onPress={review} />
      <Choice label="Cancel" disabled={busy} onPress={cancel} />
    </View>
  </ScrollView>
}
