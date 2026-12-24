import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Building2, ChevronRight, Mail, Phone } from 'lucide-react-native'

export function AccountInfo({ manager }) {
  const access = !manager.loginEligible ? 'Restricted' :
    manager.mustChangePassword ? 'Password replacement required' : 'Available'
  return (
    <View className="gap-1">
      <Text className="text-slate-700">Account · {manager.accountStatus ?? 'No linked account'}</Text>
      <Text className="font-medium text-slate-800">Sign-in · {access}</Text>
    </View>
  )
}

export function ManagerHeading({ manager }) {
  return (
    <View className="gap-1">
      <Text className="text-xl font-bold text-slate-900">{manager.name}</Text>
      <Text className="font-medium text-teal-700">{manager.designation}</Text>
    </View>
  )
}

export function Contact({ manager }) {
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <Mail size={17} color="#64748b" />
        <Text selectable className="flex-1 text-slate-700">{manager.email || 'Email unavailable'}</Text>
      </View>
      <View className="flex-row items-center gap-2">
        <Phone size={17} color="#64748b" />
        <Text selectable className="flex-1 text-slate-700">{manager.phone || 'Phone unavailable'}</Text>
      </View>
    </View>
  )
}

export default function ManagerCard({ manager }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/managers/[id]', params: { id: manager.id } })}
      className="mb-3 gap-3 rounded-2xl border border-slate-200 bg-white p-4 active:bg-teal-50">
      <ManagerHeading manager={manager} />
      <Contact manager={manager} />
      <View className="flex-row items-center gap-2">
        <Building2 size={17} color="#64748b" />
        <Text className="flex-1 text-slate-700">{manager.branch.name}</Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Text className="rounded-lg bg-teal-50 px-2 py-1 font-medium text-teal-800">Employment · {manager.employment}</Text>
        <AccountInfo manager={manager} />
      </View>
      <View className="flex-row items-center justify-between border-t border-slate-100 pt-3">
        <Text className="font-semibold text-teal-700">View details</Text>
        <ChevronRight size={18} color="#0f766e" />
      </View>
    </Pressable>
  )
}
