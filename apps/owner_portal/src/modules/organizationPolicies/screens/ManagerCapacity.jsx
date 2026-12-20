import { useState } from 'react'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { useDesignationResource } from '../../designations/useDesignations'
import BranchSelector from '../../managers/components/BranchSelector'
import { Choice } from '../components/PolicyChoices'
import { policyTime } from '../components/PolicyCard'
import { tenantTimezone } from '../services/salaryService'
import { branchUsage, capacityBranches, effectiveCapacity, listCapacity } from '../services/managerCapacityService'
import { canManageCapacity, capacityStatus, ownsCapacity, remainingCapacity } from '../managerCapacity'
import { snapshot } from '../../auth/session'
import CapacityForm from '../components/CapacityForm'
import CapacityReset from '../components/CapacityReset'

function loadPage(key, signal) {
  const [scope, page, mode] = key.split(':')
  return listCapacity({ scope, page: Number(page), history: mode === 'history' }, signal)
}

function evaluatePage(key, signal) {
  return effectiveCapacity(key.split(':')[0], signal)
}

function loadUsage(key, signal) {
  return branchUsage(key.split(':')[0], signal)
}

function EffectiveCard({ result, branch, usage, zone }) {
  const maximum = result.policy.max_active_managers
  return <View className="gap-2 rounded-2xl bg-teal-50 p-4">
    <Text className="font-semibold text-teal-900">{result.label} · {result.configured ? 'Configured' : 'Unconfigured'}</Text>
    <Text className="text-xl font-bold text-slate-900">
      {maximum === null ? 'Unlimited organizational capacity' : maximum + (maximum === 1 ? ' active manager' : ' active managers')}
    </Text>
    {branch ? <>
      <LoadFeedback state={usage} label="Loading active manager count" />
      {!usage.loading && <>
        <Text>Active assigned managers · {usage.data ?? 'Unavailable'}</Text>
        <Text>Remaining organizational capacity · {remainingCapacity(maximum, usage.data)}</Text>
      </>}
    </> : <Text>This default applies separately to each branch without an override.</Text>}
    <Text className="text-sm text-slate-600">Evaluated · {policyTime(result.effectiveAt, zone)}</Text>
  </View>
}

function Record({ row, name, zone, edit, reset, history, effectiveAt }) {
  const [expanded, setExpanded] = useState(false)
  const status = capacityStatus(row, effectiveAt)
  const current = !history && status === 'Current'
  return <View className="gap-2">
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
      className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
      <Text className="font-semibold text-teal-800">{row.branch_id ? 'Branch override' : 'Organization default'} · {status}</Text>
      <Text className="text-lg font-bold text-slate-900">{row.branch_id ? name ?? row.branch_id : 'All inheriting branches'}</Text>
      <Text>Maximum active managers · {row.max_active_managers}</Text>
      <Text>{row.cancelled_at ? 'Planned start' : 'Effective from'} · {policyTime(row.effective_from, zone)}</Text>
      {(expanded || history) && <>
        <Text>Effective until · {row.effective_to ? policyTime(row.effective_to, zone) : 'Open-ended'}</Text>
        {row.created_at && <Text>Created · {policyTime(row.created_at, zone)}</Text>}
        {row.created_by && <Text>Created by · {row.created_by}</Text>}
        {row.cancelled_at && <Text>Cancelled · {policyTime(row.cancelled_at, zone)} · Never applied</Text>}
        {row.reset_mode && <Text>Reset · Scheduled versions {row.reset_mode === 'cancel' ? 'cancelled' : 'preserved'}</Text>}
        {!!row.reset_reason && <Text>Reason · {row.reset_reason}</Text>}
        {(row.cancelled_at || row.reset_mode) && row.original_effective_to !== undefined &&
          <Text>Original end · {row.original_effective_to ? policyTime(row.original_effective_to, zone) : 'Open-ended'}</Text>}
      </>}
      {expanded && <Text selectable>Version · {row.id}</Text>}
      <Text className="font-semibold text-teal-700">{expanded ? 'Hide details' : 'View details'}</Text>
    </Pressable>
    {expanded && current && edit && <>
      {row.effective_to === null ? <Choice label="Update policy" selected onPress={() => edit(row)} />
        : <Text>This version already has an end date and cannot be updated.</Text>}
      <Choice label="Reset policy" onPress={() => reset(row, name)} />
    </>}
  </View>
}

