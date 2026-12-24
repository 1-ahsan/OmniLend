import { Pressable, Text, View } from 'react-native'
import { LogOut } from 'lucide-react-native'
import Screen from '../../src/components/Screen'
import { logout, snapshot } from '../../src/modules/auth/session'

export default function Profile() {
  const user = snapshot().session?.user
  return (
    <Screen title="Profile">
      <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-5">
        <Text className="font-medium text-teal-700">Tenant owner</Text>
        <Text className="text-lg font-semibold text-slate-900">{user?.email}</Text>
        <Text className="mt-3 text-sm text-slate-500">Tenant ID</Text>
        <Text selectable className="text-slate-800">{user?.tenantId}</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => logout()} className="flex-row items-center justify-center gap-2 rounded-xl border border-red-200 bg-white p-4">
        <LogOut color="#b91c1c" size={20} />
        <Text className="font-semibold text-red-700">Sign out</Text>
      </Pressable>
    </Screen>
  )
}
