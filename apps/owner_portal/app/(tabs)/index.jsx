import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native'
import { router, useNavigation } from 'expo-router'
import { ArrowLeftRight, Banknote, Boxes, Building2, ChevronRight, IdCard, ScrollText,
  ShieldCheck, ShoppingCart, Store, Undo2, UserCog, Users } from 'lucide-react-native'
import Screen from '../../src/components/Screen'
import { snapshot, subscribe } from '../../src/modules/auth/session'
import { canReadNotifications } from '../../src/modules/notifications/services/notificationService'
import NotificationBell from '../../src/modules/notifications/components/NotificationBell'
import { canOpenDirectory } from '../../src/modules/auth/ownerRoutes'
import { Button } from '../../src/modules/inventory/components/StockCards'
import { createDashboard, startDashboard } from '../../src/modules/dashboard/dashboard'

const icons = {
  inventory: Boxes, 'stock-transfers': ArrowLeftRight, vendors: Store, purchases: ShoppingCart,
  'vendor-payments': Banknote, 'purchase-returns': Undo2, branches: Building2, managers: UserCog,
  employees: Users, policies: ScrollText, designations: IdCard,
}

function Heading({ children }) {
  return <Text accessibilityRole="header" className="text-xl font-semibold text-slate-900">{children}</Text>
}

function Count({ state, retry }) {
  if (!state || state.loading) return <ActivityIndicator color="#0f766e" accessibilityLabel="Loading count" />
  if (state.error) return <Pressable accessibilityRole="button" onPress={retry} className="py-3">
    <Text className="font-semibold text-amber-800">Failed · Retry</Text>
  </Pressable>
  if (state.count == null) return <Text className="text-sm text-slate-500">Unavailable</Text>
  return <Text className="text-2xl font-bold text-teal-800">{state.count.toLocaleString()}</Text>
}

function Metrics({ rows }) {
  return rows.map(([label, value]) => <View key={label} className="flex-row flex-wrap justify-between gap-2">
    <Text className="text-slate-600">{label}</Text>
    <Text className="font-semibold text-slate-900">{value}</Text>
  </View>)
}

function Overview({ state, session, retry }) {
  if (!state || state.loading) return <ActivityIndicator color="#0f766e" accessibilityLabel="Loading business overview" />
  if (state.error) return <Pressable accessibilityRole="button" onPress={retry} className="p-3">
    <Text className="font-semibold text-amber-800">Business overview unavailable · Retry</Text>
  </Pressable>
  if (state.session !== session) return null
  const { businessDate, asOf, rows, branches } = state.metrics
  return <View className="gap-3">
    <Heading>Business overview</Heading>
    <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
      <Text className="font-semibold text-teal-800">{businessDate} · Karachi</Text>
      <Metrics rows={rows} />
      <Text className="text-xs text-slate-500">As of {asOf}</Text>
    </View>
    {!!branches.length && <Heading>By branch</Heading>}
    {branches.map(branch => <View key={branch.id} className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
      <Text className="text-base font-semibold text-teal-800">{branch.name}</Text>
      <Metrics rows={branch.rows} />
    </View>)}
  </View>
}

function Shortcut({ item }) {
  const Icon = icons[item.key]
  return <Pressable accessibilityRole="button" onPress={() => router.push(item.route)}
    className="flex-row items-center gap-3 border-b border-slate-100 p-4 active:bg-teal-50">
    <Icon size={20} color="#0f766e" />
    <Text className="flex-1 text-base font-medium text-slate-800">{item.key === 'vendors' ? 'Vendors' : item.title}</Text>
    <ChevronRight size={18} color="#64748b" />
  </Pressable>
}

