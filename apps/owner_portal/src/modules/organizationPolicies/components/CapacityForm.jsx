import { DraftBar, useFormDraft, useOnReturn } from '../../../drafts/useFormDraft'
import PolicyForm from './PolicyForm'
import { useRef, useState } from 'react'
import { Alert, Keyboard, Text, TextInput, View } from 'react-native'
import { usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import BranchSelector from '../../managers/components/BranchSelector'
import { capacityPayload, capacityValue, ownsCapacity, remainingCapacity } from '../managerCapacity'
import { capacityError, capacityPreview, effectiveCapacity, saveCapacity } from '../services/managerCapacityService'
import { Choice } from './PolicyChoices'

export default function CapacityForm({ initialScope, row, catalog, close }) {
  const editor = useFormDraft(['capacity', row?.id ?? 'create', initialScope], {
    scope: initialScope, value: row ? String(row.max_active_managers) : '',
  })
  const [scope, setScope] = editor.field('scope')
  const [value, setValue] = editor.field('value')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(null)
  const specific = scope !== 'default'
  const branches = (catalog.data ?? []).filter(item => item.status === 'active' && !item.deleted)
  const branch = branches.find(item => item.id === scope)
  const target = specific ? branch?.name ?? 'Selected branch' : 'Organization-wide default'
  const effective = useDesignationResource(scope, effectiveCapacity, 'current manager capacity')
  const usage = useDesignationResource(effective.data ? scope : null, capacityPreview, 'current manager usage')
  const current = effective.data?.policy
  const proposed = capacityValue(value)
  const exceeded = proposed && usage.data?.some(item => item.active > proposed)
  const conflict = row ? current && (current.id !== row.id || current.effective_to !== null)
    : ownsCapacity(scope, effective.data)
  useOnReturn(() => {
    catalog.reload()
    if (scope) effective.reload()
    if (effective.data) usage.reload()
  })
  const blocked = busy || !current || effective.refreshing || usage.loading || usage.refreshing || conflict ||
    (specific && !branch) || exceeded

  function cancel() {
    if (!lock.current) close()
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

  function submit() {
    if (lock.current || blocked) return
    Keyboard.dismiss()
    try {
      capacityPayload(scope, value, row)
    } catch (err) {
      setError(err.field ? err : err.message)
      return
    }
    const session = snapshot().session
    lock.current = 'review'
    setBusy(true)
    setError('')
    async function save() {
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
      editor.clear()
      close(scope)
      Alert.alert(row ? 'Replacement published' : 'Capacity policy created', target)
    }
    return save()
  }

  return <PolicyForm busy={busy} error={proposed ? error : ''} submit={submit} cancel={cancel} label={row ? 'Save Changes' : 'Save Policy'} disabled={!!blocked}>
    <DraftBar draft={editor} disabled={busy} onDiscard={() => setError('')} />
    <Text accessibilityRole="header" className="text-xl font-bold text-slate-900">
      {row ? 'Update manager capacity' : 'Configure manager capacity'}
    </Text>
    <Text>Branch overrides take precedence. The organization default applies separately to each branch without an override.</Text>
    {row ? <>
      <Text className="font-semibold">Applies to · {target}</Text>
      <Text>Saving starts a new version immediately.</Text>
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
      {row ? 'This version can no longer be updated.' : 'A policy already applies here. Edit the existing policy or choose another branch.'}
    </Text>}
    <Text className="font-semibold">Maximum active managers</Text>
    <TextInput accessibilityLabel="Maximum active managers" value={value} keyboardType="number-pad" editable={!busy}
      placeholder="Whole number from 1 to 2147483647" className="rounded-xl border border-slate-300 bg-white p-3 text-base"
      onChangeText={text => { setValue(text); setError('') }} />
    {(!!value || !!error) && !proposed && <Text className="text-red-700">Enter a whole number from 1 to 2147483647.</Text>}
    {current && <View className="gap-2 rounded-xl bg-teal-50 p-4">
      <Text className="font-semibold">Proposed capacity · {proposed ?? 'Enter a valid limit'}{!specific && ' per inheriting branch'}</Text>
      <LoadFeedback state={usage} label="Checking active assignments" />
      {usage.error && <Text>Usage unavailable. The server will check staffing on submission.</Text>}
      {usage.data?.length === 0 && <Text>No branches currently inherit the default.</Text>}
      {usage.data?.map(item => <View key={item.id}>
        <Text className="font-semibold">{item.name ?? target}</Text>
        <Text>Active assigned managers · {item.active}</Text>
        {!!proposed && <Text>Remaining organizational capacity · {remainingCapacity(proposed, item.active)}</Text>}
        {!!proposed && item.active > proposed && <Text accessibilityRole="alert" className="text-red-700">
          Set the limit to at least {item.active}.
        </Text>}
      </View>)}
      <Choice label="Refresh usage" disabled={busy || usage.refreshing} onPress={usage.reload} />
    </View>}
    <Text>Changes apply immediately. No managers are moved or deactivated. Subscription restrictions still apply.</Text>
  </PolicyForm>
}
