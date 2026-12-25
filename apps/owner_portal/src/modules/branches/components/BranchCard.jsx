import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { ChevronRight, MapPin, UserRound } from 'lucide-react-native'
import { BranchHeading } from './BranchInfo'

export default function BranchCard({ branch }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/branches/[id]', params: { id: branch.id } })}
      className="mb-3 gap-3 rounded-2xl border border-slate-200 bg-white p-4 active:bg-teal-50">
      <BranchHeading branch={branch} />
      <View className="flex-row items-center gap-2">
        <MapPin size={17} color="#64748b" />
        <Text className="flex-1 text-slate-700">{branch.region || branch.branch_address || 'Location unavailable'}</Text>
      </View>
      <View className="flex-row items-center gap-2">
        <UserRound size={17} color="#64748b" />
        <Text className="flex-1 text-slate-700">Manager · {branch.manager}</Text>
      </View>
      <View className="flex-row items-center justify-between border-t border-slate-100 pt-3">
        <Text className="font-semibold text-teal-700">View details</Text>
        <ChevronRight size={18} color="#0f766e" />
      </View>
    </Pressable>
  )
}
