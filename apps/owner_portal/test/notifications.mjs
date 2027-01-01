import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

const apiRequest = mock.fn()
mock.module('../src/services/apiClient.js', { namedExports: { apiRequest } })
const { canReadNotifications, listNotifications, unreadCount, markRead, uniquePage, onInboxChange } = await import('../src/modules/notifications/services/notificationService.js')
const id = '00000000-0000-0000-0000-000000000001'
const time = '2026-01-01T00:00:00Z'

test('notification filters and pagination use only the signed-in inbox', async () => {
  for (const [filter, suffix] of [['All', ''], ['Unread', '&unread=true'], ['Read', '&unread=false']]) {
    apiRequest.mock.mockImplementation(async path => {
      assert.equal(path, '/notifications?page=2&limit=20' + suffix)
      return { page: 2, limit: 20, items: [] }
    })
    assert.deepEqual(await listNotifications(filter, 2), [])
  }
})

test('badge and both read actions use the documented responses', async () => {
  apiRequest.mock.mockImplementation(async (path, options) => {
    if (path === '/notifications/unread-count') return { unreadCount: 3 }
    assert.equal(options.method, 'PATCH')
    if (path === '/notifications/read-all') return { updated: 0 }
    assert.equal(path, '/notifications/' + id + '/read')
    return { id, read_at: time }
  })
  assert.equal(await unreadCount(), 3)
  await markRead(id)
  await markRead(null)
  await assert.rejects(markRead('bad-id'))
  apiRequest.mock.mockImplementation(async () => ({ unreadCount: -1 }))
  await assert.rejects(unreadCount())
})

test('overlapping pages and repeated rows display each ID once', () => {
  const a = { id }, b = { id: 'b' }, c = { id: 'c' }
  assert.deepEqual(uniquePage([[a], [b]], [a, b, c, c]), [c])
})

test('unknown event types retain the server title and message', async () => {
  const row = { id, type: 'future.event', title: 'Update', message: 'Details', created_at: time, read_at: null }
  apiRequest.mock.mockImplementation(async () => ({ page: 1, limit: 20, items: [row] }))
  assert.deepEqual(await listNotifications('All', 1), [row])
})

test('only confirmed single and bulk reads trigger badge refresh', async () => {
  const refresh = mock.fn()
  const unsubscribe = onInboxChange(refresh)
  try {
    for (const target of [id, null]) {
      apiRequest.mock.mockImplementation(async () => { throw new Error('Offline') })
      await assert.rejects(markRead(target), /Offline/)
      apiRequest.mock.mockImplementation(async () => ({}))
      await assert.rejects(markRead(target))
    }
    assert.equal(refresh.mock.callCount(), 0)
    apiRequest.mock.mockImplementation(async () => ({ id, read_at: time }))
    await markRead(id)
    assert.equal(refresh.mock.callCount(), 1)
    apiRequest.mock.mockImplementation(async () => ({ updated: 2 }))
    await markRead(null)
    assert.equal(refresh.mock.callCount(), 2)
  } finally {
    unsubscribe()
  }
})

test('notification route and badge require an eligible owner', () => {
  const user = { accountType: 'tenant_owner', tenantId: id, permissions: ['notification:own'] }
  assert.ok(canReadNotifications({ user }))
  assert.ok(canReadNotifications({ user: { ...user, permissions: ['notification:own'] } }))
  assert.ok(!canReadNotifications({ user: { ...user, permissions: [] } }))
  assert.ok(!canReadNotifications({ user, mustChangePassword: true }))
  assert.ok(!canReadNotifications({ user: { ...user, accountType: 'tenant_manager' } }))
})

test('default inbox shows newest unread first and retains history in All and Read', async () => {
  const { inboxFilters } = await import('../src/modules/notifications/services/notificationService.js')
  assert.deepEqual(inboxFilters, ['Unread', 'All', 'Read'])
  const first = { id, title: 'A', message: 'Message', created_at: time, read_at: null }
  const second = { ...first, id: id.slice(0, -1) + '2', created_at: '2026-02-01T00:00:00Z' }
  const read = { ...first, id: id.slice(0, -1) + '3', read_at: time }
  apiRequest.mock.mockImplementation(async () => ({ page: 1, limit: 20, items: [first, read, second] }))
  assert.deepEqual(await listNotifications(inboxFilters[0], 1), [second, first])
  assert.equal((await listNotifications('All', 1)).length, 3)
  assert.deepEqual(await listNotifications('Read', 1), [read])
})

test('confirmed read removes only the selected unread row and updates All without deletion', async () => {
  const { confirmedRows } = await import('../src/modules/notifications/services/notificationService.js')
  const rows = [{ id, read_at: null }, { id: 'other', read_at: null }]
  apiRequest.mock.mockImplementation(async () => ({ id, read_at: time }))
  const confirmation = await markRead(id)
  assert.deepEqual(confirmedRows(rows, 'Unread', id, confirmation), [rows[1]])
  assert.equal(confirmedRows(rows, 'All', id, confirmation)[0].read_at, time)
  assert.deepEqual(confirmedRows(rows, 'Unread', null, { updated: 2 }), [])
  assert.equal(rows[0].read_at, null)
})
