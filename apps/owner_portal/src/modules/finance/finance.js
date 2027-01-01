import { apiRequest } from '../../services/apiClient.js'
import { snapshot } from '../auth/session.js'
import { canOpenDirectory } from '../auth/ownerRoutes.js'
import { validId, loadBranches } from '../branches/services/branchService.js'
import { employeePage } from '../employees/services/employeeService.js'

const permissions = { sales: 'sale:view', payments: 'payment:view', 'cash-handovers': 'cash_handover:view' }
const invalid = () => new Error('Financial record unavailable.')
const denied = () => Object.assign(new Error('Access restricted.'), { status: 403 })

export function canRead(session, kind) {
  return canOpenDirectory(session, '/finance') && Object.hasOwn(permissions, kind) &&
    session.user.permissions.includes(permissions[kind])
}

function scope(kind) {
  const session = snapshot().session
  if (!canRead(session, kind)) throw denied()
  return session
}

function id(value) {
  if (!validId(value)) throw invalid()
  return value
}

export function money(value) {
  return typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? value : 'Unavailable'
}

async function read(session, path, signal) {
  const response = await apiRequest(path, { dataEnvelope: true, cache: 'no-store', signal })
  if (snapshot().session !== session) throw denied()
  return response
}

function record(row, session, kind) {
  if (!validId(row?.id) || !validId(row.branchId) || (row.tenantId && row.tenantId !== session.user.tenantId) ||
      typeof row.status !== 'string' || (kind === 'payments' && !validId(row.saleId))) throw invalid()
  return row
}

export async function financePage({ kind, page, overdue, lifecycle, saleId, branchId }, signal) {
  const session = scope(kind)
  if (!Number.isSafeInteger(page) || page < 1) throw invalid()
  const query = new URLSearchParams({ page: String(page), limit: '20' })
  if (kind === 'sales') {
    if (branchId) query.set('branchId', id(branchId))
    if (overdue) query.set('overdue', 'true')
    if (lifecycle) {
      if (!['awaiting_payment', 'awaiting_delivery', 'active_repayment', 'settled', 'cancelled'].includes(lifecycle)) throw invalid()
      query.set('lifecycle', lifecycle)
    }
  }
  if (kind === 'payments') {
    query.set('status', 'confirmed')
    if (saleId) query.set('saleId', id(saleId))
  }
  const { data, pagination } = await read(session, '/' + kind + '?' + query, signal)
  if (!Array.isArray(data) || data.length > 20 || pagination?.page !== page || pagination.limit !== 20 ||
      (kind === 'cash-handovers' ? typeof pagination.hasMore !== 'boolean' :
        !Number.isSafeInteger(pagination.totalPages) || pagination.totalPages < 0)) throw invalid()
  for (const row of data) {
    record(row, session, kind)
    if (kind === 'payments' && (row.status !== 'confirmed' || (saleId && saleId !== row.saleId))) throw invalid()
    if (kind === 'sales' && branchId && row.branchId !== branchId) throw invalid()
  }
  return { rows: data, more: kind === 'cash-handovers' ? pagination.hasMore : page < pagination.totalPages }
}

export async function financeDetail({ kind, recordId }, signal) {
  const session = scope(kind)
  const { data } = await read(session, '/' + kind + '/' + id(recordId), signal)
  const row = record(data, session, kind)
  if (row.id !== recordId) throw invalid()
  if (kind === 'sales' && (!Array.isArray(row.installments) || row.installments.some(line =>
    !validId(line?.id) || (Object.hasOwn(line, 'saleId') && line.saleId !== row.id) ||
    !Number.isInteger(line.installmentNo)))) throw invalid()
  return row
}

export async function financeReceipt({ kind, row }, signal) {
  const session = scope(kind)
  if (kind === 'sales' || row?.status !== 'confirmed') throw invalid()
  const { data } = await read(session, '/' + kind + '/' + id(row.id) + '/receipt', signal)
  const payment = kind === 'payments'
  if (data?.type !== (payment ? 'payment' : 'cash_handover') || data.transactionId !== row.id ||
      data.branchId !== row.branchId || data.amount !== row.amount || money(data.amount) === 'Unavailable' ||
      !data.confirmedAt || (payment ? data.saleId !== row.saleId || data.receivedBy !== row.receivedBy || !Array.isArray(data.lines) ||
        data.lines.some(item => !['down_payment', 'installment'].includes(item?.kind))
        : data.operatorId !== row.operatorId || data.receivedBy !== row.managerId)) throw invalid()
  return data
}

export async function balances({ kind, branchId, role, employeeId }, signal) {
  const session = scope(kind)
  if (!['operator', 'manager'].includes(role) || kind === 'sales' ||
      (kind === 'payments' && role !== 'operator')) throw invalid()
  const field = role + 'Id'
  const path = kind === 'payments' ? '/payments/balance' : '/cash-handovers/balances'
  const { data } = await read(session, path + '?branchId=' + id(branchId) + '&' + field + '=' + id(employeeId), signal)
  if (data?.branchId !== branchId || data[field] !== employeeId) throw invalid()
  return data
}

export async function branchNames(_, signal) {
  const session = snapshot().session
  if (!canOpenDirectory(session, '/branches')) throw denied()
  const { rows } = await loadBranches(undefined, signal, false)
  if (snapshot().session !== session) throw denied()
  return rows.map(row => ({ id: row.id, name: row.branch_name }))
}

export async function custodians({ branchId, role, page }, signal) {
  const session = snapshot().session
  if (!canOpenDirectory(session, '/employees') || !['manager', 'operator'].includes(role)) throw denied()
  const result = await employeePage({ branchId: id(branchId), category: role }, page, signal)
  if (snapshot().session !== session || result.rows.some(row => row.branchId !== branchId || row.role !== role)) throw denied()
  return { rows: result.rows.map(row => ({ id: row.id, name: row.name })), next: result.next }
}
