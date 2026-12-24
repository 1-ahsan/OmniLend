import { applicability, salaryRange } from '../../organizationPolicies/salaryPolicy'
import { policyTime } from '../../organizationPolicies/components/PolicyCard'
import { tenantTimezone } from '../../organizationPolicies/services/salaryService'
import { useState } from 'react'
import DesignationActions from '../components/DesignationActions'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../components/LoadFeedback'
import { Pencil } from 'lucide-react-native'
import { DesignationSummary } from '../components/DesignationCard'
import { getDesignation, getSalaryPolicy } from '../services/designationService'
import { useDesignationBranch, useDesignationResource } from '../useDesignations'

function SalaryPolicy({ state, timezone }) {
  const policy = state.data
  return (
    <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-slate-900">Applicable salary policy</Text>
      <LoadFeedback state={state} label="Loading salary policy" />
      {policy && <>
        <Text className="font-medium text-teal-800">{applicability(true, policy)}</Text>
        <Text>{salaryRange(policy)}</Text>
        {policy.effective_from && <>
          <LoadFeedback state={timezone} label="Loading tenant timezone" />
          <Text>Dates · {timezone.data ?? 'UTC while tenant timezone is unavailable'}</Text>
          <Text>Effective from · {policyTime(policy.effective_from, timezone.data)}</Text>
          {policy.effective_to && <Text>Effective until · {policyTime(policy.effective_to, timezone.data)}</Text>}
        </>}
      </>}
    </View>
  )
}

export default function DesignationDetails() {
  const [busy, setBusy] = useState(false)
  const { id } = useLocalSearchParams()
  const state = useDesignationResource(id ?? '', getDesignation, 'this designation', id)
  const item = state.data
  const branch = useDesignationBranch(item?.branch_id, item?.branch_id ? id : undefined)
  const salary = useDesignationResource(item?.id, getSalaryPolicy, 'the salary policy')
  const timezone = useDesignationResource(salary.data?.effective_from, tenantTimezone, 'the tenant timezone', 'attendance')
  function refresh() {
    state.reload()
    if (item?.branch_id) branch.reload()
    salary.reload()
    timezone.reload()
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} refreshControl={item &&
        <RefreshControl refreshing={state.refreshing} onRefresh={busy ? undefined : refresh} />}>
        <LoadFeedback state={state} label="Loading designation" />
        {item && <>
          <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <DesignationSummary item={item} branchName={branch.name} />
            {item.branch_id && branch.error && <LoadFeedback state={branch} label="Loading branch" />}
            {branch.warning && <Text className="text-amber-800">{branch.warning}</Text>}
            {item.is_system === false && (
              <Pressable accessibilityRole="button" disabled={busy || state.refreshing}
                onPress={() => router.push({ pathname: '/designations/edit', params: { id: item.id } })}
                className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3">
                <Pencil color="#0f766e" size={18} />
                <Text className="font-semibold text-teal-800">Edit Designation</Text>
              </Pressable>
            )}
            {item.is_system && <Text className="font-medium text-slate-700">Protected system designation · {item.system_code}</Text>}
            <Text>Created · {new Date(item.created_at).toLocaleString()}</Text>
            <Text>Updated · {new Date(item.updated_at).toLocaleString()}</Text>
          </View>
          <SalaryPolicy state={salary} timezone={timezone} />
          <DesignationActions key={item.id} item={item} refreshing={state.refreshing} busy={busy} onBusy={setBusy} branchWarning={branch.warning} />
        </>}
      </ScrollView>
    </SafeAreaView>
  )
}
