import { useMemo, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { UserPlus, Search, SlidersHorizontal } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import EmployeeCard from '../components/EmployeeCard'
import { useEmployees } from '../useEmployees'

const categories = [['', 'All staff'], ['ordinary', 'Ordinary employees'], ['operator', 'Data operators'], ['manager', 'Managers'], ['unresolved', 'Unresolved']]
const statuses = [['', 'All statuses'], ['active', 'Active'], ['inactive', 'Inactive'], ['terminated', 'Terminated']]

function Choices({ options, value, onChange }) {
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
      {options.map(([key, label]) => (
        <Pressable key={String(key)} accessibilityRole="button" accessibilityState={{ selected: key === value }}
          onPress={() => onChange(key)} disabled={key === value}
          className={key === value ? 'mr-2 rounded-full bg-teal-700 px-4 py-2' : 'mr-2 rounded-full bg-slate-200 px-4 py-2'}>
          <Text className={key === value ? 'font-medium text-white' : 'font-medium text-slate-700'}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}

export default function EmployeeList() {
  const state = useEmployees()
  const { filters, update } = state
  const [expanded, setExpanded] = useState(false)
  const branches = useMemo(() => new Map(state.branches.map(row => [row.id, row.branch_name])), [state.branches])
  const designations = [...(state.names?.values() ?? [])].filter(row =>
    !filters.branchId || !row.branch_id || row.branch_id === filters.branchId)
  const filtered = filters.branchId || filters.designationId
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <FlatList data={state.rows ?? []} keyExtractor={row => row.id}
        renderItem={({ item }) => <EmployeeCard item={item} branch={branches.get(item.branchId)} />}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16 }}
        refreshing={state.refreshing} onRefresh={state.refresh} onEndReached={state.more} onEndReachedThreshold={0.3}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            <Pressable accessibilityRole="button" onPress={() => router.push('/employees/create')}
              className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-3">
              <UserPlus size={18} color="white" /><Text className="font-semibold text-white">Create employee</Text>
            </Pressable>
            <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 bg-white px-3">
              <Search size={18} color="#64748b" />
              <TextInput accessibilityLabel="Search employees" placeholder="Name, phone, email or CNIC"
                placeholderTextColor="#64748b" autoCorrect={false} maxLength={100} value={filters.search}
                onChangeText={search => update({ search })} className="flex-1 py-3 text-base text-slate-900" />
            </View>
            <Choices options={categories} value={filters.category || ''} onChange={category => update({ category, designationId: '' })} />
            <Choices options={statuses} value={filters.employmentStatus || ''} onChange={employmentStatus => update({ employmentStatus })} />
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
              className="flex-row items-center gap-2 py-2">
              <SlidersHorizontal color="#0f766e" size={18} />
              <Text className="font-semibold text-teal-800">Branch and designation{filtered ? ' · Filtered' : ''}</Text>
            </Pressable>
            {expanded && <>
              <Choices options={[[ '', 'All branches'], ...branches]} value={filters.branchId || ''}
                onChange={branchId => update({ branchId, designationId: '' })} />
              {filters.category !== 'unresolved' && <Choices options={[['', 'All designations'], ...designations.map(row =>
                [row.id, row.branch_id ? row.name + ' · ' + (branches.get(row.branch_id) || 'Branch unavailable') : row.name])]}
                value={filters.designationId || ''} onChange={designationId => update({ designationId })} />}
            </>}
            {!state.error && <LoadFeedback state={state} label="Loading employees" />}
          </View>
        }
        ListEmptyComponent={!state.loading && !state.error ? <Text className="py-8 text-center text-slate-600">No employees found.</Text> : null}
        ListFooterComponent={state.error ? <LoadFeedback state={state} label="Loading employees" /> :
          state.loadingMore && <ActivityIndicator accessibilityLabel="Loading more employees" color="#0f766e" />} />
    </SafeAreaView>
  )
}
