import { useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { useDesignationResource } from '../../designations/useDesignations'
import PolicyCard, { Applicable } from '../components/PolicyCard'
import { policyDetails, tenantTimezone } from '../services/salaryService'
import { snapshot } from '../../auth/session'
import { canManageSalary } from '../salaryPolicy'
import VersionActions from '../components/VersionActions'

export default function SalaryDetails() {
  const { id } = useLocalSearchParams()
  const state = useDesignationResource(id ?? '', policyDetails, 'this salary policy')
  const timezone = useDesignationResource('timezone', tenantTimezone, 'the organization timezone', 'attendance')
  const [mode, setMode] = useState(null)
  const item = state.data
  const now = Date.parse(item?.applicable.effectiveAt)
  function refresh() {
    state.reload()
    timezone.reload()
  }
  if (mode && item && canManageSalary(snapshot().session)) return <VersionActions key={item.row.id}
    item={item} mode={mode} setMode={setMode} timezone={timezone} refresh={refresh} />
  return (
    <ScrollView className="bg-slate-50" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      refreshControl={mode ? undefined : <RefreshControl refreshing={state.refreshing || timezone.refreshing} onRefresh={refresh} />}>
      <View className="gap-4 p-5 pb-12">
        <LoadFeedback state={state} label="Loading salary policy" />
        {item && <>
          <LoadFeedback state={timezone} label="Loading organization timezone" />
          <Text>Dates · {timezone.data ?? 'UTC while organization timezone is unavailable'}</Text>
          {item.applicable.row.id !== item.row.id && <Applicable data={item.applicable} zone={timezone.data} />}
          <PolicyCard {...item} details zone={timezone.data} now={now} />
          {!state.refreshing && canManageSalary(snapshot().session) && <VersionActions key={item.row.id}
            item={item} mode={mode} setMode={setMode} timezone={timezone} refresh={refresh} />}
          {item.scheduled.length > 0 && <Text className="font-semibold">Upcoming changes</Text>}
          {item.scheduled.map(row => <PolicyCard key={row.id} {...item} row={row} zone={timezone.data} now={now} />)}
        </>}
      </View>
    </ScrollView>
  )
}
