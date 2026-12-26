import { useCallback, useState } from 'react'
import { TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Button } from '../../src/modules/inventory/components/StockCards'
import { Pages } from '../../src/modules/inventory/components/TransferCards'
import { useInventory } from '../../src/modules/inventory/useInventory'
import { Choice, VendorCard, VendorScreen } from '../../src/modules/vendors/components/VendorViews'
import { vendorPage } from '../../src/modules/vendors/services/vendorService'

const initial = { q: '', status: 'all', page: 1 }

export default function Vendors() {
  const { status } = useLocalSearchParams()
  const [term, setTerm] = useState('')
  const [query, setQuery] = useState(() => status === 'active' ? { ...initial, status } : initial)
  const state = useInventory(useCallback(signal => vendorPage(query, signal), [query]))
  const search = () => setQuery({ ...query, q: term, page: 1 })
  return <VendorScreen state={state} filters={<>
    <TextInput accessibilityLabel="Search vendors" placeholder="Search vendors" value={term}
      className="rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900"
      onChangeText={setTerm} maxLength={100} returnKeyType="search" onSubmitEditing={search} />
    <Choice title="Vendor status" options={['all', 'active', 'inactive']} value={query.status}
      change={status => setQuery({ q: term, status, page: 1 })} />
    <View className="flex-row gap-2">
      <Button primary title="Search" onPress={search} />
      <Button title="Clear" onPress={() => { setTerm(''); setQuery(initial) }} />
    </View>
  </>}>
    {state.data?.rows.map(vendor => <VendorCard key={vendor.id} vendor={vendor}>
      <Button title="Vendor details" onPress={() => router.push({ pathname: '/vendors/[id]', params: { id: vendor.id } })} />
    </VendorCard>)}
    <Pages data={state.data} change={page => setQuery({ ...query, page })} />
  </VendorScreen>
}
