import { useEffect, useRef } from 'react'
import { FlatList, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../components/LoadFeedback'
import { snapshot } from '../../auth/session'
import { validId } from '../../branches/services/branchService'
import { useDesignationResource } from '../../designations/useDesignations'
import { canViewSalaryHistory, salaryContext, salaryHistory } from '../services/salaryHistory'

function Record({ row }) {
  return <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
    <Text className="text-lg font-semibold text-teal-800">
      {row.initial ? (row.baseline ? 'Initial recorded balance' : 'Initial salary') : row.change ?? 'Salary unchanged'}
    </Text>
    <Text>Effective · {row.effective_at ? new Date(row.effective_at).toUTCString() : 'Unavailable'}</Text>
    {!row.initial && <Text>Previous salary · {row.previous_salary}</Text>}
    <Text className="font-semibold">{row.initial ? 'Salary' : 'New salary'} · {row.new_salary}</Text>
    <Text>Reason · {row.baseline ? 'Migration baseline' : row.reason || 'Unavailable'}</Text>
    <Text selectable>Changed by · {row.changed_by ?? 'Unavailable'}</Text>
    <Text>Recorded policy · {row.source}</Text>
    {row.salary_policy_id && <Text selectable>Policy ID · {row.salary_policy_id}</Text>}
    {row.branch_id && <Text selectable>Recorded branch ID · {row.branch_id}</Text>}
  </View>
}

export default function SalaryHistory() {
  const { id } = useLocalSearchParams()
  const allowed = canViewSalaryHistory(snapshot().session)
  const key = allowed && validId(id) ? id : null
  const scope = key && 'salary-history:' + key
  const history = useDesignationResource(key, salaryHistory, 'salary history', scope)
  const context = useDesignationResource(key, salaryContext, 'current employee details', scope)
  const pending = useRef(false)
  const loading = history.loading || context.loading || history.refreshing || context.refreshing
  useEffect(() => {
    if (!loading) pending.current = false
  }, [loading, key])
  if (!key) return <Text className="p-5">{allowed ? 'Invalid employee ID.' : 'Salary history permission required.'}</Text>
  const person = context.data
  const refreshing = history.refreshing || context.refreshing
  function refresh() {
    if (loading || pending.current) return
    pending.current = true
    history.reload()
    context.reload()
  }
  return <FlatList className="bg-slate-50" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}
    refreshing={refreshing} onRefresh={refresh} data={history.data ?? []} keyExtractor={row => row.id}
    renderItem={({ item }) => <Record row={item} />}
    ListHeaderComponent={<View className="gap-2">
      <LoadFeedback state={context} label="Loading current employee details" />
      {person && <View className="gap-1 rounded-2xl bg-teal-50 p-4">
        <Text className="text-xl font-bold text-slate-900">{person.name}</Text>
        <Text>Current designation · {person.designation}</Text>
        <Text>Current branch · {person.branch}</Text>
        <Text className="font-semibold">Current salary · {person.salary}</Text>
      </View>}
      <Text className="font-semibold">Salary records · Newest first</Text>
      <LoadFeedback state={history} label="Loading salary history" />
    </View>}
    ListEmptyComponent={history.data?.length === 0 ? <Text>No salary records available.</Text> : null} />
}
