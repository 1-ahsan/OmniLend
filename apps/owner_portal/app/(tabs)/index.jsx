import { Text, View } from 'react-native'
import { ShieldCheck } from 'lucide-react-native'
import Screen from '../../src/components/Screen'
import { snapshot } from '../../src/modules/auth/session'

export default function Dashboard() {
  return (
    <Screen title="Dashboard">
      <View className="gap-3 rounded-2xl bg-slate-900 p-6">
        <ShieldCheck size={32} color="#5eead4" />
        <Text className="text-xl font-semibold text-white">Tenant owner</Text>
        <Text className="text-base text-slate-200">{snapshot().session?.user.email}</Text>
      </View>
    </Screen>
  )
}
