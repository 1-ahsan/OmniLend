import { useState } from 'react'
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { useDesignationResource } from '../../designations/useDesignations'
import { Choice } from '../components/PolicyChoices'
import { businessDate, schedule, version } from '../attendancePolicy'
import { canManageAttendance } from '../attendanceDraft'
import { attendanceDetail, attendancePage, effectiveAttendance, resetResolution } from '../services/attendanceService'
import { policyTime } from '../components/PolicyCard'
import AttendanceReset from '../components/AttendanceReset'

function Card({ row, day, browse }) {
  return (
    <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
      <Text className="text-lg font-semibold text-teal-800">{row.id ? 'Tenant policy · ' : ''}{version(row, day)}</Text>
      <Text>{!row.id ? 'No schedule configured · Not enforced' :
        row.cancelled_at ? 'Cancelled before taking effect' : 'Schedule enforced during the effective interval'}</Text>
      <Text>Tenant timezone · {row.timezone}</Text>
      {schedule(row).map(line => <Text key={line}>{line}</Text>)}
      {row.id && <Text>From {row.effective_from}{row.effective_to ? ' until ' + row.effective_to + ' (exclusive)' : ' · No end date'}</Text>}
      {row.created_at && <Text>Created · {policyTime(row.created_at, row.timezone)}</Text>}
      {row.created_by && <Text selectable>Creator ID · {row.created_by}</Text>}
      {row.reset_mode && <Text>Reset from {row.effective_to} · Scheduled versions {row.reset_mode === 'cancel' ? 'cancelled' : 'preserved'}</Text>}
      {row.cancelled_at && <Text>Cancelled · {policyTime(row.cancelled_at, row.timezone)}</Text>}
      {!!(row.cancelled_at || row.reset_mode) && <Text>Original end · {row.original_effective_to ?? 'No end date'}</Text>}
      {browse && row.id && <Choice label="View details" onPress={() => router.push({
        pathname: '/organization-policies/attendance/[id]', params: { id: row.id },
      })} />}
    </View>
  )
}

export function AttendanceDetail() {
  const { id } = useLocalSearchParams()
  return <Attendance id={id ?? ''} />
}

export default function Attendance({ id }) {
  const detail = id !== undefined
  const [page, setPage] = useState(1)
  const [date, setDate] = useState('')
  const [at, setAt] = useState('')
  const [history, setHistory] = useState(false)
  const owner = snapshot().session?.user?.accountType === 'tenant_owner'
  const current = useDesignationResource('today', effectiveAttendance, 'the effective schedule', 'attendance')
  const stored = useDesignationResource(detail ? id : page + ':' + at + (history ? ':history' : ''),
    detail ? attendanceDetail : attendancePage, 'stored attendance policies', 'attendance')
  const day = current.data?.effectiveAt
  const boundary = !detail && owner && current.data?.policy.reset_mode ? current.data.policy.effective_to : null
  const incoming = useDesignationResource(boundary, resetResolution, 'the schedule after reset', 'attendance')
  const items = stored.data && (detail ? [stored.data] : stored.data.items)
  function filter(value, all = false) {
    setHistory(all)
    setAt(value)
    setDate(value)
    setPage(1)
  }
  return (
    <ScrollView className="bg-slate-50" keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={current.refreshing || stored.refreshing || incoming.refreshing}
        onRefresh={() => { current.reload(); stored.reload(); if (boundary) incoming.reload() }} />}>
      <View className="gap-3 p-5 pb-12">
        <LoadFeedback state={current} label="Checking effective schedule" />
        {day && <Text className="font-semibold">Tenant business date · {day}</Text>}
        {!detail && <>
          <Choice label="Manage Holidays" onPress={() => router.push('/organization-policies/holidays')} />
          {current.data && <Card row={current.data.policy} day={day} />}
          {boundary && <>
            <Text className="font-semibold">Reset effective {boundary}</Text>
            <Text>Today’s schedule remains in effect until this date.</Text>
            <LoadFeedback state={incoming} label="Checking reset date" />
            {incoming.data && <Card row={incoming.data.policy} day={day} />}
          </>}
          {current.data && canManageAttendance(snapshot().session) &&
            <AttendanceReset key={current.data.policy.id} current={current.data} refreshing={current.refreshing} />}
          {current.data && canManageAttendance(snapshot().session) &&
            <Choice label="Configure Attendance Policy" selected
              onPress={() => router.push('/organization-policies/attendance/configure')} />}
          <Text className="font-semibold">{history ? 'All stored versions' : 'Stored policies · ' + (at || 'Today')}</Text>
          {owner && <>
            <TextInput accessibilityLabel="Policy date" placeholder="YYYY-MM-DD" value={date}
              onChangeText={setDate} className="rounded-xl border border-slate-300 bg-white p-3" />
            <View className="flex-row flex-wrap gap-2">
              <Choice label="Filter by date" disabled={!businessDate(date)} onPress={() => filter(date)} />
              <Choice label="Today" selected={!at && !history} onPress={() => filter('')} />
              <Choice label="Version history" selected={history} onPress={() => filter('', true)} />
            </View>
            {!!date && !businessDate(date) && <Text>Enter a valid date in YYYY-MM-DD format.</Text>}
          </>}
        </>}
        <LoadFeedback state={stored} label="Loading stored policies" />
        {items?.map(row => <Card key={row.id} row={row} day={day} browse={!detail} />)}
        {items?.length === 0 && <Text>{page > 1 ? 'No more policies.' : history ? 'No stored versions.' : 'No stored policy for this date.'}</Text>}
        {!detail && <View className="flex-row items-center justify-between">
          {page > 1 && <Choice label="Previous" onPress={() => setPage(page - 1)} />}
          <Text>Page {page}</Text>
          {items && items.length === stored.data.limit && <Choice label="Next" onPress={() => setPage(page + 1)} />}
        </View>}
      </View>
    </ScrollView>
  )
}
