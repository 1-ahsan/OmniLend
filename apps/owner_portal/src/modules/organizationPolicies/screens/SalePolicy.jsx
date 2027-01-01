import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot, subscribe } from '../../auth/session'
import { Choice } from '../components/PolicyChoices'
import {
  canManageSalePolicy, effectiveSalePolicy, policyPayload, publishSalePolicy, salePolicies, salePolicyHistory,
} from '../services/salePolicies'

function Version({ resource, policy, current }) {
  return <View className="gap-2 rounded-xl border border-slate-200 bg-white p-4">
    {current && <Text className="font-semibold text-teal-800">Current version</Text>}
    {salePolicies[resource].fields.map(([key, label]) => <View key={key} className="flex-row flex-wrap justify-between gap-2">
      <Text className="text-slate-600">{label}</Text>
      <Text className="font-semibold text-slate-900">{policy.form[key]}{resource === 'commercial-pricing' ? '%' : ''}</Text>
    </View>)}
    {!!policy.effectiveFrom && <Text className="text-sm text-slate-600">From {policy.effectiveFrom}
      {policy.effectiveTo ? ' until ' + policy.effectiveTo : ''}</Text>}
    {policy.id && <Text selectable className="text-xs text-slate-500">Version ID · {policy.id}</Text>}
  </View>
}

function loadMessage(error) {
  if (error.status === 403) return 'You do not have access to this policy.'
  if (error.status === 404) return 'This policy is unavailable.'
  return 'Unable to verify the policy response. Please retry.'
}

export default function SalePolicy({ resource }) {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const { create } = useLocalSearchParams()
  const openEditor = useRef(create === '1')
  const request = useRef(null)
  const writing = useRef(false)
  const [page, setPage] = useState(1)
  const [saving, setSaving] = useState(false)
  const [effective, setEffective] = useState({})
  const [history, setHistory] = useState({})
  const [form, setForm] = useState(null)
  const [notice, setNotice] = useState('')
  const manage = canManageSalePolicy(session, resource)
  const spec = salePolicies[resource]
  const pricing = resource === 'commercial-pricing'

  const refresh = useCallback(() => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setEffective({ loading: true })
    setHistory({ loading: true })
    setForm(null)
    setSaving(false)
    writing.current = false
    effectiveSalePolicy(resource, signal).then(data => {
      if (signal.aborted) return
      setEffective({ data, session })
      if (openEditor.current && manage) setForm(data.policy?.form ?? {})
      openEditor.current = false
    }).catch(error => {
      if (!signal.aborted) setEffective({ error: loadMessage(error) })
    })
    salePolicyHistory(resource, signal, page).then(data => {
      if (!signal.aborted) setHistory({ data, session })
    }).catch(error => {
      if (!signal.aborted) setHistory({ error: loadMessage(error) })
    })
  }, [resource, session, manage, page])

  useFocusEffect(useCallback(() => {
    refresh()
    return () => request.current?.abort()
  }, [refresh]))

  const active = effective.session === session ? effective.data : null
  const currentId = active?.policy?.id ?? null
  const rows = history.session === session ? history.data : null

  async function publish() {
    if (!active || !manage || !form || writing.current) return
    try {
      policyPayload(resource, form)
    } catch (error) {
      setNotice(error.message)
      return
    }
    const { signal } = request.current
    writing.current = true
    setSaving(true)
    setNotice('')
    try {
      await publishSalePolicy(resource, currentId, form, signal)
      if (signal.aborted) return
      setNotice('Policy published.')
      if (page !== 1) return setPage(1)
    } catch (error) {
      if (signal.aborted) return
      if (error.status === 400) {
        setNotice('The server rejected these values. Check all fields and try again.')
        setSaving(false)
        writing.current = false
        return
      }
      setNotice(error.status === 409 ? 'The policy changed. Review the refreshed version before editing again.'
        : error.status === 403 ? 'You do not have permission to publish this policy.'
          : 'Publication could not be confirmed. Check the latest version before trying again.')
    }
    refresh()
  }

  function retry() {
    if (!writing.current && !form) refresh()
  }

  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    refreshControl={!form ? <RefreshControl refreshing={!!effective.loading} onRefresh={retry} /> : undefined}>
    <View className="gap-3 p-5 pb-12">
      <Text className="text-base text-slate-600">{spec.description}</Text>
      {!!notice && <Text accessibilityRole="alert" className="rounded-xl bg-amber-50 p-3 text-amber-950">{notice}</Text>}
      <Text accessibilityRole="header" className="text-xl font-semibold text-slate-900">Effective policy</Text>
      <LoadFeedback state={{ ...effective, reload: retry }} label="Loading effective policy" />
      {active && <>
        <Text className="font-semibold text-teal-800">
          {active.configured ? 'Configured' : 'No organization version configured'}{active.source ? ' · ' + active.source : ''}
        </Text>
        {active.policy && <Version resource={resource} policy={active.policy} />}
        {manage && !form && <Choice selected label={currentId ? 'Create new version' : 'Configure policy'}
          onPress={() => { setNotice(''); setForm(active.policy?.form ?? {}) }} />}
        {manage && form && <View className="gap-3 rounded-xl border border-teal-200 bg-white p-4">
          <Text accessibilityRole="header" className="text-lg font-semibold">{currentId ? 'New version' : 'First version'}</Text>
          {spec.fields.map(([key, label]) => <View key={key} className="gap-1">
            <Text className="font-medium text-slate-700">{label}{pricing ? ' (%)' : ''}</Text>
            <TextInput accessibilityLabel={label} editable={!saving} value={form[key] ?? ''}
              keyboardType={pricing ? 'decimal-pad' : 'number-pad'}
              className="rounded-xl border border-slate-300 p-3 text-base text-slate-900"
              onChangeText={text => { setNotice(''); setForm(old => ({ ...old, [key]: text })) }} />
          </View>)}
          <Choice selected disabled={saving} label={saving ? 'Publishing…' : 'Publish version'} onPress={publish} />
          <Choice disabled={saving} label="Cancel" onPress={() => { setForm(null); setNotice('') }} />
        </View>}
      </>}
      <Text accessibilityRole="header" className="text-xl font-semibold text-slate-900">Version history</Text>
      <LoadFeedback state={{ ...history, invalid: !!form, reload: retry }} label="Loading version history" />
      {rows?.length === 0 && <Text className="text-slate-600">No previous versions.</Text>}
      {(page > 1 || rows?.length === 20) && <View className="flex-row items-center justify-between">
        <Choice label="Previous" disabled={!!form || page === 1} onPress={() => setPage(page - 1)} />
        <Text>Page {page}</Text>
        <Choice label="Next" disabled={!!form || rows?.length !== 20} onPress={() => setPage(page + 1)} />
      </View>}
      {rows?.map(row => <Version key={row.id} resource={resource} policy={row} current={row.id === currentId} />)}
    </View>
  </ScrollView>
}
