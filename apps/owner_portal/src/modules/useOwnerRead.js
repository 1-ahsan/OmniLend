import { useCallback, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import { snapshot } from './auth/session'

// Key each visible response to its filters, focused screen and originating session.
export function useOwnerRead(session, loader, query) {
  const key = query == null ? null : JSON.stringify(query)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({})
  useFocusEffect(useCallback(() => {
    if (!key || !session || session !== snapshot().session) return
    const controller = new AbortController()
    const { signal } = controller
    const publish = value => {
      if (!signal.aborted && session === snapshot().session) setResult({ ...value, key, session, attempt })
    }
    publish({ loading: true })
    loader(JSON.parse(key), signal).then(data => publish({ data })).catch(error =>
      publish({ error: error.status === 403 ? 'Access restricted.' : error.status === 404 ?
        'Record unavailable.' : 'Unable to verify this information. Try again.' }))
    return () => controller.abort()
  }, [key, session, loader, attempt]))
  const current = key && result.session === session && result.key === key && result.attempt === attempt
  return { ...(current ? result : { loading: !!key }), reload: () => setAttempt(value => value + 1) }
}