export default function Dashboard() {
  const { ready, session } = useSyncExternalStore(subscribe, snapshot)
  const navigation = useNavigation()
  const [counts, setCounts] = useState({})
  const [badgeRefresh, setBadgeRefresh] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const generation = useRef(0)
  const board = useMemo(() => createDashboard(session, (key, value) =>
    setCounts(old => ({ ...old, [key]: value }))), [session])

  useEffect(() => {
    if (!ready || !session || session.mustChangePassword) return
    setCounts({})
    setRefreshing(false)
    const lifecycle = startDashboard(board, navigation)
    return () => {
      generation.current++
      lifecycle.stop()
    }
  }, [board, navigation, ready, session])

  async function refresh() {
    const current = ++generation.current
    setRefreshing(true)
    setBadgeRefresh(value => value + 1)
    await board.refresh()
    if (current === generation.current) setRefreshing(false)
  }

  const organization = board.items.filter(item => item.group === 'organization')
  const attention = board.items.filter(item => item.group === 'attention')
  const shortcuts = board.items.filter(item => item.group !== 'organization' || item.key === 'vendors')
  const count = item => <Count state={counts[item.key]} retry={() => board.refresh(item.key)} />

  return <Screen title="Dashboard" refreshControl={
    <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#0f766e" colors={['#0f766e']} />}>
    <View className="flex-row items-center gap-3 rounded-2xl bg-slate-900 p-4">
      <ShieldCheck size={30} color="#5eead4" />
      <View className="flex-1">
        <Text className="text-lg font-semibold text-white">Tenant owner</Text>
        <Text className="text-sm text-slate-200">{session?.user.email}</Text>
      </View>
      {canReadNotifications(session) && <NotificationBell refreshKey={badgeRefresh} />}
    </View>

    {board.hasMetrics && <Overview state={counts.metrics} session={session} retry={() => board.refresh('metrics')} />}

    {canOpenDirectory(session, '/finance') && <Button title="Explore sales, collections and cash" onPress={() => router.push('/finance')} />}

    {!!organization.length && <View className="gap-3">
      <Heading>Organization</Heading>
      <View className="flex-row flex-wrap gap-3">
        {organization.map(item => {
          const Icon = icons[item.key]
          return <View key={item.key} style={{ flexBasis: '45%', flexGrow: 1, minWidth: 120 }}
            className="justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3">
            <Pressable accessibilityRole="button" onPress={() => router.push(item.href)} className="gap-2 pb-2">
              <View className="flex-row justify-between">
                <Icon size={20} color="#0f766e" />
                <ChevronRight size={18} color="#64748b" />
              </View>
              <Text className="font-semibold text-slate-800">{item.title}</Text>
              {counts[item.key]?.cached && counts[item.key]?.count != null &&
                <Text className="text-xs text-slate-500">Cached directory count</Text>}
              {!counts[item.key]?.error && count(item)}
            </Pressable>
            {!!counts[item.key]?.error && count(item)}
          </View>
        })}
      </View>
    </View>}

    {!!attention.length && <View className="gap-3">
      <Heading>Operational attention</Heading>
      <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {attention.map(item => <View key={item.key} className="flex-row items-center gap-2 border-b border-slate-100 px-4">
          <Pressable accessibilityRole="button" onPress={() => router.push(item.href)}
            className="flex-1 flex-row items-center justify-between gap-2 py-4">
            <View className="flex-1">
              <Text className="text-base font-semibold text-slate-900">{item.title}</Text>
              <Text className="text-sm text-slate-600">{item.status === 'discrepancy' ? 'Discrepancies' : 'Pending approval'}</Text>
            </View>
            {!counts[item.key]?.error && count(item)}
            <ChevronRight size={18} color="#64748b" />
          </Pressable>
          {!!counts[item.key]?.error && count(item)}
        </View>)}
      </View>
    </View>}

    {!!shortcuts.length && <View className="gap-3">
      <Heading>Shortcuts</Heading>
      <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {shortcuts.map(item => <Shortcut key={item.key} item={item} />)}
      </View>
    </View>}
  </Screen>
}
