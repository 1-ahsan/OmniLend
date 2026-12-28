import { ScrollView, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Landmark } from 'lucide-react-native'

export function Brand() {
  return (
    <View className="flex-row items-center gap-3">
      <View className="rounded-xl bg-teal-700 p-2"><Landmark size={24} color="white" /></View>
      <Text className="text-2xl font-bold text-slate-900">Omni<Text className="text-teal-700">Lend</Text></Text>
    </View>
  )
}

export default function Screen({ title, children, refreshControl }) {
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <ScrollView refreshControl={refreshControl}>
        <View className="mx-auto w-full max-w-xl gap-5 p-5">
          <Brand />
          <Text accessibilityRole="header" className="text-3xl font-bold text-slate-900">{title}</Text>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}
