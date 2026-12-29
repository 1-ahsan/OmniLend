import { apiRequest } from '../../services/apiClient.js'
import { snapshot } from '../auth/session.js'
import { validId } from '../branches/services/branchService.js'
import { calendarDay } from '../../components/dateOnly.js'
import { canViewVendor, vendorDetails } from '../vendors/services/vendorService.js'

export const statuses = {
  'purchase-returns': ['pending_approval', 'approved', 'rejected'],
  purchases: ['draft', 'pending_approval', 'approved', 'received', 'rejected', 'cancelled'],
  'vendor-payments': ['pending_approval', 'approved', 'rejected'],
}

export function permitted(session, kind, history = false) {
  const user = session?.user
  if (user?.accountType !== 'tenant_owner' || !user.tenantId || session.mustChangePassword) return false
  const { permissions } = user
  const has = code => permissions == null || (Array.isArray(permissions) && permissions.includes(code))
  if (kind === 'purchase-returns') return has('purchase_return:view') && (!history || has('purchase_return:history'))
  if (kind === 'purchases') return has('purchase:view')
  return kind === 'vendor-payments' && has('vendor_payment:view') && (!history || has('vendor_payment:history'))
}

function identifier(value) {
  if (!validId(value)) throw new Error('Invalid record identifier.')
  return value
}

function check(ok) {
  if (!ok) throw new Error('Unexpected record response. Please retry.')
}

async function get(kind, path, signal, history = false) {
  const session = snapshot().session
  if (!permitted(session, kind, history)) throw new Error('Access unavailable.')
  const response = await apiRequest('/' + kind + path, { dataEnvelope: true, cache: 'no-store', signal })
  check(session === snapshot().session)
  return response
}

function paging(page) {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page.')
  return new URLSearchParams({ page: String(page), limit: '20' })
}

function unpack({ data, pagination }, page) {
  check(Array.isArray(data) && data.every(row => validId(row?.id)) &&
    pagination?.page === page && pagination.limit === 20 &&
    Number.isSafeInteger(pagination.total) && pagination.total >= 0 &&
    Number.isSafeInteger(pagination.totalPages) && pagination.totalPages >= 0)
  return { ...pagination, rows: data }
}

export async function directory(kind, filters, signal) {
  const { page, status, branchId, vendorId } = filters
  const params = paging(page)
  if (branchId) params.set('branchId', identifier(branchId))
  if (vendorId) params.set('vendorId', identifier(vendorId))
  if (status) {
    if (!statuses[kind]?.includes(status)) throw new Error('Invalid status.')
    params.set('status', status)
  }
  if (kind === 'purchases') {
    const { productId, fromDate, toDate } = filters
    const q = filters.q?.trim()
    if (q?.length > 100) throw new Error('Use at most 100 characters.')
    if (q) params.set('q', q)
    if (productId) params.set('productId', identifier(productId))
    if ((fromDate && !calendarDay(fromDate)) || (toDate && !calendarDay(toDate)) ||
      (fromDate && toDate && fromDate > toDate)) throw new Error('Choose a valid date range.')
    if (fromDate) params.set('fromDate', fromDate)
    if (toDate) params.set('toDate', toDate)
  }
  if (kind === 'purchase-returns') {
    const { purchaseId, from, to } = filters
    if (purchaseId) params.set('purchaseId', identifier(purchaseId))
    if ((from && !calendarDay(from)) || (to && !calendarDay(to)) || (from && to && from > to))
      throw new Error('Choose a valid creation date range.')
    if (from) params.set('from', from)
    if (to) params.set('to', to)
  }
  const result = unpack(await get(kind, '?' + params, signal), page)
  check(result.rows.every(row => (!vendorId || row.vendorId === vendorId) && (!branchId || row.branchId === branchId)))
  if (kind === 'purchase-returns' && filters.purchaseId)
    check(result.rows.every(row => row.purchaseId === filters.purchaseId))
  return result
}

export async function details(kind, id, signal) {
  const { data } = await get(kind, '/' + identifier(id), signal)
  if (kind === 'purchase-returns') {
    check(data?.id === id && validId(data.purchaseId) && Array.isArray(data.units) &&
      data.units.every(unit => validId(unit?.inventoryUnitId) && validId(unit.productId)))
    return data
  }
  check(data?.id === id && (kind === 'purchases'
    ? Array.isArray(data.items) && data.items.every(item => validId(item?.productId) && Array.isArray(item.units))
    : Array.isArray(data.allocations) && data.allocations.every(row => validId(row?.purchaseId))))
  return data
}

export async function historyPage(kind, id, section, page, signal) {
  const valid = kind === 'purchase-returns' ? section === 'history'
    : section === 'corrections' || (kind === 'vendor-payments' && section === 'allocations')
  if (!valid)
    throw new Error('Unknown history section.')
  const path = '/' + identifier(id) + '/' + section + '?' + paging(page)
  return unpack(await get(kind, path, signal, true), page)
}

export async function vendorNames(ids, signal) {
  const names = new Map()
  const session = snapshot().session
  if (!canViewVendor(session)) return names
  const unique = [...new Set(ids.filter(validId))]
  for (let i = 0; i < unique.length && !signal.aborted && session === snapshot().session; i += 4) {
    await Promise.all(unique.slice(i, i + 4).map(async id => {
      const vendor = await vendorDetails(id, signal).catch(() => null)
      if (vendor) names.set(id, vendor.name)
    }))
  }
  return names
}

export async function reconciliation(row, signal) {
  if (row.status !== 'approved') throw new Error('Reconciliation requires an approved return.')
  const { data } = await get('purchase-returns', '/' + identifier(row.id) + '/reconciliation', signal, true)
  check(Array.isArray(data?.changes) && data.changes.every(change => validId(change?.paymentId)))
  return data
}
