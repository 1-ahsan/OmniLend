import { useRef, useState } from 'react'
import { Alert, Keyboard, ScrollView, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { validId } from '../../branches/services/branchService'
import { refreshResource, useDesignationResource } from '../../designations/useDesignations'
import { Choice, Picker, designationLabel } from '../components/PolicyChoices'
import { bonusContext, publishBonus } from '../services/bonusService'
import { bonusDraft, bonusPayload, canManageBonus, canSucceed } from '../bonusDraft'
import { bonusTypes, bonusVersion } from '../bonusPolicy'

const label = type => type.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase())

export default function BonusConfigure() {
  const { priorId, designationId } = useLocalSearchParams()
  const allowed = canManageBonus(snapshot().session)
  const invalid = priorId != null && !validId(priorId)
  const state = useDesignationResource(allowed && !invalid ? priorId ?? 'new' : null, bonusContext, 'bonus configuration')
  if (!allowed || invalid) return <Text className="p-5">Bonus configuration unavailable.</Text>
  if (!state.data) return <LoadFeedback state={state} label="Checking bonus configuration" />
  const { prior, latest, today, catalog } = state.data
  if (prior && !canSucceed(prior, latest, today)) return <Text className="p-5">Only the latest eligible version can receive a successor.</Text>
  return <Editor context={state.data} designationId={catalog.eligible.has(designationId) ? designationId : null} />
}

