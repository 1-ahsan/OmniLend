import DatePicker from '../../../components/DatePicker'
import { useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import HolidayForm from '../components/HolidayForm'
import { Choice } from '../components/PolicyChoices'
import { policyTime } from '../components/PolicyCard'
import { canManageHolidays, holidayQuery, holidayStatus } from '../holiday'
import { effectiveAttendance } from '../services/attendanceService'
import { holidayDetail, holidayPage } from '../services/holidayService'

function useCalendar() {
  return useDesignationResource('today', effectiveAttendance, 'the organization date', 'attendance')
}

function Page({ calendar, state, children }) {
  const data = calendar.data
  return <ScrollView className="bg-slate-50" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
    refreshControl={<RefreshControl refreshing={!!(calendar.refreshing || state?.refreshing)}
      onRefresh={() => { calendar.reload(); state?.reload() }} />}>
    <View className="gap-3 p-5 pb-12">
      <LoadFeedback state={calendar} label="Checking business date" />
      {data && <Text>Today · {data.effectiveAt} · {data.policy.timezone}</Text>}
      {children}
    </View>
  </ScrollView>
}

function Holiday({ row, calendar, details }) {
  const zone = calendar.data?.policy.timezone
  return <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
    <Text className="font-semibold text-teal-800">{row.holiday_date} · {holidayStatus(row, calendar.data?.effectiveAt)}</Text>
    <Text className="text-lg font-semibold">{row.name}</Text>
    {details && !!row.description && <Text>{row.description}</Text>}
    {details ? <>
      <Text>Organization-wide holiday</Text>
      {row.created_at && <Text>Created · {policyTime(row.created_at, zone)}</Text>}

      {row.cancelled_at && <>
        <Text>Cancelled · {policyTime(row.cancelled_at, zone)}</Text>
        <Text>Reason · {row.cancellation_reason}</Text>
      </>}
    </> : <Choice label="View details" onPress={() => router.push({
      pathname: '/organization-policies/holiday-details', params: { id: row.id },
    })} />}
  </View>
}

export function HolidayDetails() {
  const { id } = useLocalSearchParams()
  const calendar = useCalendar()
  const state = useDesignationResource(id ?? '', holidayDetail, 'this holiday', 'holidays')
  const [cancelling, setCancelling] = useState(false)
  const row = state.data
  const today = calendar.data?.effectiveAt
  if (cancelling && row && !row.cancelled_at && today && today <= row.holiday_date && canManageHolidays(snapshot().session))
    return <HolidayForm row={row} today={today} close={() => setCancelling(false)} />
  return <Page calendar={calendar} state={state}>
    <LoadFeedback state={state} label="Loading holiday" />
    {row && <Holiday row={row} calendar={calendar} details />}
    {row && today && today <= row.holiday_date && canManageHolidays(snapshot().session) &&
      (row.cancelled_at ? <Choice label="Add replacement holiday" selected onPress={() => router.push({
        pathname: '/organization-policies/add-holiday', params: { source: row.id },
      })} /> : <Choice label="Cancel Holiday" onPress={() => setCancelling(true)} />)}
  </Page>
}

export function AddHoliday() {
  const { source } = useLocalSearchParams()
  const calendar = useCalendar()
  const state = useDesignationResource(source ?? null, holidayDetail, 'the cancelled holiday')
  const today = calendar.data?.effectiveAt
  if (!canManageHolidays(snapshot().session)) return <Text className="p-5">Holiday management permission required.</Text>
  if (today && (!source || state.data?.cancelled_at)) return <HolidayForm today={today} source={state.data} />
  return <Page calendar={calendar} state={source ? state : null}>
    {source && <LoadFeedback state={state} label="Loading previous holiday" />}
    {source && state.data && !state.data.cancelled_at && <Text>Only cancelled holidays can be replaced.</Text>}

  </Page>
}

export default function Holidays() {
  const session = snapshot().session
  const calendar = useCalendar()
  const today = calendar.data?.effectiveAt
  const [page, setPage] = useState(1)
  const [range, setRange] = useState({ from: '', to: '' })
  const [filters, setFilters] = useState(null)
  const [cancelled, setCancelled] = useState(false)
  const [error, setError] = useState('')
  const allDates = !filters && !!calendar.error
  const key = filters || today || allDates ? JSON.stringify({ page, ...(filters ?? { from: today }), includeCancelled: cancelled }) : null
  const state = useDesignationResource(key, holidayPage, 'holidays', 'holidays')
  function apply(value) {
    try {
      holidayQuery(value ?? {})
      setFilters(value)
      setRange(value ?? { from: '', to: '' })
      setPage(1)
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }
  return <Page calendar={calendar} state={state}>
    {allDates && <Text>Showing all accessible dates until the organization date is available.</Text>}
    {today && canManageHolidays(session) && <Choice label="Add Holiday" selected onPress={() => router.push('/organization-policies/add-holiday')} />}
    <View className="flex-row flex-wrap gap-2">
      <Choice label="Today and upcoming" disabled={!today} selected={!filters && !!today} onPress={() => apply(null)} />
      <Choice label="All dates" selected={allDates || (!!filters && !filters.from && !filters.to)} onPress={() => apply({ from: '', to: '' })} />
      {session?.user?.accountType === 'tenant_owner' && <Choice label="Include cancelled" selected={cancelled}
        onPress={() => { setCancelled(!cancelled); setPage(1) }} />}
    </View>
    <DatePicker label="From date" placeholder="From date" value={range.from} maximum={range.to}
      onChange={from => setRange(previous => ({ ...previous, from }))} />
    <DatePicker label="To date" placeholder="To date" value={range.to} minimum={range.from}
      onChange={to => setRange(previous => ({ ...previous, to }))} />
    <Choice label="Apply date range" onPress={() => apply(range)} />
    {!!error && <Text accessibilityRole="alert" className="text-red-700">{error}</Text>}
    {key && <LoadFeedback state={state} label="Loading holidays" />}
    {state.data?.items.map(row => <Holiday key={row.id} row={row} calendar={calendar} />)}
    {state.data?.items.length === 0 && <Text>{page > 1 ? 'No more holidays.' : 'No holidays match these filters.'}</Text>}
    {(page > 1 || state.data?.items.length === 20) && <View className="flex-row items-center justify-between">
      {page > 1 && <Choice label="Previous" onPress={() => setPage(page - 1)} />}
      <Text>Page {page}</Text>
      {state.data?.items.length === 20 && <Choice label="Next" onPress={() => setPage(page + 1)} />}
    </View>}
  </Page>
}
