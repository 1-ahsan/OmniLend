import { snapshot } from '../../auth/session.js'
import { apiRequest } from '../../../services/apiClient.js'
import { canManageBonus } from '../bonusDraft.js'
import { checkBonus } from '../bonusPolicy.js'
import { checkedReset, lifecyclePlan } from '../bonusLifecycle.js'
import { effectiveAttendance } from './attendanceService.js'
import { listBonuses } from './bonusService.js'
import { validId } from '../../branches/services/branchService.js'

export async function bonusFamily(policyKey, signal) {
  if (!validId(policyKey)) throw new Error('Invalid policy family.')
  const rows = []
  for (let page = 1; ; page++) {
    const { items, limit } = await listBonuses(JSON.stringify({ policyKey, mode: 'history', page }), signal)
    rows.push(...items)
    if (items.length < limit) break
  }
  if (!rows.length || new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Refresh the bonus family.')
  return rows
}

export async function changeBonus(row, family, today, action, options) {
  const session = snapshot().session
  if (row?.automatic === true || !canManageBonus(session)) throw Object.assign(new Error('Bonus management permission required.'), { status: 403 })
  const plan = lifecyclePlan(row, family, today, action, options)
  const [calendar, fresh] = await Promise.all([effectiveAttendance(), bonusFamily(row.policy_key)])
  if (session !== snapshot().session || calendar.effectiveAt !== today || fresh.length !== family.length ||
    fresh.some((item, i) => item.id !== family[i].id || item.effective_to !== family[i].effective_to ||
      item.discontinued_at !== family[i].discontinued_at)) {
    throw Object.assign(new Error('The date or family changed.'), { status: 409 })
  }
  const data = await apiRequest('/organization-policies/bonus-policies/' + row.id + '/' + action,
    { method: 'PATCH', body: plan.body })
  if (action === 'reset') return checkedReset(data, row, plan)
  const saved = checkBonus(data)
  if (saved.id !== row.id || saved.policy_key !== row.policy_key || !saved.discontinued_at ||
    saved.effective_to !== plan.date) throw new Error('Unexpected discontinuation result.')
  return { effectiveDate: saved.effective_to, changed: true, policyKey: saved.policy_key, cancelledPolicyIds: [] }
}
