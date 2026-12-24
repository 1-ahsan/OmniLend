import { useRef } from 'react'
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native'
import { CircleCheck, PauseCircle } from 'lucide-react-native'
import { snapshot } from '../../auth/session'
import { changeDesignationStatus } from '../services/designationService'
import { refreshDesignations } from '../useDesignations'

export default function DesignationActions({ item, refreshing, busy, onBusy, branchWarning }) {
  const locked = useRef(false)
  if (item.is_system !== false || typeof item.is_active !== 'boolean') return null
  const activate = !item.is_active
  const label = activate ? 'Reactivate Designation' : 'Deactivate Designation'
  const Icon = activate ? CircleCheck : PauseCircle
  const consequence = activate
    ? 'This restores the designation. Employee assignment still requires an eligible branch and salary within the effective range.'
    : 'This blocks new assignments and may prevent employee reactivation. Active employees using this designation will block the change. Employee history and salary policies are preserved.'

  async function submit() {
    const session = snapshot().session
    if (!session || locked.current || busy || refreshing) return
    locked.current = true
    onBusy(true)
    try {
      await changeDesignationStatus(item, activate)
      if (session !== snapshot().session) return
      refreshDesignations(item.id)
      Alert.alert(activate ? 'Designation reactivated' : 'Designation deactivated')
    } catch (error) {
      if (session !== snapshot().session || error.status === 401) return
      if (error.status === 409) refreshDesignations(item.id)
      Alert.alert('Designation status', error.message)
    } finally {
      locked.current = false
      onBusy(false)
    }
  }

  function confirm() {
    Alert.alert(label + '?', [item.name, consequence, branchWarning].filter(Boolean).join('\n\n'), [
      { text: 'Cancel', style: 'cancel' },
      { text: label, style: activate ? 'default' : 'destructive', onPress: submit },
    ])
  }

  return (
    <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-slate-900">Designation Actions</Text>
      <Pressable accessibilityRole="button" disabled={busy || refreshing} onPress={confirm}
        className={activate ? 'flex-row items-center justify-center gap-2 rounded-xl bg-teal-700 p-3 disabled:opacity-50' :
          'flex-row items-center justify-center gap-2 rounded-xl bg-red-700 p-3 disabled:opacity-50'}>
        {busy ? <ActivityIndicator color="white" /> : <Icon size={18} color="white" />}
        <Text className="font-semibold text-white">{busy ? 'Updating…' : label}</Text>
      </Pressable>
    </View>
  )
}
