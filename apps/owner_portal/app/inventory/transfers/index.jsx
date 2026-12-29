import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../src/components/LoadFeedback'
import SearchDropdown, { DropdownOptions } from '../../../src/components/SearchDropdown'
import { Button, label } from '../../../src/modules/inventory/components/StockCards'
import { Pages, Summary } from '../../../src/modules/inventory/components/TransferCards'
import { transfers, transferStatuses, branchNames } from '../../../src/modules/inventory/services/transferService'
import { useInventory } from '../../../src/modules/inventory/useInventory'

const choices = [{ id: '', name: 'All statuses' }, ...transferStatuses.map(id => ({ id, name: label(id) }))]

export default function TransferDirectory() {
  const { status } = useLocalSearchParams()
  const [term, setTerm] = useState('')
  const [query, setQuery] = useState({ q: '', status: transferStatuses.includes(status) ? status : '', page: 1 })
  const state = useInventory(useCallback(signal => transfers(query, signal), [query]))
  const branches = useInventory(branchNames)
  const search = () => setQuery({ ...query, q: term, page: 1 })
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={!!state.refreshing} onRefresh={() => {
        branches.refresh()
        state.refresh()
      }} />}>
      <TextInput accessibilityLabel="Search transfers" placeholder="Transfer number, branch or product"
        className="rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900"
        value={term} onChangeText={setTerm} maxLength={150} onSubmitEditing={search} returnKeyType="search" />
      <SearchDropdown label="Transfer status" placeholder="All statuses" value={label(query.status)}
        searchLabel="Search statuses" onSelect={item => setQuery({ q: term, status: item.id, page: 1 })}>
        {(q, choose) => <DropdownOptions rows={choices.filter(item => item.name.toLowerCase().includes(q.toLowerCase()))}
          selectedId={query.status} choose={choose} subtitle={() => null} empty="No matching status." />}
      </SearchDropdown>
      <View className="flex-row gap-2">
        <Button primary title="Search" onPress={search} />
        <Button title="Clear" onPress={() => {
          setTerm('')
          setQuery({ q: '', status: '', page: 1 })
        }} />
      </View>
      <LoadFeedback state={state} label="Loading transfers" />
      {!!branches.error && <Text className="text-slate-600">Branch names unavailable. Showing IDs.</Text>}
      {state.data?.rows.length === 0 && <Text>No matching transfers.</Text>}
      {state.data?.rows.map(row => <Summary key={row.id} row={row} branches={branches.data}>
        <Button title="Transfer details" onPress={() => router.push({
          pathname: '/inventory/transfers/[id]', params: { id: row.id },
        })} />
      </Summary>)}
      <Pages data={state.data} change={page => setQuery({ ...query, page })} />
    </ScrollView>
  </SafeAreaView>
}
