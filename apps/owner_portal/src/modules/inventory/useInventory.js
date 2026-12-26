import { useCallback, useEffect, useRef, useState } from 'react'

// Ignore late completions even when the transport cannot cancel an in-flight response.
export function useInventory(load) {
  const active = useRef(null)
  const [state, setState] = useState({ loading: true })
  const run = useCallback(async (refreshing = false) => {
    active.current?.abort()
    const request = new AbortController()
    active.current = request
    setState(old => refreshing && old.data ? { data: old.data, refreshing: true } : { loading: true })
    try {
      const data = await load(request.signal)
      if (!request.signal.aborted) setState({ data })
    } catch (error) {
      if (!request.signal.aborted) setState({ error: error.message })
    }
  }, [load])

  useEffect(() => {
    run()
    return () => active.current?.abort()
  }, [run])
  return { ...state, reload: () => run(), refresh: () => run(true) }
}
