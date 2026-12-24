import { validId } from '../branches/services/branchService.js'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const invalid = () => new Error('Unexpected attendance policy.')

export function businessDate(value) {
  return typeof value === 'string' && /^(?!0000)\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

function minutes(time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(time)) throw invalid()
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
}

function checkZone(zone) {
  if (typeof zone !== 'string' || !zone) throw invalid()
  new Intl.DateTimeFormat('en', { timeZone: zone })
}

export function storedAttendance(row) {
  if (!validId(row?.id)) throw invalid()
  checkZone(row.timezone)
  const { working_days: week, grace_minutes: grace, effective_from: start, effective_to: end } = row
  if (row.reset_mode != null && (!['preserve', 'cancel'].includes(row.reset_mode) || !end || row.cancelled_at)) throw invalid()
  if (row.original_effective_to != null && !businessDate(row.original_effective_to)) throw invalid()
  if (row.cancelled_at != null && (typeof row.cancelled_at !== 'string' || !row.cancelled_at)) throw invalid()
  if (!businessDate(start) || (end !== null && !businessDate(end)) ||
    (row.cancelled_at ? end !== start || !Number.isFinite(Date.parse(row.cancelled_at)) : end !== null && end <= start) ||
    !Array.isArray(week) || !week.length || new Set(week).size !== week.length ||
    !week.every(n => Number.isInteger(n) && n >= 1 && n <= 7) ||
    !Number.isInteger(grace) || grace < 0 || minutes(row.office_start) + grace >= minutes(row.office_end)) throw invalid()
  return row
}

export function version(row, day) {
  if (!row.id) return 'System default'
  if (row.cancelled_at) return 'Cancelled'
  if (!businessDate(day)) return 'Status unavailable'
  if (row.effective_from > day) return 'Scheduled'
  return row.effective_to && row.effective_to <= day ? 'Expired' : 'Current'
}

export function checkedEffective(data) {
  const row = data?.policy
  if (!row || !businessDate(data.effectiveAt) || data.source !== row.source ||
    data.configured !== row.configured || row.schedule_enforced !== row.configured) throw invalid()
  if (row.source === 'tenant' && row.configured === true) {
    if (version(storedAttendance(row), data.effectiveAt) !== 'Current') throw invalid()
  } else {
    if (row.source !== 'system' || row.configured !== false || row.id !== null ||
      [row.office_start, row.office_end, row.working_days, row.grace_minutes].some(v => v !== null)) throw invalid()
    checkZone(row.timezone)
  }
  return data
}

export function resetDay(current) {
  const { policy, effectiveAt } = checkedEffective(current)
  if (!policy.id || policy.reset_mode) return null
  // Advance the API's calendar label, independent of device time and DST.
  const date = new Date(effectiveAt)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function schedule(row) {
  const grace = row.grace_minutes
  return [
    ['Office start', row.office_start?.slice(0, 5)],
    ['Office end', row.office_end?.slice(0, 5)],
    ['Working days', row.working_days?.map(n => days[n - 1]).join(', ')],
    ['Grace period', grace === null ? null : grace + (grace === 1 ? ' minute' : ' minutes')],
  ].map(([label, value]) => label + ' · ' + (value ?? 'Not set'))
}
