import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { businessDate } from '../attendancePolicy.js'
import { bonusResolution, bonusTypes, checkBonus, checkedBonuses } from '../bonusPolicy.js'
import { snapshot } from '../../auth/session.js'
import { bonusPayload, canManageBonus } from '../bonusDraft.js'
import { directory } from './salaryService.js'
import { effectiveAttendance } from './attendanceService.js'

const base = '/organization-policies/bonus-policies'
const read = (path, signal) => apiRequest(base + path, { signal, cache: 'no-store' })

export async function latestBonus(policyKey, signal) {
  if (!validId(policyKey)) throw new Error('Invalid family.')
  const { items } = await listBonuses(JSON.stringify({ policyKey, mode: 'history' }), signal)
  if (!items.length) throw new Error('Missing bonus family.')
  return items[0]
}

export async function bonusContext(key, signal = new AbortController().signal) {
  const [calendar, catalog, prior] = await Promise.all([
    effectiveAttendance('today', signal), directory('directory', signal),
    key === 'new' ? null : bonusDetail(key, signal),
  ])
  if (prior?.automatic === true) throw new Error('Use automatic bonus policies for this rule.')
  const eligible = new Map([...catalog.names].filter(([, item]) => item.is_active === true &&
    (!item.branch_id || catalog.activeBranches.has(item.branch_id))))
  const latest = prior && await latestBonus(prior.policy_key, signal)
  return { today: calendar.effectiveAt, timezone: calendar.policy.timezone, catalog: { ...catalog, eligible }, prior, latest }
}

export async function publishBonus(form, context) {
  const session = snapshot().session
  if (!canManageBonus(session)) throw Object.assign(new Error('Bonus management permission required.'), { status: 403 })
  const { prior } = context
  bonusPayload(form, context)
  const fresh = await bonusContext(prior ? prior.id : 'new')
  if (session !== snapshot().session || fresh.today !== context.today || fresh.timezone !== context.timezone ||
    fresh.prior?.effective_to !== prior?.effective_to || fresh.prior?.discontinued_at !== prior?.discontinued_at ||
    fresh.latest?.id !== context.latest?.id) {
    throw Object.assign(new Error('Calendar or family changed.'), { status: 409 })
  }
  if (form.designationIds.some(id => !fresh.catalog.eligible.has(id))) {
    throw Object.assign(new Error('A designation or branch became unavailable. Remove the assignment or reopen the form.'), { status: 400 })
  }
  const body = bonusPayload(form, fresh)
  const saved = checkBonus(await apiRequest(prior ? base + '/' + prior.id : base, {
    method: prior ? 'PUT' : 'POST', body,
  }))
  if ((prior && (saved.id === prior.id || saved.policy_key !== prior.policy_key)) ||
    saved.effective_from !== body.effectiveFrom || saved.effective_to !== (body.effectiveTo ?? null) ||
    saved.name !== body.name || saved.designation_ids.length !== body.designationIds.length ||
    !body.designationIds.every(id => saved.designation_ids.includes(id))) throw new Error('Unexpected publication result.')
  return saved
}

export async function listBonuses(key, signal) {
  const filters = JSON.parse(key)
  const { page = 1, mode = 'active', designationId, at, policyKey, bonusType } = filters
  if (!Number.isInteger(page) || page < 1 || page > 99999999 || !['active', 'inactive', 'history'].includes(mode) ||
    (at && (!businessDate(at) || mode === 'history')) || (designationId && !validId(designationId)) ||
    (policyKey && !validId(policyKey)) || (bonusType && !bonusTypes.includes(bonusType))) throw new Error('Invalid bonus filters.')
  const query = new URLSearchParams({ page: String(page), limit: '20' })
  if (mode === 'history') query.set('history', 'true')
  else query.set('active', String(mode === 'active'))
  for (const [name, value] of Object.entries({ designationId, at, policyKey, bonusType })) {
    if (value) query.set(name, value)
  }
  const data = await read('?' + query, signal)
  if (data?.page !== page || data.limit !== 20) throw new Error('Invalid bonus page.')
  const items = checkedBonuses(data.items, filters)
  if (items.length > data.limit) throw new Error('Invalid bonus page size.')
  return { ...data, items }
}

export async function effectiveBonuses(key, signal) {
  const { designationId, at } = JSON.parse(key)
  if (!validId(designationId) || (at && !businessDate(at))) throw new Error('Invalid designation or date.')
  const query = new URLSearchParams({ designationId })
  if (at) query.set('at', at)
  return bonusResolution(await read('/effective?' + query, signal), designationId, at)
}

export async function bonusDetail(id, signal) {
  if (!validId(id)) throw new Error('Invalid bonus ID.')
  const row = checkBonus(await read('/' + id, signal))
  if (row.id !== id.toLowerCase()) throw new Error('Unexpected bonus ID.')
  return row
}
