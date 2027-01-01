import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Choice } from '../../src/modules/organizationPolicies/components/PolicyChoices'
import { LogOut } from 'lucide-react-native'
import Screen from '../../src/components/Screen'
import { useCallback, useSyncExternalStore } from 'react'
import LoadFeedback from '../../src/components/LoadFeedback'
import { useInventory as useResource } from '../../src/modules/inventory/useInventory'
import { profileFields, loadProfile } from '../../src/modules/auth/profile'
import { logout, snapshot, subscribe } from '../../src/modules/auth/session'

export default function Profile() {
  const user = useSyncExternalStore(subscribe, snapshot).session?.user
  const state = useResource(useCallback(signal => loadProfile(user, signal), [user]))
  const profile = state.data || profileFields(user)
  return (
    <Screen title="Profile">
      <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-5">
        {!!profile.name && <Text className="text-xl font-semibold text-slate-900">{profile.name}</Text>}
        <Text className="font-semibold text-teal-700">{profile.designation}</Text>
        {Object.entries({ Business: profile.business, Email: profile.email, Phone: profile.phone })
          .map(([label, value]) => value ? <View key={label} className="mt-2 gap-1">
            <Text className="text-sm text-slate-500">{label}</Text>
            <Text selectable className="text-base text-slate-900">{value}</Text>
          </View> : null)}
        <LoadFeedback state={state} label="Loading profile" />
      </View>
      <Choice label="Change password" onPress={() => router.push('/account-settings')} />
      <Pressable accessibilityRole="button" onPress={() => logout()} className="flex-row items-center justify-center gap-2 rounded-xl border border-red-200 bg-white p-4">
        <LogOut color="#b91c1c" size={20} />
        <Text className="font-semibold text-red-700">Sign out</Text>
      </Pressable>
    </Screen>
  )
}
