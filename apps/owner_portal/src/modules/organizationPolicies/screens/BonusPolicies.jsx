import DatePicker from '../../../components/DatePicker'
import { useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { refreshResource, useDesignationResource } from '../../designations/useDesignations'
import { Choice, Picker, designationLabel } from '../components/PolicyChoices'
import { policyTime } from '../components/PolicyCard'
import { businessDate } from '../attendancePolicy'
import { amount, bonusTerms, bonusTypes, bonusVersion } from '../bonusPolicy'
import { effectiveAttendance } from '../services/attendanceService'
import { directory } from '../services/salaryService'
import { bonusDetail, effectiveBonuses, listBonuses } from '../services/bonusService'
import { bonusFamily } from '../services/bonusLifecycleService'
import BonusLifecycle from '../components/BonusLifecycle'
import { canManageBonus, canSucceed } from '../bonusDraft'

const category = type => type.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase())

function designation(id, catalog) {
  const item = catalog?.names.get(id)
  return item ? designationLabel(item, catalog) + (item.is_active === false ? ' · Inactive' : '') : 'Designation unavailable'
}

function BonusCard({ row, calendar, catalog, details, family }) {
  const zone = calendar?.policy.timezone
  return <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
    <Text className="font-semibold text-teal-800">{category(row.bonus_type)} · {bonusVersion(row, calendar?.effectiveAt)}</Text>
    <Text className="text-lg font-semibold text-slate-900">{row.name}</Text>
    {details && !!row.description && <Text>{row.description}</Text>}
    <Text className="font-semibold">{bonusTerms(row)}</Text>
    {row.automatic === true && <>
      <Text>Automatic · All eligible employees</Text>
      <Choice label="Automatic bonus policies" onPress={() => router.push('/organization-policies/automatic-bonuses')} />
    </>}
    {details && row.automatic !== true && <>
      <Text>Qualifying minimum · {row.minimum_qualifying_amount === null ? 'None' : amount(row.minimum_qualifying_amount)}</Text>
      <Text>From {row.effective_from}{row.effective_to ? ' until ' + row.effective_to + ' (exclusive)' : ' · No end date'}</Text>
      {row.discontinued_at && <Text>{row.effective_from === row.effective_to ? 'Cancellation' : 'Discontinuation'} recorded · {policyTime(row.discontinued_at, zone)}</Text>}
      <Text className="font-semibold">Applicable designations</Text>
      {row.designation_ids.map(id => <Text key={id}>{designation(id, catalog)}</Text>)}
      {row.created_at && <Text>Created · {policyTime(row.created_at, zone)}</Text>}
    </>}
    {!details && <Choice label="View details" onPress={() => router.push({
      pathname: '/organization-policies/bonus-details', params: { id: row.id },
    })} />}
    {family && <Choice label="View policy history" onPress={() => family(row.policy_key)} />}
  </View>
}

function Remaining({ id, result, card }) {
  const state = useDesignationResource(JSON.stringify({ designationId: id, at: result.effectiveDate }),
    effectiveBonuses, 'remaining bonus policies', 'bonus-results')
  return <>
    <Text className="font-semibold">{designation(id, card.catalog)}</Text>
    <LoadFeedback state={state} label="Resolving remaining policies" />
    {state.data?.source === 'system' && <Text>System default · No applicable bonus policies on this date.</Text>}
    {state.data?.policies.map(row => <BonusCard key={row.id} row={row} {...card} />)}
  </>
}

export function BonusDetails() {
  const { id } = useLocalSearchParams()
  return <BonusPolicies key={id} id={id ?? ''} />
}