export default function ManagerCapacity() {
  const [scope, setScope] = useState('all')
  const [page, setPage] = useState(1)
  const [picking, setPicking] = useState(false)
  const [form, setForm] = useState(null)
  const [history, setHistory] = useState(false)
  const branch = scope !== 'all' && scope !== 'default'
  const catalog = useDesignationResource('branches', capacityBranches, 'branches')
  const branches = catalog.data ?? []
  const selected = branches.find(item => item.id === scope)
  const active = item => item?.status === 'active' && !item.deleted
  // Inactive branches support list filters but cannot be evaluated. Use the organization clock for history.
  const inactive = branch && selected && !active(selected)
  const pageKey = [scope, page, history ? 'history' : 'current'].join(':')
  const effective = useDesignationResource(inactive ? 'default:' + pageKey : pageKey, evaluatePage, 'effective manager capacity')
  const records = useDesignationResource(pageKey, loadPage, 'manager capacity policies')
  const timezone = useDesignationResource('timezone', tenantTimezone, 'the tenant timezone', 'attendance')
  const usageKey = branch && !inactive && effective.data ? pageKey + ':' + effective.data.effectiveAt : null
  const usage = useDesignationResource(usageKey, loadUsage, 'active assigned managers')
  const resources = [catalog, effective, records, timezone, ...(branch && !inactive ? [usage] : [])]
  const manage = canManageCapacity(snapshot().session)
  const target = branch ? scope : 'default'
  const configured = ownsCapacity(target, effective.data)
  function edit(row) {
    setForm({ initialScope: row.branch_id ?? 'default', row })
  }
  function reset(row, name) {
    setForm({ reset: true, row, name })
  }
  function choose(value) {
    if (!value) return
    setScope(value)
    setPage(1)
    setPicking(false)
  }
  function close(savedScope) {
    setForm(null)
    if (savedScope) choose(savedScope)
    resources.forEach(state => state.reload())
  }
  if (form?.reset && manage) return <CapacityReset row={form.row} name={form.name} zone={timezone.data} close={close} />
  if (form && manage) return <CapacityForm {...form} catalog={catalog} close={close} />
  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={resources.some(state => state.refreshing)}
      onRefresh={() => resources.forEach(state => state.reload())} />}>
    <View className="gap-3 p-5 pb-12">
      <View className="flex-row flex-wrap gap-2">
        <Choice label="All" selected={scope === 'all'} onPress={() => choose('all')} />
        <Choice label="Organization default" selected={scope === 'default'} onPress={() => choose('default')} />
        <Choice label={selected?.name ?? 'By branch'} selected={branch} onPress={() => setPicking(!picking)} />
      </View>
      <LoadFeedback state={catalog} label="Loading branches" />
      {picking && catalog.data && <BranchSelector label={history ? 'Branch history' : 'Active branches'} selected={scope}
        onSelect={choose} choices={history ? branches : branches.filter(active)} />}
      <Text accessibilityRole="header" className="text-lg font-bold text-slate-900">
        {inactive ? 'Inactive branch · ' + selected.name :
          branch ? 'Effective capacity · ' + (selected?.name ?? scope) : 'Effective organization default'}
      </Text>
      <LoadFeedback state={timezone} label="Loading tenant timezone" />
      <Text className="text-slate-600">Dates · {timezone.data ?? 'UTC while tenant timezone is unavailable'}</Text>
      <LoadFeedback state={effective} label="Checking effective capacity" />
      {inactive ? <Text>Effective capacity is available only for active branches.</Text> :
        effective.data && <EffectiveCard result={effective.data} branch={branch} usage={usage} zone={timezone.data} />}
      {!history && manage && effective.data && !effective.refreshing && (!branch || active(selected)) && <>
        {!configured && <Choice label="Configure Policy" selected onPress={() => setForm({ initialScope: target })} />}
        {configured && effective.data.policy.effective_to === null &&
          <Choice label="Update current policy" selected onPress={() => edit(effective.data.policy)} />}
        {configured && <Choice label="Reset current policy" onPress={() => reset(effective.data.policy, selected?.name)} />}
        {configured && <Choice label="Configure another scope"
          onPress={() => setForm({ initialScope: branch ? 'default' : null })} />}
      </>}
      <Text className="text-slate-600">Subscription limits apply independently, even when organizational capacity is unlimited.</Text>
      <View className="flex-row flex-wrap gap-2">
        <Choice label="Current policies" selected={!history} onPress={() => { setHistory(false); choose(inactive ? 'all' : scope) }} />
        <Choice label="Version history" selected={history} onPress={() => { setHistory(true); setPage(1) }} />
      </View>
      <Text accessibilityRole="header" className="text-lg font-bold text-slate-900">
        {history ? 'Configured versions · Read only' : 'Current configured policies'}
      </Text>
      <LoadFeedback state={records} label="Loading configured policies" />
      {records.data?.items.map(row => {
        const item = branches.find(entry => entry.id === row.branch_id)
        return <Record key={row.id} row={row} zone={timezone.data} name={item?.name}
          history={history} effectiveAt={effective.data?.effectiveAt} reset={reset}
          edit={manage && !records.refreshing && !effective.refreshing && (!row.branch_id || active(item)) ? edit : null} />
      })}
      {records.data?.items.length === 0 && <Text>{page > 1 ? 'No more policies.' :
        history ? 'No configured versions in this scope.' :
          branch ? 'No current override for this branch.' : 'No current configurations in this scope.'}</Text>}
      <View className="flex-row items-center justify-between">
        {page > 1 && <Choice label="Previous" onPress={() => setPage(page - 1)} />}
        <Text>Page {page}</Text>
        {records.data && records.data.items.length === records.data.limit &&
          <Choice label="Next" onPress={() => setPage(page + 1)} />}
      </View>
    </View>
  </ScrollView>
}
