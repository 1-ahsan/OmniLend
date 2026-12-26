import { canViewTransfers } from '../services/transferService'
import { snapshot } from '../../auth/session'
import { useCallback, useRef, useState } from 'react'
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import DatePicker from '../../../components/DatePicker'
import LoadFeedback from '../../../components/LoadFeedback'
import SearchDropdown, { DropdownOptions } from '../../../components/SearchDropdown'
import BranchDropdown from '../../employees/components/BranchDropdown'
import { loadBranches } from '../../branches/services/branchService'
import { inventoryPage, statuses, types } from '../services/inventoryService'
import { useInventory } from '../useInventory'
import { Button, label, MovementCard, ProductCard, UnitCard } from '../components/StockCards'

async function branchChoices(signal) {
  const { rows } = await loadBranches(undefined, signal, false)
  return rows.map(row => ({ id: row.id, name: row.branch_name, code: row.branch_code }))
}

function TypeFilter({ units, value, change }) {
  const title = units ? 'Unit status' : 'Movement type'
  const choices = [{ id: '', name: 'All' }, ...(units ? statuses : types).map(id => ({ id, name: label(id) }))]
  return <SearchDropdown label={title} placeholder="All" searchLabel={title}
    value={label(value)} onSelect={item => change(item.id)}>
    {(q, choose) => <DropdownOptions rows={choices.filter(item => item.name.toLowerCase().includes(q.toLowerCase()))}
      choose={choose} selectedId={value || ''} subtitle={() => null} empty="No matches." />}
  </SearchDropdown>
}

export default function InventoryList({ kind }) {
  const overview = kind === 'overview'
  const units = kind === 'units'
  const { productId, productName, branchId, unitId } = useLocalSearchParams()
  const key = units ? 'status' : 'movementType'
  const [draft, setDraft] = useState({ productId, branchId })
  const [query, setQuery] = useState({ filters: draft, page: 1 })
  const branches = useInventory(branchChoices)
  const choices = branches.data || []
  const state = useInventory(useCallback(signal =>
    inventoryPage(kind, query.filters, query.page, signal, unitId), [kind, query, unitId]))
  const data = state.data
  const change = field => value => setDraft(old => ({ ...old, [field]: value }))
  const apply = () => setQuery({ filters: draft, page: 1 })
  const scroll = useRef(null)
  function page(number) {
    setQuery({ ...query, page: number })
    scroll.current?.scrollTo({ y: 0, animated: false })
  }
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={!!state.refreshing} onRefresh={() => {
        state.refresh()
        branches.refresh()
      }} />}>
      {overview && <View className="flex-row flex-wrap gap-2">
        <Button title="Stock units" onPress={() => router.push('/inventory/units')} />
        {canViewTransfers(snapshot().session) &&
          <Button title="Transfers" onPress={() => router.push('/inventory/transfers')} />}
        <Button title="Stock movements" onPress={() => router.push('/inventory/movements')} />
      </View>}
      {!!unitId && <Text selectable className="font-semibold text-slate-700">Unit history · {unitId}</Text>}
      {!!draft.productId && <Text className="font-semibold text-slate-700">Product · {productName || draft.productId}</Text>}
      <TextInput accessibilityLabel="Search inventory" placeholder={units ? 'Product, company, model, serial or IMEI' : 'Search products'}
        className="rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900"
        maxLength={100} value={draft.q || ''} onChangeText={change('q')} returnKeyType="search" onSubmitEditing={apply} />
      <LoadFeedback state={branches} label="Loading branches" />
      <BranchDropdown label="Branch" choices={[{ id: '', name: 'All branches' }, ...choices]}
        selected={draft.branchId || ''} onSelect={change('branchId')} />
      {!!draft.branchId && !choices.some(b => b.id === draft.branchId) && <Text>Branch · {draft.branchId}</Text>}
      {!overview && <>
        <TypeFilter units={units} value={draft[key]} change={change(key)} />
        <DatePicker label={units ? 'Received from' : 'Movement from'} value={draft.fromDate}
          maximum={draft.toDate} onChange={change('fromDate')} />
        <DatePicker label={units ? 'Received through' : 'Movement through'} value={draft.toDate}
          minimum={draft.fromDate} onChange={change('toDate')} />
      </>}
      <View className="flex-row flex-wrap gap-2">
        <Button primary title="Apply filters" onPress={apply} />
        <Button title="Clear" onPress={() => { const filters = {}; setDraft(filters); setQuery({ filters, page: 1 }) }} />
      </View>
      {draft !== query.filters && <Text className="text-amber-800">Apply filters to update results.</Text>}
      <LoadFeedback state={state} label="Loading inventory" />
      {data && <>
        <Text className="font-semibold text-slate-600">{data.total} {overview ? 'products' : units ? 'units' : 'movements'}</Text>
        {!data.rows.length && <Text className="py-6 text-center text-slate-600">No matching records.</Text>}
        {data.rows.map(row => overview
          ? <ProductCard key={row.productId} row={row} branchId={query.filters.branchId} />
          : units ? <UnitCard key={row.id} row={row} /> : <MovementCard key={row.id} row={row} branches={choices} />)}
        {data.totalPages > 0 && <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Button title="Previous" disabled={data.page <= 1} onPress={() => page(data.page - 1)} />
          <Text>Page {data.page} of {data.totalPages}</Text>
          <Button title="Next" disabled={data.page >= data.totalPages} onPress={() => page(data.page + 1)} />
        </View>}
      </>}
    </ScrollView>
  </SafeAreaView>
}
