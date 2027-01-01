import { snapshot } from '../../auth/session.js'
import { canOpenDirectory } from '../../auth/ownerRoutes.js'
import { apiRequest } from '../../../services/apiClient.js'
import { checkBonus, bonusVersion } from '../bonusPolicy.js'
import { canManageBonus } from '../bonusDraft.js'
import { businessDate } from '../attendancePolicy.js'
import { listBonuses, bonusDetail } from './bonusService.js'

const base = '/organization-policies/bonus-policies'
const allowed = session => canOpenDirectory(session, '/organization-policies/automatic-bonuses')
const types = ['SALES', 'RECOVERY']
const denied = () => Object.assign(new Error('Automatic bonus policy access is unavailable.'), { status: 403 })
const stale = () => Object.assign(new Error('Review the latest bonus policy before continuing.'), { status: 409 })

export async function automaticRules(key, signal) {
  const session = snapshot().session
  const { bonusType, mode, page } = JSON.parse(key)
  if (!allowed(session) || !types.includes(bonusType) || !['active', 'history'].includes(mode)) throw denied()
  const data = await listBonuses(JSON.stringify({ bonusType, mode, page }), signal)
  if (snapshot().session !== session || data.items.some(row => row.tenant_id !== session.user.tenantId)) throw denied()
  return { items: data.items.filter(row => row.automatic === true), more: data.items.length === data.limit }
}

export function ruleBody(form, prior, today) {
  const { name, description, bonusType, calculationType, value, effectiveFrom, effectiveTo } = form
  if (prior && (prior.automatic !== true || prior.bonus_type !== bonusType || prior.discontinued_at ||
      (today && !['Current', 'Scheduled'].includes(bonusVersion(prior, today))))) throw stale()
  if (!types.includes(bonusType)) throw new Error('Choose a sales referral or recovery rule.')
  if (!name?.trim() || name.trim().length > 120) throw new Error('Enter a name of 1–120 characters.')
  if (description?.length > 500) throw new Error('Use at most 500 description characters.')
  if (!businessDate(effectiveFrom) || (today && effectiveFrom < today) ||
      (prior && (effectiveFrom <= prior.effective_from || (today && effectiveFrom <= today)))) {
    throw new Error(prior ? 'Use a future date after the previous start.' : 'Use today or a later date.')
  }
  if (effectiveTo && (!businessDate(effectiveTo) || effectiveTo <= effectiveFrom)) {
    throw new Error('The exclusive end date must be after the start.')
  }
  const body = { automatic: true, name: name.trim(), bonusType, calculationType, effectiveFrom }
  if (effectiveTo) body.effectiveTo = effectiveTo
  if (description?.trim()) body.description = description.trim()
  if (typeof value !== 'string' || !/[1-9]/.test(value)) throw new Error('Enter a positive amount or percentage.')
  if (calculationType === 'PERCENTAGE') {
    if (!/^(?:\d{1,2}(?:\.\d{1,4})?|100(?:\.0{1,4})?)$/.test(value)) {
      throw new Error('Use a percentage above 0 through 100 with up to four decimals.')
    }
    body.percentage = value
  } else if (calculationType === 'FIXED_AMOUNT' && /^\d+(?:\.\d{1,2})?$/.test(value)) {
    body.fixedAmount = value
  } else throw new Error('Enter a fixed amount with up to two decimals.')
  return body
}

export async function publishRule(form, prior, today) {
  const session = snapshot().session
  if (!allowed(session) || !canManageBonus(session)) throw denied()
  const body = ruleBody(form, prior, today)
  if (prior) {
    if (prior.tenant_id !== session.user.tenantId) throw denied()
    const row = await bonusDetail(prior.id)
    if (snapshot().session !== session || !row.automatic || row.tenant_id !== session.user.tenantId ||
        row.policy_key !== prior.policy_key || row.bonus_type !== prior.bonus_type ||
        row.effective_to !== prior.effective_to || row.discontinued_at) throw stale()
  }
  const result = await apiRequest(prior ? base + '/' + prior.id : base, { method: prior ? 'PUT' : 'POST', body })
  const saved = checkBonus(result)
  if (snapshot().session !== session || saved.tenant_id !== session.user.tenantId || saved.automatic !== true ||
      saved.bonus_type !== body.bonusType || saved.effective_from !== body.effectiveFrom ||
      (prior && (saved.id === prior.id || saved.policy_key !== prior.policy_key))) throw stale()
  return saved
}
