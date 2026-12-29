import { apiRequest } from '../../../services/apiClient.js'
import { calendarDay } from '../../../components/dateOnly.js'
import { snapshot } from '../../auth/session.js'
import { validId } from '../../branches/services/branchService.js'

export const statuses = ['AVAILABLE', 'RESERVED', 'SOLD', 'IN_TRANSIT', 'DAMAGED', 'LOST', 'RETURNED_TO_VENDOR']
export const types = ['RECEIVED', 'RETURNED_TO_VENDOR', 'TRANSFER_RESERVED', 'TRANSFER_RELEASED',
  'TRANSFER_DISPATCHED', 'TRANSFER_RECEIVED', 'TRANSFER_DAMAGED', 'TRANSFER_LOST']

export function canViewInventory(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !!user.tenantId && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('inventory:view')))
}

function id(value) {
  if (!validId(value)) throw new Error('Invalid inventory identifier.')
  return value
}

export function inventoryQuery(kind, filters, page) {
  if (!['overview', 'units', 'movements'].includes(kind) || !Number.isSafeInteger(page) || page < 1)
    throw new Error('Invalid inventory page.')
  const params = new URLSearchParams({ page: String(page), limit: '20' })
  for (const key of ['branchId', 'productId']) if (filters[key]) params.set(key, id(filters[key]))
  const q = filters.q?.trim()
  if (q?.length > 100) throw new Error('Use at most 100 search characters.')
  if (q) params.set('q', q)
  if (kind !== 'overview') {
    const key = kind === 'units' ? 'status' : 'movementType'
    if (filters[key]) {
      if (!(kind === 'units' ? statuses : types).includes(filters[key])) throw new Error('Invalid inventory filter.')
      params.set(key, filters[key])
    }
    for (const date of ['fromDate', 'toDate']) {
      if (!filters[date]) continue
      if (!calendarDay(filters[date])) throw new Error('Choose a valid date.')
      params.set(date, filters[date])
    }
    if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate)
      throw new Error('Start date must precede or match end date.')
  }
  return params.toString()
}

function read(path, signal) {
  if (!canViewInventory(snapshot().session)) throw new Error('Inventory access unavailable.')
  return apiRequest('/inventory' + path, { signal, cache: 'no-store', dataEnvelope: true })
}

export async function unitDetails(unitId, signal) {
  const { data } = await read('/units/' + id(unitId), signal)
  if (data?.id !== unitId) throw new Error('Unexpected stock unit response.')
  return data
}

export async function inventoryPage(kind, filters, page, signal, unitId) {
  const query = inventoryQuery(kind, filters, page)
  const path = kind === 'overview' ? '' : kind === 'units' ? '/units' :
    unitId === undefined ? '/movements' : '/units/' + id(unitId) + '/movements'
  const { data, pagination: info } = await read(path + '?' + query, signal)
  if (info?.page !== page || info.limit !== 20 || !Number.isInteger(info.total) || info.total < 0 ||
      !Number.isInteger(info.totalPages) || info.totalPages < 0 || !Array.isArray(data) || data.length > 20 ||
      !data.every(row => kind === 'overview'
        ? validId(row?.productId) && Array.isArray(row.branches) && row.branches.every(b => validId(b?.branchId))
        : validId(row?.id) && (kind !== 'movements' || unitId === undefined || row.unitId === unitId)))
    throw new Error('Unexpected inventory response. Try again.')
  return { rows: data, ...info }
}
