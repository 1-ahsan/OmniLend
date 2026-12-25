import { validId } from '../branches/services/branchService.js'
import { businessDate } from './attendancePolicy.js'
import { bonusTypes, bonusVersion } from './bonusPolicy.js'
import { isMoney } from './salaryPolicy.js'

export function canManageBonus(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('bonus-policy:manage')))
}

export function canSucceed(row, latest, today) {
  return validId(row?.id) && row.id === latest?.id && row.policy_key === latest.policy_key &&
    !row.discontinued_at && !latest.discontinued_at && row.effective_to === latest.effective_to &&
    ['Current', 'Scheduled'].includes(bonusVersion(row, today))
}

export function bonusDraft(prior, designationId) {
  return {
    name: prior?.name ?? '', description: prior?.description ?? '', bonusType: prior?.bonus_type ?? '',
    calculationType: prior?.calculation_type ?? '', value: String(prior?.fixed_amount ?? prior?.percentage ?? ''),
    minimumQualifyingAmount: String(prior?.minimum_qualifying_amount ?? ''),
    designationIds: prior?.designation_ids ?? (designationId ? [designationId] : []),
    effectiveFrom: '', effectiveTo: prior?.effective_to ?? '',
  }
}

export function bonusPayload(form, { today, prior, latest, catalog }) {
  const { name, description, bonusType, calculationType, value, minimumQualifyingAmount: minimum,
    designationIds, effectiveFrom, effectiveTo } = form
  if (!businessDate(today)) throw new Error('Refresh the tenant business date.')
  if (prior !== null && !canSucceed(prior, latest, today)) throw new Error('Only the latest eligible version can be updated.')
  if (typeof name !== 'string' || !name.trim() || name.length > 120 || name.includes('\0')) throw Object.assign(new Error('Enter a name of 1–120 characters.'), { field: 'name' })
  if (typeof description !== 'string' || description.length > 500 || description.includes('\0')) throw Object.assign(new Error('Use up to 500 description characters.'), { field: 'description' })
  if (!bonusTypes.includes(bonusType)) throw Object.assign(new Error('Select a bonus category.'), { field: 'bonusType' })
  const body = { name: name.trim(), bonusType, calculationType, designationIds, effectiveFrom }
  if (description) body.description = description
  if (calculationType === 'FIXED_AMOUNT') {
    if (!isMoney(value) || !/[1-9]/.test(value)) throw Object.assign(new Error('Enter a positive amount with up to 10 whole digits and 2 decimal places.'), { field: 'value' })
    body.fixedAmount = value
  } else if (calculationType === 'PERCENTAGE') {
    if (typeof value !== 'string' || !/^\d{1,3}(\.\d{1,4})?$/.test(value) || !/[1-9]/.test(value) ||
      (parseInt(value, 10) >= 100 && !/^100(\.0+)?$/.test(value))) {
      throw Object.assign(new Error('Enter a percentage above 0 and up to 100 with at most 4 decimal places.'), { field: 'value' })
    }
    body.percentage = value
  } else throw Object.assign(new Error('Select a calculation method.'), { field: 'calculationType' })
  if (minimum !== '') {
    if (!isMoney(minimum)) throw Object.assign(new Error('Enter a nonnegative minimum with up to 10 whole digits and 2 decimal places.'), { field: 'minimumQualifyingAmount' })
    body.minimumQualifyingAmount = minimum
  }
  if (!Array.isArray(designationIds) || !designationIds.length || new Set(designationIds).size !== designationIds.length ||
    !designationIds.every(id => validId(id) && catalog.eligible.has(id))) {
    throw Object.assign(new Error('Select active designations with active branches. Remove unavailable assignments.'), { field: 'designationIds' })
  }
  if (!businessDate(effectiveFrom) || effectiveFrom < today) throw Object.assign(new Error('Enter a valid start date from ' + today + ' onward.'), { field: 'effectiveFrom' })
  if (prior && (effectiveFrom <= today || effectiveFrom <= prior.effective_from ||
    (prior.effective_to && effectiveFrom > prior.effective_to))) {
    throw Object.assign(new Error('Start after today and the previous start, no later than the previous exclusive end.'), { field: 'effectiveFrom' })
  }
  if (effectiveTo !== '') {
    if (!businessDate(effectiveTo) || effectiveTo <= effectiveFrom) throw Object.assign(new Error('The exclusive end must follow the new start. Clear it for an open end.'), { field: 'effectiveTo' })
    body.effectiveTo = effectiveTo
  } else if (prior?.effective_to) {
    // Omission can inherit a finite end. Explicit null requests an open end.
    body.effectiveTo = null
  }
  return body
}
