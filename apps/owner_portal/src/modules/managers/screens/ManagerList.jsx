import { useMemo, useState } from 'react'
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Search, UserPlus } from 'lucide-react-native'
import LoadFeedback from '../../../components/LoadFeedback'
import ManagerCard from '../components/ManagerCard'
import { useManagers } from '../useManagers'
import { filterManagers } from '../services/managerService'

const statuses = [
  { id: '', name: 'All employment' }, { id: 'active', name: 'Active' },
  { id: 'inactive', name: 'Inactive' }, { id: 'terminated', name: 'Terminated' },
]

function Choices({ options, selected, onSelect }) {
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}>
      {options.map(({ id, name }) => (
        <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: selected === id }}
          onPress={() => onSelect(id)} className={selected === id ? 'mr-2 rounded-full bg-teal-700 px-4 py-3' : 'mr-2 rounded-full bg-slate-200 px-4 py-3'}>
          <Text className={selected === id ? 'font-medium text-white' : 'font-medium text-slate-700'}>{name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  )
}

export default function ManagerList() {
  const state = useManagers()
  const [query, setQuery] = useState('')
  const [branch, setBranch] = useState('')
  const [status, setStatus] = useState('')
  const branches = [{ id: '', name: 'All branches' }, { id: 'unassigned', name: 'Unassigned' }, ...(state.branches ?? [])]
  if (state.rows?.some(row => row.branchKey === 'unavailable')) branches.push({ id: 'unavailable', name: 'Unavailable' })
  const selected = branches.some(item => item.id === branch) ? branch : ''
  const rows = useMemo(() => filterManagers(state.rows ?? [], query, selected, status), [state.rows, query, selected, status])
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <Pressable accessibilityRole="button" onPress={() => router.push('/managers/create')}
        className="mx-4 mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 active:bg-teal-800">
        <UserPlus size={20} color="white" />
        <Text className="text-base font-semibold text-white">Create Manager</Text>
      </Pressable>
      <FlatList data={rows} keyExtractor={row => row.id} renderItem={({ item }) => <ManagerCard manager={item} />}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: 16 }}
        refreshing={state.refreshing} onRefresh={state.loading ? undefined : state.reload}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            <View className="flex-row items-center gap-2 rounded-xl border border-slate-300 bg-white px-3">
              <Search size={20} color="#64748b" />
              <TextInput accessibilityLabel="Search managers" placeholder="Search managers" placeholderTextColor="#64748b"
                autoCorrect={false} value={query} onChangeText={setQuery} className="flex-1 py-3 text-base text-slate-900" />
            </View>
            <Choices options={branches} selected={selected} onSelect={setBranch} />
            <Choices options={statuses} selected={status} onSelect={setStatus} />
            <LoadFeedback state={state} label="Loading managers" />
          </View>
        }
        ListEmptyComponent={state.rows && <Text className="py-10 text-center text-base text-slate-600">
          {state.rows.length ? 'No managers match your filters.' : 'No managers available.'}
        </Text>}
      />
    </SafeAreaView>
  )
}
