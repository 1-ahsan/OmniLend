import { apiRequest } from '../../../services/apiClient.js'
import { calendarDay } from '../../../components/dateOnly.js'
import { snapshot } from '../../auth/session.js'
import { validId } from '../../branches/services/branchService.js'

export const sections = {
  balance: 'Financial overview',
  ledger: 'Vendor ledger',
  advances: 'Advances',
  'outstanding-purchases': 'Outstanding purchases',
}
export const entryTypes = ['purchase_received', 'purchase_adjustment', 'purchase_return',
  'payment_approved', 'payment_reversal', 'payment_replacement']

export function canViewVendor(session, section = 'directory') {
  const user = session?.user
  if (user?.accountType !== 'tenant_owner' || !user.tenantId || session.mustChangePassword) return false
  const { permissions } = user
  const has = code => permissions == null || (Array.isArray(permissions) && permissions.includes(code))
  if (!has('vendor:view')) return false
  if (section === 'directory') return true
  return Object.hasOwn(sections, section) &&
    has(section === 'outstanding-purchases' ? 'vendor_ledger:outstanding' : 'vendor_ledger:view')
}

// Keep decimal strings exact, including amounts beyond JS safe integer precision.
export function amount(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '—'
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value).trim())
  if (!match) return '—'
  const [, sign, whole, fraction = ''] = match
  return sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0')
}

function check(ok) {
  if (!ok) throw new Error('Unexpected vendor response. Please retry.')
}

function identifier(value) {
  if (!validId(value)) throw new Error('Invalid vendor or branch identifier.')
  return value
}

function paging(page) {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page.')
  return new URLSearchParams({ page: String(page), limit: '20' })
}

function paged({ data, pagination }, page) {
  check(Array.isArray(data) && pagination?.page === page && pagination.limit === 20 &&
    Number.isSafeInteger(pagination.total) && pagination.total >= 0 &&
    Number.isSafeInteger(pagination.totalPages) && pagination.totalPages >= 0 &&
    data.every(row => validId(row?.id)))
  return { ...pagination, rows: data }
}

async function read(section, path, signal) {
  const session = snapshot().session
  if (!canViewVendor(session, section)) throw new Error('Vendor access unavailable.')
  const result = await apiRequest('/vendors' + path, { dataEnvelope: true, cache: 'no-store', signal })
  check(snapshot().session === session)
  return result
}

function vendor(row) {
  check(validId(row?.id) && row.tenantId === snapshot().session?.user.tenantId &&
    typeof row.name === 'string' && typeof row.isActive === 'boolean')
  return row
}

export async function vendorPage({ q, status = 'all', page }, signal) {
  const query = paging(page)
  if (!['all', 'active', 'inactive'].includes(status)) throw new Error('Invalid vendor status.')
  query.set('status', status)
  if (q?.trim().length > 100) throw new Error('Search must be 100 characters or fewer.')
  if (q?.trim()) query.set('q', q.trim())
  const result = paged(await read('directory', '?' + query, signal), page)
  result.rows.forEach(vendor)
  return result
}

export async function vendorDetails(id, signal) {
  const { data } = await read('directory', '/' + identifier(id), signal)
  check(data?.id === id)
  return vendor(data)
}

export async function vendorFinance(id, section, filters, signal) {
  if (!Object.hasOwn(sections, section)) throw new Error('Invalid financial section.')
  const balance = section === 'balance'
  const query = balance ? new URLSearchParams() : paging(filters.page)
  if (filters.branchId) query.set('branchId', identifier(filters.branchId))
  if (section === 'ledger') {
    const { from, to, entryType } = filters
    if ((from && !calendarDay(from)) || (to && !calendarDay(to)) || (from && to && from > to))
      throw new Error('Choose a valid date range.')
    if (from) query.set('from', from)
    if (to) query.set('to', to)
    if (entryType) {
      if (!entryTypes.includes(entryType)) throw new Error('Invalid ledger entry type.')
      query.set('entryType', entryType)
    }
  }
  const suffix = query.toString()
  const result = await read(section, '/' + identifier(id) + '/' + section + (suffix ? '?' + suffix : ''), signal)
  if (balance) {
    check(result.data?.vendorId === id)
    const branches = result.data.branchBreakdown ?? result.data.branches
    check(branches == null || (Array.isArray(branches) && branches.every(row => validId(row?.branchId))))
    return { ...result.data, branches }
  }
  const data = paged(result, filters.page)
  if (filters.branchId) check(data.rows.every(row => row.branchId === filters.branchId))
  return data
}
