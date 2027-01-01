import { canOpenDirectory } from '../auth/ownerRoutes.js'
import { ownerMetrics, canReadMetrics } from './metrics.js'
import { apiRequest } from '../../services/apiClient.js'
import { canViewInventory } from '../inventory/services/inventoryService.js'
import { canViewTransfers } from '../inventory/services/transferService.js'
import { canViewVendor } from '../vendors/services/vendorService.js'
import { permitted } from '../procurement/service.js'
import { lastCount } from './directoryCounts.js'

const attention = [
  ['stock-transfers', 'Stock transfers', 'discrepancy', '/inventory/transfers'],
  ['purchases', 'Purchases', 'pending_approval', '/purchases'],
  ['vendor-payments', 'Vendor payments', 'pending_approval', '/vendor-payments'],
  ['purchase-returns', 'Purchase returns', 'pending_approval', '/purchase-returns'],
]

export function dashboardItems(session) {
  const user = session?.user
  if (user?.accountType !== 'tenant_owner' || !user.tenantId || session.mustChangePassword) return []
  const { permissions } = user
  const has = code => (Array.isArray(permissions) && permissions.includes(code))
  const items = []
  function add(group, key, title, route, status, path) {
    items.push({ group, key, title, route, status, path,
      href: status ? { pathname: route, params: { status } } : route })
  }
  const overview = has('branch:view') ? '/branch/overview' : null
  if (overview) add('organization', 'branches', 'Branches', '/branches', null, overview)
  if (has('manager:view')) add('organization', 'managers', overview ? 'Assigned managers' : 'Managers', '/managers', null, overview)
  if (has('employee:view')) add('organization', 'employees', 'Employees', '/employees', null, '/employees?page=1&limit=1')
  if (canViewVendor(session)) add('organization', 'vendors', 'Active vendors', '/vendors', 'active',
    '/vendors?status=active&page=1&limit=1')
  for (const [key, title, status, route] of attention) {
    if (key === 'stock-transfers' ? canViewTransfers(session) : permitted(session, key)) {
      add('attention', key, title, route, status, '/' + key + '?status=' + status + '&page=1&limit=1')
    }
  }
  if (canViewInventory(session)) add('shortcut', 'inventory', 'Inventory', '/inventory')
  if (has('designation:view')) add('shortcut', 'designations', 'Designations', '/designations')
  if (canOpenDirectory(session, '/organization-policies')) {
    add('shortcut', 'policies', 'Organization policies', '/organization-policies')
  }
  return items
}

export function readTotal(key, response) {
  if (key === 'branches' || key === 'managers') {
    const count = response.data?.[key === 'branches' ? 'totalBranches' : 'assignedManagers']
    return Number.isSafeInteger(count) && count >= 0 ? count : null
  }
  const total = key === 'employees'
    ? response.pagination?.total ?? response.data?.pagination?.total ?? response.data?.total
    : response.pagination?.total
  return Number.isSafeInteger(total) && total >= 0 ? total : null
}

// Each source owns its in-flight request. Refocusing starts a new generation after blur.
export function createDashboard(session, publish, request = apiRequest) {
  const items = dashboardItems(session)
  const sources = canReadMetrics(session)
    ? [...items, { key: 'metrics', path: '/dashboard' }] : items
  const pending = new Map()
  function load({ key, path }) {
    if (!path) {
      publish(key, { count: lastCount(session, key), cached: true })
      return Promise.resolve()
    }
    if (pending.has(path)) return pending.get(path).promise
    const targets = sources.filter(item => item.path === path)
    const controller = new AbortController()
    const { signal } = controller
    const promise = Promise.resolve().then(async () => {
      if (signal.aborted) return
      try {
        if (path === '/dashboard') {
          const data = await request(path, { signal, cache: 'no-store', flat: true })
          if (!signal.aborted) publish(key, { metrics: ownerMetrics(session, data), session })
          return
        }
        const response = await request(path, { signal, cache: 'no-store', dataEnvelope: true })
        if (!signal.aborted) {
          for (const target of targets) publish(target.key, { count: readTotal(target.key, response) })
        }
      } catch (error) {
        if (!signal.aborted) {
          for (const target of targets) {
            const count = lastCount(session, target.key)
            // A full manager list includes unassigned managers. Never substitute it here.
            publish(target.key, target.key === 'branches' && count != null && !error.status
              ? { count, cached: true } : { error: true })
          }
        }
      } finally {
        if (pending.get(path)?.controller === controller) pending.delete(path)
      }
    })
    pending.set(path, { controller, promise })
    for (const target of targets) publish(target.key, { loading: true })
    return promise
  }
  return {
    items,
    hasMetrics: canReadMetrics(session),
    refresh(key) {
      return Promise.all(sources.filter(item => item.group !== 'shortcut' && (!key || item.key === key)).map(load))
    },
    cancel() {
      for (const entry of pending.values()) entry.controller.abort()
      pending.clear()
    },
  }
}

// Login and restoration can mount the tab before its navigator sends a focus event.
export function startDashboard(board, navigation) {
  let active = true
  const initial = board.refresh()
  const offBlur = navigation.addListener('blur', () => {
    active = false
    board.cancel()
  })
  const offFocus = navigation.addListener('focus', () => {
    if (active) return
    active = true
    board.refresh()
  })
  return {
    initial,
    stop() {
      offBlur()
      offFocus()
      board.cancel()
    },
  }
}
