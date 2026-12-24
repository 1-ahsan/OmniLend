// Only the changed input fields live here. No session object or API response is stored.
let generation = 0
let owner = null
const entries = new Map()
const listeners = new Set()

function notify() {
  for (const listener of listeners) listener()
}

export function startDraftSession(user) {
  generation++
  owner = user?.tenantId && user.id ? [user.tenantId, user.id] : null
  entries.clear()
  notify()
}

export function subscribeDrafts(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function draftKey(...parts) {
  return owner && JSON.stringify([generation, ...owner, ...parts])
}

export function readDraft(key) {
  return entries.get(key)
}

export function clearDraft(key) {
  if (entries.delete(key)) notify()
}

export function updateDraft(key, initial, update) {
  if (!owner || !key || JSON.parse(key)[0] !== generation) return
  const values = { ...initial, ...entries.get(key) }
  const next = typeof update === 'function' ? update(values) : update
  const changes = {}
  for (const field of Object.keys(initial)) {
    if (/password|token|credential|secret|passcode/i.test(field)) continue
    const value = next[field]
    if (JSON.stringify(initial[field]) === JSON.stringify(value)) continue
    if (field === 'selected' && value && typeof value === 'object') {
      changes[field] = { id: value.id, name: value.name }
    } else if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) {
      changes[field] = value
    } else if (Array.isArray(value) && value.every(item => ['string', 'number'].includes(typeof item))) {
      changes[field] = [...value]
    }
  }
  if (!Object.keys(changes).length) return clearDraft(key)
  entries.set(key, changes)
  notify()
}
