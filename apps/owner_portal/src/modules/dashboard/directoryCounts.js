// These APIs return complete directories. Retain only the size of an already loaded list.
const counts = new WeakMap()

export function rememberDirectory(session, key, rows) {
  if (!session) return
  const previous = counts.get(session)
  counts.set(session, { ...previous, [key]: Array.isArray(rows) ? rows.length : null })
}

export function lastCount(session, key) {
  return counts.get(session)?.[key] ?? null
}
