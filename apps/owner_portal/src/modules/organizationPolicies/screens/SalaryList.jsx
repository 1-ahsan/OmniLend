import { useCallback, useRef, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { useDesignationResource } from '../../designations/useDesignations'
import PolicyCard, { Applicable } from '../components/PolicyCard'
import { effectivePolicy, directory, listPolicies, tenantTimezone } from '../services/salaryService'
import { canManageSalary } from '../salaryPolicy'
import { snapshot } from '../../auth/session'
import { Choice, Picker } from '../components/PolicyChoices'

function loadPage(key, signal) {
  const [scope, page, mode] = key.split(':')
  const filter = scope === 'all' ? {} : scope === 'default' ? { default: true } : { designationId: scope }
  return listPolicies({ ...filter, page: Number(page), history: mode === 'history' }, signal)
}

function loadEffective(key, signal) {
  return effectivePolicy(key.split(':')[0], signal)
}

export default function SalaryList() {
  const [scope, setScope] = useState('all')
  const [page, setPage] = useState(1)
  const [picking, setPicking] = useState(false)
  const [mode, setMode] = useState('current')
  const history = mode === 'history'
  const session = snapshot().session
  const timezone = useDesignationResource('timezone', tenantTimezone, 'the organization timezone', 'attendance')
  const pageKey = [scope, page, mode].join(':')
  const state = useDesignationResource(pageKey, loadPage, 'salary policies')
  const catalog = useDesignationResource('directory', directory, 'designation and branch names')
  const selected = catalog.data?.names.get(scope)
  const applicable = useDesignationResource(pageKey, loadEffective, 'the applicable policy')
  const visited = useRef(false)
  useFocusEffect(useCallback(() => {
    if (visited.current) refresh()
    visited.current = true
  }, []))
  const organization = ['all', 'default'].includes(scope)
  function choose(value) {
    setScope(value)
    setPage(1)
    setPicking(false)
  }
  function refresh() {
    timezone.reload()
    state.reload()
    catalog.reload()
    applicable.reload()
  }
  return (
    <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={state.refreshing || applicable.refreshing || catalog.refreshing} onRefresh={refresh} />}>
      <View className="gap-3 p-5 pb-12">
        {canManageSalary(session) && <Choice label="Create Policy" selected
          onPress={() => router.push({ pathname: '/organization-policies/salary/create',
            params: !organization && selected?.is_active ? { designationId: scope } : {} })} />}
        <View className="flex-row flex-wrap gap-2">
          <Choice label="All" selected={scope === 'all'} onPress={() => choose('all')} />
          <Choice label="Organization default" selected={scope === 'default'} onPress={() => choose('default')} />
          <Choice label={selected?.name ?? 'By designation'} selected={!!selected} onPress={() => setPicking(!picking)} />
        </View>
        <LoadFeedback state={catalog} label="Loading designation names" />
        {picking && catalog.data && <Picker catalog={catalog.data} choose={choose} />}
        <LoadFeedback state={applicable} label="Checking effective policy" />
        <LoadFeedback state={timezone} label="Loading timezone" />
        {applicable.data && (applicable.data.source === 'system' || (!organization && applicable.data.source === 'tenant')) &&
          <Applicable data={applicable.data} zone={timezone.data} />}
        {session?.user?.accountType === 'tenant_owner' && <View className="flex-row flex-wrap gap-2">
          <Choice label="Current policies" selected={!history} onPress={() => { setMode('current'); setPage(1) }} />
          <Choice label="Version history" selected={history} onPress={() => { setMode('history'); setPage(1) }} />
        </View>}
        <Text className="text-slate-600">{history ? 'Configured versions, including scheduled and cancelled policies' : 'Current configured policies'}</Text>
        <LoadFeedback state={state} label="Loading salary policies" />
        {state.data?.items.map(row => (
          <Pressable key={row.id} accessibilityRole="button"
            onPress={() => row.id && router.push({ pathname: '/organization-policies/salary/[id]', params: { id: row.id } })}>
            <PolicyCard row={row} browse zone={timezone.data}
              now={Date.parse(applicable.data?.effectiveAt)}
              designation={catalog.data?.names.get(row.designation_id)}
              branchName={catalog.data?.branches.get(row.designation_branch ?? catalog.data?.names.get(row.designation_id)?.branch_id)} />
          </Pressable>
        ))}
        {state.data?.items.length === 0 && <Text>{page > 1 ? 'No more policies.' :
          history ? 'No policy history for this selection.' : 'No current policies for this selection.'}</Text>}
        {(page > 1 || (state.data && state.data.items.length === state.data.limit)) && <View className="flex-row items-center justify-between">
          {page > 1 && <Choice label="Previous" onPress={() => setPage(page - 1)} />}
          <Text>Page {page}</Text>
          {state.data && state.data.items.length === state.data.limit && <Choice label="Next" onPress={() => setPage(page + 1)} />}
        </View>}
      </View>
    </ScrollView>
  )
}
