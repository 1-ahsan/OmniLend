import { apiRequest } from '../../../services/apiClient.js'
import { snapshot } from '../../auth/session.js'
import { loadBranches, validId } from '../../branches/services/branchService.js'
import { inventoryPage, canViewInventory } from './inventoryService.js'

export const transferStatuses = ['pending_approval', 'approved', 'in_transit', 'received',
  'cancelled', 'rejected', 'discrepancy', 'resolved']

export function canViewTransfers(session, history = false) {
  const user = session?.user
  if (user?.accountType !== 'tenant_owner' || !user.tenantId || session.mustChangePassword) return false
  const permissions = user.permissions
  return permissions == null || (Array.isArray(permissions) && permissions.includes('stock_transfer:view') &&
    (!history || permissions.includes('stock_transfer:history')))
}

function path(id) {
  if (!validId(id)) throw new Error('Invalid transfer ID.')
  return '/' + id
}

function get(suffix, signal, history = false) {
  if (!canViewTransfers(snapshot().session, history)) throw new Error('Transfer access unavailable.')
  return apiRequest('/stock-transfers' + suffix, { signal, cache: 'no-store', dataEnvelope: true })
}

function check(valid) {
  if (!valid) throw new Error('Unexpected transfer response. Please retry.')
}

function params(page) {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid transfer page.')
  return new URLSearchParams({ page: String(page), limit: '20' })
}

function paged({ data, pagination }, page) {
  check(Array.isArray(data) && pagination?.page === page && pagination.limit === 20 &&
    Number.isSafeInteger(pagination.total) && pagination.total >= 0 &&
    Number.isSafeInteger(pagination.totalPages) && pagination.totalPages >= 0)
  return { ...pagination, rows: data }
}

export async function transfers({ q, status, page }, signal) {
  const query = params(page)
  const term = q?.trim()
  if (term?.length > 150) throw new Error('Search must be 150 characters or fewer.')
  if (term) query.set('q', term)
  if (status) {
    if (!transferStatuses.includes(status)) throw new Error('Invalid transfer status.')
    query.set('status', status)
  }
  const result = paged(await get('?' + query, signal), page)
  check(result.rows.every(row => validId(row?.id) && typeof row.status === 'string'))
  return result
}

export async function transferDetails(id, signal) {
  const { data } = await get(path(id), signal)
  check(data?.id === id && Array.isArray(data.items) && Array.isArray(data.units) &&
    data.items.every(item => validId(item?.productId)) && data.units.every(unit => validId(unit?.inventoryUnitId)))
  return data
}

export async function transferEvents(id, section, page, signal) {
  if (!['history', 'receipt-attempts'].includes(section)) throw new Error('Invalid history section.')
  const result = paged(await get(path(id) + '/' + section + '?' + params(page), signal, true), page)
  check(result.rows.every(row => Number.isFinite(Date.parse(row?.createdAt)) &&
    (section === 'history' ? typeof row.newStatus === 'string' :
      validId(row.id) && ['observed', 'missing', 'unexpected', 'mismatched', 'damaged']
        .every(key => Array.isArray(row.receipt?.[key])))))
  result.rows.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.version - b.version)
  return result
}

export async function branchNames(signal) {
  const { rows } = await loadBranches(undefined, signal, false)
  return new Map(rows.map(row => [row.id, row.branch_name]))
}

export async function productNames(transfer, signal) {
  const names = new Map()
  const session = snapshot().session
  if (!transfer || !canViewInventory(session)) return names
  const ids = [...new Set([...transfer.items, ...transfer.units].map(row => row.productId))]
  // Bound concurrent lookups and retain IDs for products absent from available stock.
  for (let i = 0; i < ids.length && !signal.aborted && session === snapshot().session; i += 4) {
    await Promise.all(ids.slice(i, i + 4).map(async productId => {
      const result = await inventoryPage('overview', { productId }, 1, signal).catch(() => null)
      const product = result?.rows.find(row => row.productId === productId)
      if (product?.name) names.set(productId, product.name)
    }))
  }
  return names
}
