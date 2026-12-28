import { useCallback, useState } from 'react'
import { Pressable, Text } from 'react-native'
import { Bell } from 'lucide-react-native'
import { router, useFocusEffect } from 'expo-router'
import { onInboxChange, unreadCount } from '../services/notificationService'

export default function NotificationBell({ refreshKey }) {
  const [count, setCount] = useState(null)
  useFocusEffect(useCallback(() => {
    let request
    function refresh() {
      request?.abort()
      const current = new AbortController()
      request = current
      setCount(null)
      unreadCount(current.signal).then(value => {
        if (!current.signal.aborted) setCount(value)
      }).catch(() => {
        if (!current.signal.aborted) setCount('unavailable')
      })
    }
    refresh()
    const unsubscribe = onInboxChange(refresh)
    return () => {
      unsubscribe()
      request.abort()
    }
  }, [refreshKey]))

  const failed = count === 'unavailable'
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/notifications')}
      accessibilityLabel={failed ? 'Notifications, unread count unavailable' :
        count == null ? 'Notifications' : 'Notifications, ' + count + ' unread'}
      className="h-12 w-12 items-center justify-center rounded-full bg-slate-800">
      <Bell size={24} color="white" />
      {(failed || count > 0) && (
        <Text className="absolute right-0 top-0 rounded-full bg-teal-200 px-1.5 text-xs font-bold text-teal-950">
          {failed ? '?' : count > 99 ? '99+' : count}
        </Text>
      )}
    </Pressable>
  )
}
