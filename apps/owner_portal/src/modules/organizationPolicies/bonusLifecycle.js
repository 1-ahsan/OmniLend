import { businessDate } from './attendancePolicy.js'
import { checkBonus, bonusVersion } from './bonusPolicy.js'
import { resetPayload } from './salaryPolicy.js'
import { validId } from '../branches/services/branchService.js'

export function nextBonusDay(today) {
  if (!businessDate(today)) throw new Error('Refresh the tenant business date.')
  return new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
}

export function resetChoices(row, family, today) {
  const tomorrow = nextBonusDay(today)
  const future = family.filter(item => bonusVersion(item, today) === 'Scheduled')
  const current = family.find(item => bonusVersion(item, today) === 'Current')
  const shorten = current && (!current.effective_to || current.effective_to > tomorrow)
  const blocked = !!(shorten && current.discontinued_at)
  return {
    preserve: !!(shorten && !blocked && current.id === row.id),
    cancel: !blocked && future.length > 0 && !future.some(item => item.discontinued_at),
  }
}

export function lifecyclePlan(row, family, today, action, options = {}) {
  checkBonus(row)
  const tomorrow = nextBonusDay(today)
  const selected = family.find(item => item.id === row.id)
  const status = bonusVersion(row, today)
  if (!selected || selected.effective_to !== row.effective_to || selected.discontinued_at !== row.discontinued_at ||
    family.some(item => item.policy_key !== row.policy_key) || !['Current', 'Scheduled'].includes(status)) {
    throw new Error('Select a current or scheduled version from the refreshed family.')
  }
  if (action === 'discontinue') {
    const end = options.effectiveTo === '' || options.effectiveTo === undefined
      ? (status === 'Scheduled' ? row.effective_from : tomorrow) : options.effectiveTo
    if (family[0].id !== row.id || row.discontinued_at) throw new Error('Only the latest unclosed version can be discontinued.')
    if (!businessDate(end) || end <= today || end < row.effective_from || (row.effective_to && end >= row.effective_to)) {
      throw new Error('Choose a date after today, on or after the start and before the existing end.')
    }
    return { body: { effectiveTo: end }, date: end, rows: [row] }
  }
  if (action !== 'reset') throw new Error('Invalid bonus action.')
  if (typeof options.reason === 'string' && options.reason.includes('\0')) throw new Error('Remove invalid characters from the reason.')
  const body = resetPayload(options)
  if (status === 'Scheduled' && body.scheduled !== 'cancel') throw new Error('Select the current version to preserve successors, or explicitly cancel scheduled versions.')
  const rows = family.filter(item => ['Current', 'Scheduled'].includes(bonusVersion(item, today)))
  return { body, date: tomorrow, rows }
}

export function checkedReset(data, row, plan) {
  const ids = data?.cancelledPolicyIds
  if (data?.policyKey !== row.policy_key || !businessDate(data.effectiveDate) || typeof data.changed !== 'boolean' ||
    !Array.isArray(ids) || !ids.every(validId) || new Set(ids).size !== ids.length ||
    (ids.length && (!data.changed || plan.body.scheduled !== 'cancel'))) throw new Error('Unexpected family reset result.')
  return data
}
