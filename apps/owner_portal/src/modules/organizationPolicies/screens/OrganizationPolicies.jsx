import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Award, CalendarDays, ChevronRight, Clock, Users, Wallet } from 'lucide-react-native'

const policies = [
  ['Salary Policies', Wallet, '/organization-policies/salary'],
  ['Manager Capacity Policies', Users, '/organization-policies/manager-limits'],
  ['Attendance Policies', Clock, '/organization-policies/attendance'],
  ['Holidays', CalendarDays, '/organization-policies/holidays'],
  ['Bonus Policies', Award, '/organization-policies/bonus'],
]

export default function OrganizationPolicies() {
  return (
    <View className="flex-1 gap-3 bg-slate-50 p-5">
      {policies.map(([title, Icon, route]) => (
        <Pressable key={route} accessibilityRole="button" onPress={() => router.push(route)}
          className="flex-row items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 active:bg-teal-50">
          <Icon color="#0f766e" size={22} />
          <Text className="flex-1 text-lg font-semibold text-slate-900">{title}</Text>
          <ChevronRight color="#64748b" size={18} />
        </Pressable>
      ))}
    </View>
  )
}
