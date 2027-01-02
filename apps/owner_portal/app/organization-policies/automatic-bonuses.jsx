import { router } from 'expo-router'
import { canOpenDirectory } from '../../src/modules/auth/ownerRoutes'
import { useRef, useState, useSyncExternalStore } from 'react'
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import DatePicker from '../../src/components/DatePicker'
import LoadFeedback from '../../src/components/LoadFeedback'
import { snapshot, subscribe } from '../../src/modules/auth/session'
import { refreshResource, useDesignationResource } from '../../src/modules/designations/useDesignations'
import { Choice } from '../../src/modules/organizationPolicies/components/PolicyChoices'
import { bonusTerms, bonusVersion } from '../../src/modules/organizationPolicies/bonusPolicy'
import { canManageBonus } from '../../src/modules/organizationPolicies/bonusDraft'
import { effectiveAttendance } from '../../src/modules/organizationPolicies/services/attendanceService'
import { automaticRules, publishRule, ruleBody } from '../../src/modules/organizationPolicies/services/automaticBonuses'

function RuleEditor({ prior, bonusType, today, close }) {
  const [form, setForm] = useState({
    bonusType, name: prior?.name ?? '', description: prior?.description ?? '',
    calculationType: prior?.calculation_type ?? 'PERCENTAGE',
    value: String(prior?.percentage ?? prior?.fixed_amount ?? ''), effectiveFrom: '', effectiveTo: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const percentage = form.calculationType === 'PERCENTAGE'
  function change(fields) {
    setForm(old => ({ ...old, ...fields }))
    setError('')
  }
  async function submit() {
    if (locked.current) return
    try {
      ruleBody(form, prior, today)
    } catch (err) {
      setError(err.message)
      return
    }
    locked.current = true
    setBusy(true)
    const session = snapshot().session
    try {
      await publishRule(form, prior, today)
      if (snapshot().session === session) close('Published. Scheduled rules appear in history.')
    } catch (err) {
      if (snapshot().session !== session) return
      if (err.status === 409) close('This rule may overlap another version. Review the latest history and dates.')
      else if (err.status === 400) setError('Check the terms and dates. Backdating is unavailable.')
      else close('Save could not be confirmed. Review history before trying again.')
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  function input(key, title) {
    return <View className="gap-1">
      <Text className="font-semibold">{title}</Text>
      <TextInput accessibilityLabel={title} value={form[key]} editable={!busy} onChangeText={value => change({ [key]: value })}
        keyboardType={key === 'value' ? 'decimal-pad' : 'default'} multiline={key === 'description'}
        className="rounded-xl border border-slate-300 bg-white p-3 text-base" />
    </View>
  }
  return <>
    <Text className="text-lg font-semibold">{prior ? 'New version' : 'New rule'} · {bonusType === 'SALES' ? 'Sales referral' : 'Recovery'}</Text>
    {input('name', 'Policy name')}
    {input('description', 'Description (optional)')}
    <View className="flex-row gap-2">
      {['PERCENTAGE', 'FIXED_AMOUNT'].map(type => <Choice key={type} selected={form.calculationType === type}
        disabled={busy} label={type === 'PERCENTAGE' ? 'Percentage' : 'Fixed amount'}
        onPress={() => type !== form.calculationType && change({ calculationType: type, value: '' })} />)}
    </View>
    {input('value', percentage ? 'Percentage (%)' : 'Fixed amount')}
    <Text>{prior ? 'Use a future date after ' + prior.effective_from : 'Start today or later'} · Organization time</Text>
    <DatePicker required label="Start date" value={form.effectiveFrom} minimum={today} disabled={busy}
      onChange={effectiveFrom => change({ effectiveFrom })} />
    <Text>End date (optional, excluded)</Text>
    <DatePicker label="End date" value={form.effectiveTo} disabled={busy} onChange={effectiveTo => change({ effectiveTo })} />
    {!!error && <Text accessibilityRole="alert" className="text-red-800">{error}</Text>}
    <Choice label={busy ? 'Publishing…' : 'Publish rule'} selected disabled={busy} onPress={submit} />
    <Choice label="Cancel" disabled={busy} onPress={() => close()} />
  </>
}

export default function AutomaticBonuses() {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const [filters, setFilters] = useState({ bonusType: 'SALES', mode: 'active', page: 1 })
  const { bonusType, mode, page } = filters
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')
  const rules = useDesignationResource(JSON.stringify(filters), automaticRules, 'automatic bonus rules', 'bonus')
  const calendar = useDesignationResource(session?.user.permissions.includes('attendance-policy:view') ? 'today' : null,
    effectiveAttendance, 'the organization date', 'attendance')
  const today = calendar.data?.effectiveAt
  const manage = canManageBonus(session)
  function choose(changes) {
    setNotice('')
    setFilters({ ...filters, page: 1, ...changes })
  }
  function close(message) {
    setEditor(null)
    if (!message) return
    setNotice(message)
    setFilters({ bonusType, mode: 'history', page: 1 })
    refreshResource('bonus')
  }
  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    refreshControl={!editor ? <RefreshControl refreshing={rules.refreshing} onRefresh={() => { rules.reload(); calendar.reload() }} /> : undefined}>
    <View className="gap-3 p-5 pb-12">
      {!editor && canOpenDirectory(session, '/compensation') &&
        <Choice label="Monthly salary preview and settlement" onPress={() => router.push('/compensation')} />}
      <Text className="text-slate-600">These rules apply across the organization. Reversals offset earlier awards.</Text>
      {editor && manage ? <RuleEditor prior={editor.prior} bonusType={bonusType} today={today} close={close} /> : <>
        <View className="flex-row gap-2">
          <Choice label="Sales referral" selected={bonusType === 'SALES'} onPress={() => choose({ bonusType: 'SALES' })} />
          <Choice label="Recovery" selected={bonusType === 'RECOVERY'} onPress={() => choose({ bonusType: 'RECOVERY' })} />
        </View>
        <Text>{bonusType === 'SALES' ? 'Based on the approved sale total for the eligible referrer.'
          : 'Based on confirmed payments for the eligible assigned recovery agent.'}</Text>
        <View className="flex-row gap-2">
          <Choice label="Active" selected={mode === 'active'} onPress={() => choose({ mode: 'active' })} />
          <Choice label="History" selected={mode === 'history'} onPress={() => choose({ mode: 'history' })} />
        </View>
        {!!notice && <Text accessibilityRole="alert" className="text-teal-900">{notice}</Text>}
        {manage && <Choice selected label="Create automatic rule" onPress={() => setEditor({ prior: null })} />}
        <LoadFeedback state={rules} label="Loading automatic bonuses" />
        {rules.data?.items.length === 0 && <Text>No automatic rules on this page.</Text>}
        {rules.data?.items.map(row => <View key={row.id} className="gap-2 rounded-xl border border-slate-200 bg-white p-4">
          <Text className="text-lg font-semibold">{row.name}</Text>
          {!!row.description && <Text>{row.description}</Text>}
          <Text className="font-semibold text-teal-800">{bonusTerms(row)}</Text>
          <Text>{today ? bonusVersion(row, today) + ' · ' : ''}From {row.effective_from}
            {row.effective_to ? ' until ' + row.effective_to + ' (exclusive)' : ''}</Text>
          {manage && !row.discontinued_at && (mode === 'active' || (today && bonusVersion(row, today) === 'Scheduled')) &&
            <Choice label="Publish new version" onPress={() => setEditor({ prior: row })} />}
        </View>)}
        {(page > 1 || rules.data?.more) && <View className="flex-row items-center justify-between">
          <Choice label="Previous" disabled={page === 1} onPress={() => choose({ page: page - 1 })} />
          <Text>Page {page}</Text>
          <Choice label="Next" disabled={!rules.data?.more} onPress={() => choose({ page: page + 1 })} />
        </View>}
      </>}
    </View>
  </ScrollView>
}
