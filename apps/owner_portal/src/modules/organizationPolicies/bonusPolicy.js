import { validId } from '../branches/services/branchService.js'
import { businessDate } from './attendancePolicy.js'
import { isMoney } from './salaryPolicy.js'

export const bonusTypes = ['SALES', 'RECOVERY', 'TARGET_ACHIEVEMENT', 'OTHER']
const invalid = () => new Error('Unexpected bonus policy response.')

export function bonusVersion(row, day) {
  if (row.effective_from === row.effective_to) return 'Cancelled'
  if (!businessDate(day)) return 'Status unavailable'
  if (day < row.effective_from) return 'Scheduled'
  if (row.effective_to && day >= row.effective_to) return row.discontinued_at ? 'Discontinued' : 'Expired'
  return 'Current'
}

export function checkBonus(row) {
  if (!validId(row?.id) || !validId(row.policy_key) || !validId(row.tenant_id) ||
    typeof row.name !== 'string' || !row.name.trim() || (row.description != null && typeof row.description !== 'string') ||
    (row.created_at != null && (typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at)))) ||
    (row.created_by != null && !validId(row.created_by)) || (row.discontinued_by != null && !validId(row.discontinued_by)) ||
    !bonusTypes.includes(row.bonus_type) || !Array.isArray(row.designation_ids) ||
    (row.automatic === true ? (!['SALES', 'RECOVERY'].includes(row.bonus_type) ||
      row.designation_ids.length !== 0 || row.minimum_qualifying_amount !== null) : !row.designation_ids.length) ||
    !row.designation_ids.every(validId) || new Set(row.designation_ids).size !== row.designation_ids.length ||
    !businessDate(row.effective_from) || (row.effective_to !== null && (!businessDate(row.effective_to) ||
      row.effective_to < row.effective_from || (row.effective_to === row.effective_from && !row.discontinued_at))) ||
    (row.discontinued_at !== null && (!row.effective_to || typeof row.discontinued_at !== 'string' ||
      !Number.isFinite(Date.parse(row.discontinued_at)))) ||
    (row.minimum_qualifying_amount !== null && !isMoney(row.minimum_qualifying_amount))) throw invalid()
  if (row.calculation_type === 'FIXED_AMOUNT') {
    if (!isMoney(row.fixed_amount) || !/[1-9]/.test(row.fixed_amount) || row.percentage !== null) throw invalid()
  } else if (row.calculation_type !== 'PERCENTAGE' || row.fixed_amount !== null ||
    !['string', 'number'].includes(typeof row.percentage) || !/^\d{1,3}(\.\d{1,4})?$/.test(row.percentage) ||
    !/[1-9]/.test(row.percentage) || (parseInt(row.percentage, 10) >= 100 && !/^100(\.0+)?$/.test(row.percentage))) throw invalid()
  return row
}

export function amount(value) {
  const [whole, fraction = ''] = String(value).split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0')
}

export function bonusTerms(row) {
  return row.calculation_type === 'FIXED_AMOUNT' ? 'Fixed amount · ' + amount(row.fixed_amount) :
    'Percentage · ' + String(row.percentage).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + '%'
}

export function checkedBonuses(rows, { designationId, policyKey, bonusType } = {}) {
  if (!Array.isArray(rows)) throw invalid()
  const items = rows.map(checkBonus)
  if (new Set(items.map(row => row.id)).size !== items.length || items.some(row =>
    (designationId && !row.designation_ids.includes(designationId)) || (policyKey && row.policy_key !== policyKey) ||
    (bonusType && row.bonus_type !== bonusType))) throw invalid()
  return items
}

export function bonusResolution(data, designationId, at) {
  if (!validId(designationId)) throw invalid()
  const policies = checkedBonuses(data?.policies, { designationId })
  const configured = policies.length > 0
  if (data.configured !== configured || data.source !== (configured ? 'designation' : 'system') ||
    policies.some(row => row.effective_from === row.effective_to || (at && bonusVersion(row, at) !== 'Current'))) throw invalid()
  return { ...data, policies }
}
