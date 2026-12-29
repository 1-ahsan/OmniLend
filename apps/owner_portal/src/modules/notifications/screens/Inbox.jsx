import { useCallback, useRef, useState } from 'react'
import { Alert, FlatList, Pressable, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'
import LoadFeedback from '../../../components/LoadFeedback'
import { confirmedRows, inboxFilters, listNotifications, markRead, uniquePage } from '../services/notificationService'

function Action({ label, selected, disabled, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }}
      disabled={disabled} onPress={onPress}
      className={'rounded-xl px-4 py-3 disabled:opacity-50 ' + (selected ? 'bg-teal-700' : 'bg-white')}>
      <Text className={selected ? 'font-semibold text-white' : 'font-semibold text-teal-700'}>{label}</Text>
    </Pressable>
  )
}

export default function Inbox() {
  const [filter, setFilter] = useState(inboxFilters[0])
  const [page, setPage] = useState(1)
  const [state, setState] = useState({ loading: true, rows: [] })
  const active = useRef(null)
  const pages = useRef([])
  const busy = state.loading || state.refreshing

  const load = useCallback(async (refreshing = false, id = undefined, target = 1) => {
    if (active.current) return
    const request = new AbortController()
    active.current = request
    const { signal } = request
    setState(old => ({ rows: refreshing ? old.rows : [], loading: !refreshing, refreshing }))
    try {
      if (id !== undefined) {
        const confirmation = await markRead(id, signal)
        if (signal.aborted) return
        setState(old => ({ ...old, rows: confirmedRows(old.rows, filter, id, confirmation) }))
        if (filter === 'Unread' && id === null) target = 1
      }
      if (signal.aborted) return
      let items = await listNotifications(filter, target, signal)
      if (!signal.aborted && target > 1 && !items.length && filter === 'Unread' && id !== undefined) {
        target--
        items = await listNotifications(filter, target, signal)
      }
      if (signal.aborted) return
      const earlier = pages.current.slice(0, target - 1)
      const rows = uniquePage(earlier, items)
      pages.current = [...earlier, rows]
      setPage(target)
      setState({ rows, more: items.length === 20 })
    } catch (error) {
      if (!signal.aborted) setState(old => ({
        rows: error.status === 403 ? [] : old.rows, error: error.message,
      }))
    } finally {
      if (active.current === request) active.current = null
    }
  }, [filter])

  useFocusEffect(useCallback(() => {
    load()
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [load]))

  function confirmAll() {
    Alert.alert('Mark all as read?', 'This includes unread notifications on every page.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Mark all as read', onPress: () => load(true, null, page) },
    ])
  }

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: '#f8fafc' }}>
      <FlatList key={filter + page} data={state.rows} keyExtractor={row => row.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshing={!!state.refreshing} onRefresh={() => load(true)}
        ListHeaderComponent={<View className="gap-3">
          <View className="flex-row flex-wrap gap-2">
            {inboxFilters.map(value => (
              <Action key={value} label={value} selected={filter === value} disabled={!!busy}
                onPress={() => { if (value !== filter) { setFilter(value); setPage(1) } }} />
            ))}
          </View>
          <Action label="Mark all as read" disabled={!!busy || !!state.error} onPress={confirmAll} />
          <LoadFeedback state={{ ...state, reload: () => load() }} label="Loading notifications" />
        </View>}
        ListEmptyComponent={!busy && !state.error ? (
          <Text className="py-8 text-center text-slate-600">
            {state.more ? 'No new notifications on this page.' : page > 1 ? 'No more notifications.' : 'No notifications in this view.'}
          </Text>
        ) : null}
        renderItem={({ item }) => (
          <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
            <Text className="text-sm text-slate-500">
              {item.read_at ? 'Read' : 'Unread'} · {new Date(item.created_at).toLocaleString()}
            </Text>
            <Text className="text-lg font-semibold text-slate-900">{item.title}</Text>
            <Text className="text-base text-slate-700">{item.message}</Text>
            {!item.read_at && <Action label="Mark as read" disabled={!!busy || !!state.error} onPress={() => load(true, item.id, page)} />}
          </View>
        )}
        ListFooterComponent={<View className="flex-row flex-wrap items-center justify-between gap-2">
          <Action label="Previous" disabled={!!busy || page === 1} onPress={() => load(false, undefined, page - 1)} />
          <Text>Page {page}</Text>
          <Action label="Next" disabled={!!busy || !state.more} onPress={() => load(false, undefined, page + 1)} />
        </View>}
      />
    </SafeAreaView>
  )
}
