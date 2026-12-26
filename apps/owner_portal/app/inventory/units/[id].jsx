import { useCallback } from 'react'
import { RefreshControl, ScrollView } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import LoadFeedback from '../../../src/components/LoadFeedback'
import { UnitCard } from '../../../src/modules/inventory/components/StockCards'
import { unitDetails } from '../../../src/modules/inventory/services/inventoryService'
import { useInventory } from '../../../src/modules/inventory/useInventory'

export default function UnitDetails() {
  const { id } = useLocalSearchParams()
  const state = useInventory(useCallback(signal => unitDetails(id, signal), [id]))
  return <ScrollView className="bg-slate-50" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
    refreshControl={<RefreshControl refreshing={!!state.refreshing} onRefresh={state.refresh} />}>
    <LoadFeedback state={state} label="Loading stock unit" />
    {state.data && <UnitCard row={state.data} details />}
  </ScrollView>
}
