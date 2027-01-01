import { useState, useSyncExternalStore } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { snapshot, subscribe } from '../../src/modules/auth/session'
import { canOpenDirectory } from '../../src/modules/auth/ownerRoutes'
import { useOwnerRead } from '../../src/modules/useOwnerRead'
import { draftPage } from '../../src/modules/finance/drafts'
import { branchNames } from '../../src/modules/finance/finance'
import { Choice } from '../../src/modules/organizationPolicies/components/PolicyChoices'
import LoadFeedback from '../../src/components/LoadFeedback'
import { displayTime } from '../../src/components/dateOnly'

export default function SaleDrafts() {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const [page, change] = useState(1)
  const state = useOwnerRead(session, draftPage, { page })
  const branches = useOwnerRead(session, branchNames, canOpenDirectory(session, '/branches') ? {} : null)
  const details = canOpenDirectory(session, '/sale-drafts/detail')
  return <ScrollView className="bg-slate-50" refreshControl={<RefreshControl refreshing={!!state.loading}
    onRefresh={() => { state.reload(); branches.reload() }} />}>
    <View className="gap-3 p-5 pb-12">
      <Text className="text-slate-600">Read-only drafts across your organization. Participant identities are masked.</Text>
      {!details && <Text>Draft details require permission to view people.</Text>}
      <LoadFeedback state={branches} label="Loading branches" />
      <LoadFeedback state={state} label="Loading sale drafts" />
      {state.data?.length === 0 && <Text>{page === 1 ? 'No drafts available.' : 'No more drafts.'}</Text>}
      {state.data?.map(row => {
        const branch = branches.data?.find(item => item.id === row.branchId)
        return <View key={row.id} className="gap-2 rounded-xl bg-white p-4">
          <Text className="text-lg font-semibold">Draft {row.number} · Version {row.version}</Text>
          {!!branch && <Text>{branch.name}</Text>}
          <Text>Updated · {displayTime(row.updatedAt)}</Text>
          {details && <Choice label="View masked details" onPress={() =>
            router.push({ pathname: '/sale-drafts/[id]', params: { id: row.id } })} />}
        </View>
      })}
      {(page > 1 || state.data?.length === 20) && <View className="flex-row items-center justify-between">
        <Choice label="Previous" disabled={page === 1} onPress={() => change(page - 1)} />
        <Text>Page {page}</Text>
        <Choice label="Next" disabled={state.data?.length !== 20} onPress={() => change(page + 1)} />
      </View>}
    </View>
  </ScrollView>
}
