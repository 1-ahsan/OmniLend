import { Text, View } from 'react-native'
import LoadFeedback from '../../../components/LoadFeedback'

export function BranchHeading({ branch }) {
  const active = branch.status === 'active' && !branch.deleted_at
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="shrink text-sm font-semibold tracking-wide text-slate-500">{branch.code}</Text>
        <View className={active ? 'rounded-full bg-teal-50 px-3 py-1' : 'rounded-full bg-slate-100 px-3 py-1'}>
          <Text className={active ? 'font-medium capitalize text-teal-800' : 'font-medium capitalize text-slate-700'}>
            {branch.deleted_at ? 'Deleted' : branch.status || '—'}
          </Text>
        </View>
      </View>
      <Text className="text-xl font-bold text-slate-900">{branch.branch_name}</Text>
    </View>
  )
}

export function BranchFeedback({ state }) {
  return <LoadFeedback state={state} label="Loading branches" />
}
