import { useMemo } from 'react'
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Plus, Search } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import { useBranches } from '../../branches/useBranches'
import DesignationCard from '../components/DesignationCard'
import { useDesignations } from '../useDesignations'

const scopes = [['all', 'All'], ['system', 'System'], ['custom', 'Custom'], ['tenant', 'Tenant-wide'], ['branch', 'Branch-specific']]
const statuses = [[undefined, 'All statuses'], [true, 'Active'], [false, 'Inactive']]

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

export default function DesignationList() {
  const state = useDesignations()
  const { filters, updateFilters } = state
  const branches = useBranches(undefined, false)
  const names = useMemo(() => new Map(branches.rows?.map(row => [row.id, row.branch_name])), [branches.rows])
  const showBranches = filters.scope === 'branch'
  const branchError = branches.error && (showBranches || state.rows?.some(row => row.branch_id))
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <View className="gap-3 p-4">
        <Pressable accessibilityRole="button" onPress={() => router.push('/designations/create')}
          className="flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 active:bg-teal-800">
          <Plus color="white" size={18} />
          <Text className="font-semibold text-white">Create Designation</Text>
        </Pressable>
        <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 bg-white px-3">
          <Search size={20} color="#64748b" />
          <TextInput accessibilityLabel="Search designations" placeholder="Search designations" placeholderTextColor="#64748b"
            autoCorrect={false} maxLength={100} value={filters.search} onChangeText={search => updateFilters({ search })}
            className="flex-1 py-3 text-base text-slate-900" />
        </View>
        <Choices options={scopes} value={filters.scope} onChange={scope => updateFilters({ scope, branchId: null })} />
        {showBranches && <Choices options={[[null, 'All branches'], ...names]} value={filters.branchId}
          onChange={branchId => updateFilters({ branchId })} />}
        <Choices options={statuses} value={filters.active} onChange={active => updateFilters({ active })} />
      </View>
      <FlatList key={JSON.stringify(filters)} data={state.rows ?? []} keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}
        renderItem={({ item }) => <DesignationCard item={item}
          branchName={names.get(item.branch_id) ?? (branches.loading ? 'Loading…' : 'Unavailable')} />}
        onRefresh={() => { state.refresh(); branches.reload() }} refreshing={state.refreshing}
        onEndReached={state.loadMore} onEndReachedThreshold={0.3}
        ListHeaderComponent={branchError ? <LoadFeedback state={branches} label="Loading branches" /> : null}
        ListEmptyComponent={!state.error && !state.loading ?
          <Text className="py-10 text-center text-slate-600">No designations found.</Text> : null}
        ListFooterComponent={state.loadingMore ? <ActivityIndicator color="#0f766e" accessibilityLabel="Loading more designations" /> :
          <LoadFeedback state={state} label="Loading designations" />} />
    </SafeAreaView>
  )
}
