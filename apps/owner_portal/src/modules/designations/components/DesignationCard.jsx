import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { ChevronRight, KeyRound } from 'lucide-react-native'

export function DesignationSummary({ item, branchName }) {
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="font-medium text-slate-600">{item.is_system ? 'System' : 'Custom'}</Text>
        <Text className={item.is_active ? 'rounded-lg bg-teal-50 px-2 py-1 text-teal-800' : 'rounded-lg bg-slate-100 px-2 py-1 text-slate-700'}>
          {item.is_active ? 'Active' : 'Inactive'}
        </Text>
      </View>
      <Text className="text-lg font-bold text-slate-900">{item.name}</Text>
      <Text className="text-slate-600">{item.branch_id ? 'Branch · ' + branchName : 'Tenant-wide'}</Text>
      <View className="flex-row items-center gap-2">
        {item.is_login_eligible && <KeyRound size={16} color="#0f766e" />}
        <Text className={item.is_login_eligible ? 'font-medium text-teal-800' : 'text-slate-600'}>
          {item.is_login_eligible ? 'Login eligible' : 'Non-login designation'}
        </Text>
      </View>
    </View>
  )
}

export default function DesignationCard({ item, branchName }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/designations/[id]', params: { id: item.id } })}
      className="mb-3 flex-row items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 active:bg-teal-50">
      <View className="flex-1"><DesignationSummary item={item} branchName={branchName} /></View>
      <ChevronRight size={20} color="#0f766e" />
    </Pressable>
  )
}
