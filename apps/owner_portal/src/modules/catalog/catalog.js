import { apiRequest } from '../../services/apiClient.js'
import { snapshot } from '../auth/session.js'
import { canOpenDirectory } from '../auth/ownerRoutes.js'
import { validId } from '../branches/services/branchService.js'

const denied = () => Object.assign(new Error('Catalog access is unavailable.'), { status: 403 })
const invalid = () => new Error('Catalog response unavailable. Refresh to verify the latest record.')

export function canCatalog(session, kind, action) {
  if (!canOpenDirectory(session, '/catalog') || !['product', 'installment-plan'].includes(kind) ||
      !['view', 'create', 'update', 'delete'].includes(action)) return false
  const has = grant => session.user.permissions.includes(grant)
  return has(kind + ':view') && has(kind + ':' + action)
}

function scope(kind, action = 'view') {
  const session = snapshot().session
  if (!canCatalog(session, kind, action)) throw denied()
  return session
}

function id(value) {
  if (!validId(value)) throw invalid()
  return value
}

function checked(record, session, productId, expected) {
  if (session !== snapshot().session || record?.tenantId !== session.user.tenantId ||
      !validId(record.id) || (expected && record.id !== expected) ||
      typeof record.name !== 'string' || !record.name.trim()) throw invalid()
  if (productId) {
    if (record.productId !== productId || typeof record.approvalStatus !== 'string') throw invalid()
    planPayload(record)
  } else if (typeof record.isActive !== 'boolean') throw invalid()
  return record
}

function nameOf(form, max) {
  const name = form.name?.trim()
  if (!name || name.length > max) throw new Error('Enter a name of 1–' + max + ' characters.')
  return name
}

export function productPayload(form) {
  const body = { name: nameOf(form, 180) }
  for (const key of ['company', 'model', 'description']) {
    if (form[key] == null) continue
    const value = form[key].trim()
    if (key !== 'description' && value.length > 120) throw new Error('Company and model can each use up to 120 characters.')
    body[key] = value
  }
  if (typeof form.isActive === 'boolean') body.isActive = form.isActive
  if (form.modelAttributes != null) {
    let attributes
    try { attributes = JSON.parse(form.modelAttributes) } catch { throw new Error('Use a JSON object for model attributes.') }
    if (!attributes || Array.isArray(attributes) || typeof attributes !== 'object') {
      throw new Error('Use a JSON object for model attributes.')
    }
    body.modelAttributes = attributes
  }
  return body
}

export function planPayload(form) {
  const body = { name: nameOf(form, 150) }
  for (const key of ['baseAmount', 'monthlyInstallment']) {
    const amount = form[key]
    if (typeof amount !== 'string' || !/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
      throw new Error('Use positive decimal amounts with up to ten whole digits and two decimal places.')
    }
    body[key] = amount
  }
  const count = String(form.noOfInstallments)
  if (!/^\d+$/.test(count) || Number(count) < 1 || Number(count) > 2147483647) {
    throw new Error('Installment count must be a whole number from 1 to 2147483647.')
  }
  return { ...body, noOfInstallments: Number(count) }
}

const read = (path, signal) => apiRequest(path, { cache: 'no-store', signal, dataEnvelope: true })

export async function products({ page, search, active }, signal) {
  const session = scope('product')
  if (!Number.isSafeInteger(page) || page < 1 || search.trim().length > 180 ||
      !['all', 'true', 'false'].includes(active)) throw new Error('Check the catalog filters.')
  const query = new URLSearchParams({ page: String(page), limit: '20' })
  if (search.trim()) query.set('search', search.trim())
  if (active !== 'all') query.set('isActive', active)
  const { data, pagination } = await read('/product?' + query, signal)
  if (snapshot().session !== session || !Array.isArray(data) || data.length > 20 ||
      (pagination && (pagination.page !== page || pagination.limit !== 20 ||
        !Number.isSafeInteger(pagination.totalPages)))) throw invalid()
  return { rows: data.map(row => checked(row, session)), more: pagination ? page < pagination.totalPages : data.length === 20 }
}

export async function catalogDetail(productId, planId, signal) {
  const session = scope(planId ? 'installment-plan' : 'product')
  const root = '/product/' + id(productId)
  const { data } = await read(planId ? '/installment-plans/' + id(planId) : root, signal)
  return checked(data, session, planId ? productId : null, planId || productId)
}

export async function plans(productId, signal) {
  const session = scope('installment-plan')
  const { data } = await read('/product/' + id(productId) + '/installment-plans', signal)
  if (snapshot().session !== session || !Array.isArray(data)) throw invalid()
  return data.map(row => checked(row, session, productId))
}

export async function saveCatalog({ kind, action, productId, planId, form }) {
  const session = scope(kind, action)
  const method = { create: 'POST', update: 'PUT', delete: 'DELETE' }[action]
  if (!method) throw denied()
  const plan = kind === 'installment-plan'
  const existing = action !== 'create'
  const path = plan
    ? existing ? '/installment-plans/' + id(planId) : '/product/' + id(productId) + '/installment-plans'
    : existing ? '/product/' + id(productId) : '/product'
  if (plan) id(productId)
  const body = action === 'delete' ? undefined : plan ? planPayload(form) : productPayload(form)
  const { data, message } = await apiRequest(path, { method, body, dataEnvelope: true })
  const copy = plan && action === 'update' && data?.copiedFrom === planId
  if (copy && !data.id && session === snapshot().session) {
    return { notice: 'A pending copy was created. The original plan is unchanged.' }
  }
  const expected = existing && !copy ? (plan ? planId : productId) : null
  const saved = checked(data, session, plan ? productId : null, expected)
  if (copy && saved.id === planId) throw invalid()
  const notice = copy ? 'A pending copy was created. The original plan is unchanged.'
    : action === 'delete' ? !plan && !saved.isActive ? 'Product removed or deactivated. Refresh the catalog to check its status.'
      : 'Record removed.' : plan ? 'Plan saved for review.' : 'Product saved.'
  return { saved, notice: copy ? notice : message || notice }
}
