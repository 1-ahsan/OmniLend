import { useMemo, useState } from 'react'
import { FlatList, Pressable, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Plus, Search } from 'lucide-react-native'
import { useBranches } from '../useBranches'
import { filterBranches } from '../filterBranches'
import BranchCard from '../components/BranchCard'
import { BranchFeedback } from '../components/BranchInfo'

export default function BranchList() {
  const state = useBranches()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const rows = useMemo(() => filterBranches(state.rows ?? [], query, status), [state.rows, query, status])

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <Pressable accessibilityRole="button" onPress={() => router.push('/branches/create')}
        className="mx-4 mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 active:bg-teal-800">
        <Plus size={20} color="white" />
        <Text className="text-base font-semibold text-white">Create Branch</Text>
      </Pressable>
      <FlatList data={rows} keyExtractor={item => item.id} renderItem={({ item }) => <BranchCard branch={item} />}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16 }}
        refreshing={state.refreshing} onRefresh={state.loading ? undefined : state.reload}
        ListHeaderComponent={
          <View>
            <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 bg-white px-3">
              <Search color="#64748b" size={20} />
              <TextInput accessibilityLabel="Search branches" placeholder="Search branches" placeholderTextColor="#64748b"
                autoCorrect={false} value={query} onChangeText={setQuery} className="flex-1 py-3 text-base text-slate-900" />
            </View>
            <View className="flex-row flex-wrap gap-2 py-3">
              {['', 'active', 'inactive'].map(value => (
                <Pressable key={value || 'all'} accessibilityRole="button" accessibilityState={{ selected: value === status }}
                  onPress={() => setStatus(value)} className={value === status ? 'rounded-full bg-teal-700 px-4 py-3' : 'rounded-full bg-slate-200 px-4 py-3'}>
                  <Text className={value === status ? 'font-medium capitalize text-white' : 'font-medium capitalize text-slate-700'}>{value || 'All'}</Text>
                </Pressable>
              ))}
            </View>
            <BranchFeedback state={state} />
          </View>
        }
        ListEmptyComponent={state.rows && <Text className="py-10 text-center text-base text-slate-600">
          {state.rows.length ? 'No branches match your filters.' : 'No branches available.'}
        </Text>}
      />
    </SafeAreaView>
  )
}
