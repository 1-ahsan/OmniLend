import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { clearDraft, draftKey, readDraft, subscribeDrafts, updateDraft } from './store'

export function useOnReturn(refresh) {
  const callback = useRef(refresh)
  callback.current = refresh
  const visited = useRef(false)
  useFocusEffect(useCallback(() => {
    if (visited.current) callback.current()
    visited.current = true
  }, []))
}

export function useFormDraft(parts, initial) {
  // Bind a mounted editor to its original session even during logout transitions.
  const [session] = useState(() => draftKey())
  const key = session && session === draftKey() ? draftKey(...parts) : null
  const patch = useSyncExternalStore(subscribeDrafts, () => readDraft(key))
  const [origin, setOrigin] = useState({ key, restored: !!patch })
  if (origin.key !== key) setOrigin({ key, restored: !!patch })
  const values = { ...initial, ...patch }
  const set = update => updateDraft(key, initial, update)
  function field(name) {
    return [values[name], value => set(previous => ({ ...previous, [name]: value }))]
  }
  function clear() {
    clearDraft(key)
    setOrigin({ key, restored: false })
  }
  function discard(after) {
    if (!patch) return after?.()
    Alert.alert('Discard draft?', 'Your unsaved changes will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { clear(); after?.() } },
    ])
  }
  return { values, set, field, clear, discard, dirty: !!patch, restored: origin.restored }
}

export function DraftBar({ draft, disabled, onDiscard }) {
  if (!draft.dirty) return null
  return <View className="flex-row flex-wrap items-center justify-between gap-2">
    <Text accessibilityLiveRegion="polite" className="text-sm text-slate-600">
      {draft.restored ? 'Draft restored' : 'Draft saved for this session'}
    </Text>
    <Pressable accessibilityRole="button" disabled={disabled} onPress={() => draft.discard(onDiscard)} className="py-2">
      <Text className="font-semibold text-teal-700">Discard Draft</Text>
    </Pressable>
  </View>
}
