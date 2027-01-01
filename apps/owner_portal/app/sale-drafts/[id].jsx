import { useSyncExternalStore } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { snapshot, subscribe } from '../../src/modules/auth/session'
import { useOwnerRead } from '../../src/modules/useOwnerRead'
import { draftDetails } from '../../src/modules/finance/drafts'
import { displayTime } from '../../src/components/dateOnly'
import LoadFeedback from '../../src/components/LoadFeedback'

function CommercialTerms({ terms }) {
  return <View className="gap-2 rounded-xl bg-white p-4">
    <Text className="text-lg font-semibold">Commercial terms</Text>
    <Text>{terms.mode === 'installment' ? 'Installment' : terms.mode === 'cash' ? 'Cash' : 'Mode not selected'}</Text>
    {terms.months != null && <Text>Duration · {terms.months} months</Text>}
    {!terms.items.length && <Text>No items selected.</Text>}
    {terms.items.map((price, i) => <Text key={i}>Item {i + 1} · {price}</Text>)}
    {!terms.price ? <Text>Quote incomplete.</Text> : <Text className="font-semibold">Selling price · {terms.price}</Text>}
    {terms.schedule && <>
      <Text>Minimum down payment · {terms.minimum}</Text>
      <Text>Down payment · {terms.upfront}</Text>
      <Text>Balance · {terms.balance}</Text>
      <Text className="font-semibold">Quoted installments</Text>
      {!terms.schedule.length && <Text>No scheduled installments.</Text>}
      {terms.schedule.map(line => <Text key={line.fromMonth}>
        {line.fromMonth === line.toMonth ? 'Month ' + line.fromMonth : 'Months ' + line.fromMonth + '–' + line.toMonth} · {line.amount}
      </Text>)}
    </>}
  </View>
}

export default function DraftDetails() {
  const { id } = useLocalSearchParams()
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const state = useOwnerRead(session, draftDetails, { id })
  const row = state.data
  return <ScrollView className="bg-slate-50" refreshControl={<RefreshControl refreshing={!!state.loading} onRefresh={state.reload} />}>
    <View className="gap-3 p-5 pb-12">
      <LoadFeedback state={state} label="Loading masked draft" />
      {row && <>
        <Text className="text-xl font-semibold">Draft {row.number} · Version {row.version}</Text>
        <Text>Created · {displayTime(row.createdAt)}</Text>
        <Text>Updated · {displayTime(row.updatedAt)}</Text>
        <View className="gap-2 rounded-xl bg-white p-4">
          <Text className="font-semibold">Buyer</Text>
          <Text>{row.buyer}</Text>
          <Text className="font-semibold">Guarantors</Text>
          {!row.guarantors.length && <Text>None selected.</Text>}
          {row.guarantors.map((label, i) => <Text key={i}>{i + 1}. {label}</Text>)}
        </View>
        <CommercialTerms terms={row.terms} />
      </>}
    </View>
  </ScrollView>
}
