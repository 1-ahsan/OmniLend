import { Text } from 'react-native'
import { Redirect, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import { modules } from '../src/config/modules'

export default function Placeholder() {
  const { title } = useLocalSearchParams()
  const item = modules.find(([name]) => name === title)
  if (!item) return <Redirect href="/more" />
  if (item[2]) return <Redirect href={item[2]} />
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, padding: 24, backgroundColor: '#f8fafc' }}>
      <Text accessibilityRole="header" className="text-2xl font-bold text-slate-900">{title}</Text>
      <Text className="mt-3 text-base text-slate-600">This section is not available yet.</Text>
    </SafeAreaView>
  )
}
