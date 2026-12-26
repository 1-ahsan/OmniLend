import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../src/components/LoadFeedback'
import { snapshot } from '../../../src/modules/auth/session'
import { Button, label } from '../../../src/modules/inventory/components/StockCards'
import { Summary, Contents, TimelineEvent, Pages, Receipt, when } from '../../../src/modules/inventory/components/TransferCards'
import { branchNames, productNames, transferDetails, transferEvents, canViewTransfers } from '../../../src/modules/inventory/services/transferService'
import { useInventory } from '../../../src/modules/inventory/useInventory'

const sections = { details: 'Details', history: 'Timeline', 'receipt-attempts': 'Inspections' }

export default function TransferDetails() {
  const { id } = useLocalSearchParams()
  const [tab, setTab] = useState('details')
  const [pages, setPages] = useState({ history: 1, 'receipt-attempts': 1 })
  const allowed = canViewTransfers(snapshot().session, true)
  const section = allowed ? tab : 'details'
  const page = pages[section]
  const state = useInventory(useCallback(signal => transferDetails(id, signal), [id]))
  const row = state.data
  const branches = useInventory(branchNames)
  const products = useInventory(useCallback(signal => productNames(row, signal), [row]))
  const historyState = useInventory(useCallback(signal => section !== 'details' && row?.id === id
    ? transferEvents(id, section, page, signal).then(result => ({ ...result, section, id })) : null, [id, section, page, row]))
  const current = historyState.data
  const events = current && (current.section !== section || current.page !== page || current.id !== id)
    ? { loading: true } : historyState
  const timeline = section === 'history'
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
    <ScrollView key={section + page} contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={!!state.refreshing} onRefresh={() => {
        state.refresh()
        branches.refresh()
      }} />}>
      <LoadFeedback state={state} label="Loading transfer" />
      {row && <>
        <Summary row={row} branches={branches.data}>
          <Text selectable>Reason · {row.reason || '—'}</Text>
          {!!row.cancellationReason && <Text>Cancellation · {row.cancellationReason}</Text>}
          {!!row.rejectionReason && <Text>Rejection · {row.rejectionReason}</Text>}
        </Summary>
        {allowed && <View className="flex-row flex-wrap gap-2">
          {Object.entries(sections).map(([key, title]) =>
            <Button key={key} title={title} primary={section === key} onPress={() => setTab(key)} />)}
        </View>}
        {section === 'details' ? <>
          <View className="gap-2 rounded-2xl bg-white p-4">
            <Text className="font-semibold text-slate-900">Lifecycle · Version {row.version}</Text>
            {['requested', 'approved', 'dispatched', 'received', 'cancelled', 'rejected', 'resolved']
              .filter(action => row[action + 'At']).map(action =>
                <Text selectable key={action}>{label(action)} · {when(row[action + 'At'])}
                  {row[action + 'By'] ? '\n' + row[action + 'By'] : ''}</Text>)}
          </View>
          <Contents transfer={row} names={products.data} />
        </> : <>
          <LoadFeedback state={events} label="Loading transfer history" />
          {events.data?.rows.length === 0 && <Text>{timeline ? 'No events recorded.' : 'No receipt inspections.'}</Text>}
          {events.data?.rows.map(event => timeline
            ? <TimelineEvent key={event.version} row={event} />
            : <Receipt key={event.id} row={event} />)}
          <Pages data={events.data} change={number => setPages({ ...pages, [section]: number })} />
        </>}
      </>}
    </ScrollView>
  </SafeAreaView>
}
