import { apiRequest } from '../../../services/apiClient.js'

export function canReadNotifications(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !!user.tenantId && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('notification:own')))
}

export const inboxFilters = ['Unread', 'All', 'Read']
const base = '/notifications'
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value))

function check(ok) {
  if (!ok) throw new Error('Unexpected notification response. Refresh and try again.')
}

export async function listNotifications(filter, page, signal) {
  check(inboxFilters.includes(filter) && Number.isSafeInteger(page) && page > 0)
  const query = '?page=' + page + '&limit=20' + (filter === 'All' ? '' : '&unread=' + (filter === 'Unread'))
  const data = await apiRequest(base + query, { signal, cache: 'no-store' })
  check(data?.page === page && data.limit === 20 && Array.isArray(data.items) && data.items.length <= 20)
  check(data.items.every(row => uuid.test(row?.id) && typeof row.title === 'string' &&
    typeof row.message === 'string' && timestamp(row.created_at) &&
    (row.read_at === null || timestamp(row.read_at))))
  return data.items.filter(row => filter === 'All' || (filter === 'Unread') === (row.read_at === null))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
}

export async function unreadCount(signal) {
  const data = await apiRequest(base + '/unread-count', { signal, cache: 'no-store' })
  check(Number.isSafeInteger(data?.unreadCount) && data.unreadCount >= 0)
  return data.unreadCount
}

const listeners = new Set()

export function onInboxChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// New arrivals can shift offsets between requests. Keep the earliest occurrence.
export function uniquePage(previous, rows) {
  const seen = new Set(previous.flat().map(row => row.id))
  return rows.filter(row => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
}

export async function markRead(id, signal) {
  const all = id === null
  check(all || uuid.test(id))
  const data = await apiRequest(base + (all ? '/read-all' : '/' + id + '/read'), { method: 'PATCH', signal })
  check(all ? Number.isSafeInteger(data?.updated) && data.updated >= 0 : data?.id === id && timestamp(data.read_at))
  if (!signal?.aborted) listeners.forEach(listener => listener())
  return data
}

export function confirmedRows(rows, filter, id, confirmation) {
  if (filter === 'Unread') return id === null ? [] : rows.filter(row => row.id !== id)
  if (id === null) return rows
  return rows.map(row => row.id === id ? { ...row, read_at: confirmation.read_at } : row)
}