export default function BonusPolicies({ id }) {
  const details = id !== undefined
  const owner = snapshot().session?.user?.accountType === 'tenant_owner'
  const [showApplicable, setShowApplicable] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [picking, setPicking] = useState(false)
  const [result, setResult] = useState(null)
  const [date, setDate] = useState('')
  const [filters, setFilters] = useState({ mode: 'active', page: 1 })
  const { page, mode, designationId, at, policyKey, bonusType } = filters
  const calendar = useDesignationResource('today', effectiveAttendance, 'the organization date', 'attendance')
  const catalog = useDesignationResource('directory', directory, 'designation names', 'designation-directory')
  const stored = useDesignationResource(details ? id : JSON.stringify(filters),
    details ? bonusDetail : listBonuses, 'stored bonus policies', 'bonus')
  const effective = useDesignationResource(designationId ? JSON.stringify({ designationId, at }) : null,
    effectiveBonuses, 'applicable bonus policies', 'bonus')
  const manage = canManageBonus(snapshot().session)
  const familyKey = details && manage && stored.data?.automatic !== true ? stored.data?.policy_key : null
  const latest = useDesignationResource(familyKey, bonusFamily, 'the bonus policy history', 'bonus')
  const states = [calendar, catalog, stored, ...(designationId ? [effective] : []), ...(familyKey ? [latest] : [])]
  function apply(changes) {
    setShowApplicable(false)
    setFilters(previous => ({ ...previous, page: 1, ...changes }))
    setPicking(false)
  }
  function family(key) {
    setShowApplicable(false)
    setDate('')
    setPicking(false)
    setShowFilters(true)
    setFilters({ policyKey: key, mode: 'history', page: 1 })
  }
  const card = { catalog: catalog.data, calendar: calendar.data, family: owner && !details && !policyKey ? family : null }
  const applicableOnly = showApplicable && !!effective.data?.policies.length
  const items = stored.data && (details ? [stored.data] : stored.data.items)
  return <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={states.some(state => state.refreshing)}
      onRefresh={() => {
        states.forEach(state => state.reload())
        if (result) refreshResource('bonus-results')
      }} />}>
    <View className="gap-3 p-5 pb-12">
      <LoadFeedback state={calendar} label="Checking today’s date" />
      {calendar.data && <Text>Version status as of {calendar.data.effectiveAt} · {calendar.data.policy.timezone}</Text>}
      <LoadFeedback state={catalog} label="Loading designations" />
      {!details && <>
        {manage && <Choice label="Create Policy" selected onPress={() => router.push({
          pathname: '/organization-policies/configure-bonus', params: designationId ? { designationId } : {},
        })} />}
        <Choice label={showFilters ? 'Hide filters' : (policyKey || designationId || bonusType || at || mode !== 'active') ? 'Filters applied' : 'Filters'} onPress={() => setShowFilters(!showFilters)} />
        {showFilters && <>
          <Choice label={designationId ? designation(designationId, catalog.data) : 'Select designation'}
            selected={!!designationId} onPress={() => setPicking(!picking)} />
          {picking && catalog.data && <Picker catalog={catalog.data} pageSize={15} choose={value => apply({ designationId: value })} />}
          {designationId && <Choice label="Clear designation" onPress={() => apply({ designationId: undefined })} />}
          {owner && <>
            <DatePicker label="Evaluation date" placeholder="Evaluation date" value={date} onChange={setDate} />
            {!!date && !businessDate(date) && <Text>Enter a valid date in YYYY-MM-DD format.</Text>}
            <View className="flex-row flex-wrap gap-2">
              <Choice label="Apply date" disabled={!businessDate(date)} onPress={() => apply({ at: date, mode: mode === 'history' ? 'active' : mode })} />
              <Choice label="Today" selected={!at && mode !== 'history'} onPress={() => {
                setDate(''); apply({ at: undefined, mode: mode === 'history' ? 'active' : mode })
              }} />
            </View>
          </>}
          {policyKey && <Choice label="Clear policy history filter" onPress={() => apply({ policyKey: undefined })} />}
          {owner && <View className="flex-row flex-wrap gap-2">
            <Choice label="Active" selected={mode === 'active'} onPress={() => apply({ mode: 'active' })} />
            <Choice label="Inactive" selected={mode === 'inactive'} onPress={() => apply({ mode: 'inactive' })} />
            <Choice label="History" selected={mode === 'history'} onPress={() => { setDate(''); apply({ mode: 'history', at: undefined }) }} />
          </View>}
          <View className="flex-row flex-wrap gap-2">
            <Choice label="All types" selected={!bonusType} onPress={() => apply({ bonusType: undefined })} />
            {bonusTypes.map(type => <Choice key={type} label={category(type)} selected={bonusType === type}
              onPress={() => apply({ bonusType: type })} />)}
          </View>
        </>}
      </>}
      {designationId && <>
        <LoadFeedback state={effective} label="Checking applicable bonus policies" />
        {effective.data?.source === 'system' && <Text>System default · No applicable bonuses · {at || 'Today'}</Text>}
        {!!effective.data?.policies.length && (mode !== 'active' || bonusType || policyKey) &&
          <Choice label={showApplicable ? 'Back to filtered policies' : 'View all applicable bonuses · ' + (at || 'Today')}
            onPress={() => setShowApplicable(!showApplicable)} />}
      </>}
      {applicableOnly ? effective.data.policies.map(row =>
        <BonusCard key={row.id} row={row} {...card} />) : <>
        <LoadFeedback state={stored} label="Loading bonus policies" />
        {items?.map(row => <BonusCard key={row.id} row={row} details={details} {...card} />)}
      </>}
      {!!familyKey && <LoadFeedback state={latest} label="Checking policy history" />}
      {!!familyKey && !states.some(state => state.refreshing) &&
        canSucceed(stored.data, latest.data?.[0], calendar.data?.effectiveAt) &&
        <Choice label="Edit Policy" selected onPress={() => router.push({
          pathname: '/organization-policies/configure-bonus', params: { priorId: stored.data.id },
        })} />}
      {!!familyKey && latest.data && calendar.data && catalog.data &&
        <BonusLifecycle row={stored.data} family={latest.data} today={calendar.data.effectiveAt} catalog={catalog.data}
          refreshing={states.some(state => state.refreshing)} complete={setResult} />}
      {result && <>
        <Text className="text-lg font-semibold">{result.changed ?
          (result.action === 'reset' ? 'Policy reset' : 'Discontinuation') : 'No additional changes'} · {result.effectiveDate}</Text>
        {!!result.cancelledPolicyIds.length && <Text>Scheduled versions cancelled · {result.cancelledPolicyIds.length}</Text>}
        <Text>Applicable policies on {result.effectiveDate}</Text>
        {result.ids.map(value => <Remaining key={value} id={value} result={result} card={card} />)}
      </>}
      {!applicableOnly && items?.length === 0 && <Text>{page > 1 ? 'No more versions.' : 'No stored policies match these filters.'}</Text>}
      {!details && !applicableOnly && (page > 1 || items?.length === 20) && <View className="flex-row items-center justify-between">
        {page > 1 && <Choice label="Previous" onPress={() => apply({ page: page - 1 })} />}
        <Text>Page {page}</Text>
        {items?.length === 20 && <Choice label="Next" onPress={() => apply({ page: page + 1 })} />}
      </View>}
    </View>
  </ScrollView>
}
