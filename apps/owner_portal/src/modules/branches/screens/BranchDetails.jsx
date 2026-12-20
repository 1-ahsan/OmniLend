import { useState } from 'react'
import BranchActions from '../components/BranchActions'
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { Pencil, ChevronRight } from 'lucide-react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BranchFeedback, BranchHeading } from '../components/BranchInfo'
import { validId } from '../services/branchService'
import { useBranches } from '../useBranches'

function timestamp(value) {
  return value ? new Date(value).toLocaleString() : null
}

function Details({ branch, disabled }) {
  const fields = [
    ['Phone', branch.branch_phone],
    ['Address', branch.branch_address],
    ['Region', branch.region],
    ['Opening date', branch.opening_date?.slice(0, 10)],
    ['Created', timestamp(branch.created_at)],
    ['Updated', timestamp(branch.updated_at)],
    ['Branch ID', branch.id],
  ]
  if (branch.deleted_at) fields.push(['Deleted', timestamp(branch.deleted_at)])
  return (
    <View className="rounded-2xl border border-slate-200 bg-white p-5">
      <BranchHeading branch={branch} />
      {!branch.deleted_at && <Pressable disabled={disabled} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/branches/edit', params: { id: branch.id } })}
        className="mt-4 flex-row items-center justify-center gap-2 rounded-xl bg-teal-50 p-3 active:bg-teal-100">
        <Pencil size={18} color="#0f766e" />
        <Text className="font-semibold text-teal-700">Edit branch</Text>
      </Pressable>}
      <View className="mt-4 border-t border-slate-100 pt-3">
        <Text className="font-medium text-slate-500">Assigned manager</Text>
        {branch.assignedManagers?.length ? branch.assignedManagers.map(person =>
          validId(person.id) ? (
            <Pressable accessibilityRole="link" disabled={disabled} key={person.id}
              onPress={() => router.navigate({ pathname: '/managers/[id]', params: { id: person.id } })}
              className="flex-row items-center gap-2 py-3">
              <Text className="flex-1 text-base font-semibold text-teal-700">{person.name}</Text>
              <ChevronRight size={18} color="#0f766e" />
            </Pressable>
          ) : <Text key={person.name}>{person.name}</Text>
        ) : <Text className="mt-1 text-base text-slate-900">{branch.manager}</Text>}
      </View>
      {fields.map(([label, value]) => (
        <View key={label} className="mt-4 gap-1 border-t border-slate-100 pt-3">
          <Text className="font-medium text-slate-500">{label}</Text>
          <Text selectable className="text-base text-slate-900">{value || '—'}</Text>
        </View>
      ))}
    </View>
  )
}

export default function BranchDetails() {
  const [busy, setBusy] = useState(false)
  const { id } = useLocalSearchParams()
  const state = useBranches(id ?? '')
  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView contentContainerStyle={{ padding: 16 }} refreshControl={state.rows && !busy ?
        <RefreshControl refreshing={state.refreshing} onRefresh={state.reload} /> : undefined}>
        <BranchFeedback state={state} />
        {state.rows && <>
          <Details branch={state.rows[0]} disabled={busy || state.refreshing} />
          <BranchActions key={state.rows[0].id + state.attempt} branch={state.rows[0]}
            refreshing={state.refreshing} busy={busy} setBusy={setBusy} />
        </>}
      </ScrollView>
    </SafeAreaView>
  )
}
