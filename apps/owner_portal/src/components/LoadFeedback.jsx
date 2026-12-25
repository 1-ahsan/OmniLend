import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { RefreshCw } from 'lucide-react-native'

export default function LoadFeedback({ state, label }) {
  if (state.loading) return <ActivityIndicator size="large" style={{ marginTop: 48 }} color="#0f766e" accessibilityLabel={label} />
  const message = state.error || state.warning
  if (!message) return null
  return (
    <View className="mb-3 rounded-xl bg-amber-50 px-4 pt-4">
      <Text accessibilityRole="alert" className="pb-2 text-base text-amber-950">{message}</Text>
      {!state.invalid && <Pressable accessibilityRole="button" disabled={state.refreshing} onPress={state.reload}
        className="flex-row items-center gap-2 py-3">
        <RefreshCw size={16} color="#0f766e" />
        <Text className="font-semibold text-teal-700">Retry</Text>
      </Pressable>}
    </View>
  )
}
