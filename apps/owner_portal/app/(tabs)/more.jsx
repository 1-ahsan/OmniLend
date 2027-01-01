import { permitted } from '../../src/modules/procurement/service'
import { canViewVendor } from '../../src/modules/vendors/services/vendorService'
import { canViewTransfers } from '../../src/modules/inventory/services/transferService'
import { ArrowLeftRight } from 'lucide-react-native'
import { canViewInventory } from '../../src/modules/inventory/services/inventoryService'
import { useSyncExternalStore } from 'react'
import { canOpenDirectory } from '../../src/modules/auth/ownerRoutes'
import { snapshot, subscribe } from '../../src/modules/auth/session'
import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import Screen from '../../src/components/Screen'
import { modules } from '../../src/config/modules'

export default function More() {
  const { session } = useSyncExternalStore(subscribe, snapshot)
  const available = modules.filter(([, , route]) =>
    (['/purchase-returns', '/purchases', '/vendor-payments', '/inventory', '/vendors'].includes(route) ||
      canOpenDirectory(session, route)) &&
    (route !== '/purchase-returns' || permitted(session, 'purchase-returns')) &&
    (route !== '/purchases' || permitted(session, 'purchases')) &&
    (route !== '/vendor-payments' || permitted(session, 'vendor-payments')) &&
    (route !== '/inventory' || canViewInventory(session)) &&
    (route !== '/vendors' || canViewVendor(session)))
  if (!canViewInventory(session) && canViewTransfers(session)) {
    available.push(['Stock transfers', ArrowLeftRight, '/inventory/transfers'])
  }
  return (
    <Screen title="More">
      <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {available.map(([title, Icon, route]) => (
          <Pressable key={title} accessibilityRole="button" className="flex-row items-center gap-3 border-b border-slate-100 p-4 active:bg-teal-50"
            onPress={() => router.push(route)}>
            <Icon size={21} color="#0f766e" />
            <Text className="flex-1 text-base font-medium text-slate-800">{title}</Text>
            <ChevronRight size={18} color="#64748b" />
          </Pressable>
        ))}
      </View>
    </Screen>
  )
}
