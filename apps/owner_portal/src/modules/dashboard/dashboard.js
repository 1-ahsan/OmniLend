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
  const has = code => permissions == null || (Array.isArray(permissions) && permissions.includes(code))
  const items = []
  function add(group, key, title, route, status, path) {
    items.push({ group, key, title, route, status, path,
      href: status ? { pathname: route, params: { status } } : route })
  }
  if (has('branch:view')) add('organization', 'branches', 'Branches', '/branches')
  if (has('manager:view')) add('organization', 'managers', 'Managers', '/managers')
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
  if (['salary-policy', 'manager-limit', 'attendance-policy', 'holiday', 'bonus-policy']
    .some(resource => has(resource + ':view') || has(resource + ':manage'))) {
    add('shortcut', 'policies', 'Organization policies', '/organization-policies')
  }
  return items
}

export function readTotal(key, response) {
  const total = key === 'employees'
    ? response.pagination?.total ?? response.data?.pagination?.total ?? response.data?.total
    : response.pagination?.total
  return Number.isSafeInteger(total) && total >= 0 ? total : null
}

// Each source owns its in-flight request. Refocusing starts a new generation after blur.
export function createDashboard(session, publish, request = apiRequest) {
  const items = dashboardItems(session)
  const pending = new Map()
  function load(item) {
    const { key, path } = item
    if (!path) {
      publish(key, { count: lastCount(session, key) })
      return Promise.resolve()
    }
    if (pending.has(key)) return pending.get(key).promise
    const controller = new AbortController()
    const { signal } = controller
    const promise = Promise.resolve().then(async () => {
      if (signal.aborted) return
      try {
        const response = await request(path, { signal, cache: 'no-store', dataEnvelope: true })
        if (!signal.aborted) publish(key, { count: readTotal(key, response) })
      } catch {
        if (!signal.aborted) publish(key, { error: true })
      } finally {
        if (pending.get(key)?.controller === controller) pending.delete(key)
      }
    })
    pending.set(key, { controller, promise })
    publish(key, { loading: true })
    return promise
  }
  return {
    items,
    refresh(key) {
      return Promise.all(items.filter(item => item.group !== 'shortcut' && (!key || item.key === key)).map(load))
    },
    cancel() {
      for (const entry of pending.values()) entry.controller.abort()
      pending.clear()
    },
  }
}