function Editor({ context, designationId }) {
  const { prior, today, timezone, catalog } = context
  const initial = bonusDraft(prior, designationId)
  const [form, setForm] = useState(initial)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const lock = useRef(false)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const allowExit = usePreventRemove(!leaving && (busy || dirty), ({ repeat }) => {
    if (!snapshot().session) return repeat()
    if (lock.current) return
    Alert.alert('Discard changes?', 'Your bonus policy draft will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { setLeaving(true); repeat() } },
    ])
  })
  function change(fields) {
    setForm(previous => ({ ...previous, ...fields }))
    setError('')
  }
  function method(calculationType) {
    if (form.calculationType === calculationType) return
    const switchTo = () => change({ calculationType, value: '' })
    if (!form.value) return switchTo()
    Alert.alert('Change calculation method?', 'This clears the existing amount or percentage.', [
      { text: 'Keep method', style: 'cancel' }, { text: 'Clear and switch', onPress: switchTo },
    ])
  }
  function assignment(id) {
    const item = catalog.names.get(id)
    return (item ? designationLabel(item, catalog) : id) + (catalog.eligible.has(id) ? '' : ' · Unavailable')
  }
  function summary(draft) {
    return [draft.name, draft.description, label(draft.bonusType),
      label(draft.calculationType) + ' · ' + draft.value + (draft.calculationType === 'PERCENTAGE' ? '%' : ''),
      'Minimum · ' + (draft.minimumQualifyingAmount || 'None'),
      ...draft.designationIds.map(assignment),
      'From ' + draft.effectiveFrom + (draft.effectiveTo ? ' until ' + draft.effectiveTo + ' (exclusive)' : ' · Open end'),
    ].filter(Boolean).join('\n')
  }
  function unlock() {
    lock.current = false
    setBusy(false)
  }
  function review() {
    if (lock.current) return
    Keyboard.dismiss()
    const session = snapshot().session
    if (!canManageBonus(session)) return setError('Bonus management permission required.')
    try {
      bonusPayload(form, context)
    } catch (err) {
      return setError(err.message)
    }
    lock.current = true
    setBusy(true)
    setError('')
    const before = prior ? bonusVersion(prior, today) + ' version\n' +
      summary({ ...initial, effectiveFrom: prior.effective_from }) +
      '\nThis version will end on ' + form.effectiveFrom + '. Its history and family are retained.' :
      'Creates an independent family. Existing policies remain unchanged.'
    Alert.alert(prior ? 'Publish successor?' : 'Create bonus policy?',
      before + '\n\nProposed · ' + (form.effectiveFrom === today ? 'Today' : 'Scheduled') + ' · ' + timezone + '\n' + summary(form), [
        { text: 'Edit', style: 'cancel', onPress: unlock },
        { text: 'Publish', onPress: async () => {
          if (lock.current !== true || snapshot().session !== session) return
          lock.current = 'saving'
          try {
            await publishBonus(form, context)
          } catch (err) {
            unlock()
            if (snapshot().session !== session) return
            if (err.status === 409) {
              refreshResource('bonus')
              setError('Publication conflict. ' + (err.reason || 'Check the latest family version and tenant date before retrying.'))
            } else if ([400, 403, 404].includes(err.status)) setError(err.message)
            else setError('Publication could not be confirmed. Check the family before retrying.')
            return
          }
          if (snapshot().session !== session) return
          setLeaving(true)
          allowExit()
          refreshResource('bonus')
          refreshResource('bonus-results')
          router.dismissTo('/organization-policies/bonus')
          Alert.alert('Bonus policy published', form.name + ' · Effective ' + form.effectiveFrom)
        } },
      ], { cancelable: false })
  }
  function field(key, title, numeric = false) {
    return <View className="gap-1">
      <Text className="font-semibold">{title}</Text>
      <TextInput accessibilityLabel={title} editable={!busy} value={form[key]} onChangeText={value => change({ [key]: value })}
        multiline={key === 'description'} keyboardType={numeric ? 'decimal-pad' : 'default'}
        className="rounded-xl border border-slate-300 bg-white p-3 text-base" />
    </View>
  }
  const selected = form.designationIds
  return <ScrollView className="bg-slate-50" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <View className="gap-3 p-5 pb-12">
      <Text className="text-lg font-semibold">{prior ? 'Publish a successor' : 'New independent bonus policy'}</Text>
      {prior && <Text>{bonusVersion(prior, today)} version · From {prior.effective_from}{prior.effective_to ? ' until ' + prior.effective_to + ' (exclusive)' : ''}</Text>}
      {prior && <Text selectable>Family · {prior.policy_key}</Text>}
      <Text>These rules do not change employee bonuses or salaries, accrue bonuses, calculate earnings, generate payments or create accounting entries.</Text>
      {field('name', 'Policy name')}
      {field('description', 'Description (optional)')}
      <Text className="font-semibold">Category</Text>
      <View className="flex-row flex-wrap gap-2">
        {bonusTypes.map(type => <Choice key={type} label={label(type)} selected={form.bonusType === type}
          disabled={busy} onPress={() => change({ bonusType: type })} />)}
      </View>
      <Text className="font-semibold">Calculation method</Text>
      <View className="flex-row flex-wrap gap-2">
        {['FIXED_AMOUNT', 'PERCENTAGE'].map(type => <Choice key={type} label={label(type)} selected={form.calculationType === type}
          disabled={busy} onPress={() => method(type)} />)}
      </View>
      {!!form.calculationType && field('value', form.calculationType === 'PERCENTAGE' ? 'Percentage (%)' : 'Fixed amount', true)}
      {field('minimumQualifyingAmount', 'Minimum qualifying amount (optional)', true)}
      <Text className="font-semibold">Designations · {selected.length} selected</Text>
      {selected.map(id => <Choice key={id} label={'Remove · ' + assignment(id)} disabled={busy}
        onPress={() => change({ designationIds: selected.filter(value => value !== id) })} />)}
      <Choice label={picking ? 'Done selecting' : 'Add designations'} disabled={busy} onPress={() => setPicking(!picking)} />
      {picking && <Picker disabled={busy} pageSize={15} catalog={{ ...catalog,
        names: new Map([...catalog.eligible].filter(([id]) => !selected.includes(id))) }}
        choose={id => change({ designationIds: [...selected, id] })} />}
      <Text>Tenant date · {today} · {timezone}</Text>
      {prior ? <Text>Start after today and after {prior.effective_from}.{prior.effective_to ? ' Start no later than ' + prior.effective_to + '.' : ''}</Text> :
        <Choice label="Start today" selected={form.effectiveFrom === today} disabled={busy} onPress={() => change({ effectiveFrom: today })} />}
      {field('effectiveFrom', 'Start date · YYYY-MM-DD')}
      {field('effectiveTo', 'Exclusive end · YYYY-MM-DD (blank for open end)')}
      {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
      <Choice label={busy ? 'Checking publication…' : 'Review policy'} selected disabled={busy} onPress={review} />
    </View>
  </ScrollView>
}
