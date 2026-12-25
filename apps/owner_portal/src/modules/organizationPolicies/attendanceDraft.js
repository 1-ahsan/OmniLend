import { businessDate, storedAttendance } from './attendancePolicy.js'

export function canManageAttendance(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('attendance-policy:manage')))
}

export function draftFor(current, prior) {
  return {
    officeStart: prior?.office_start.slice(0, 5) ?? '',
    officeEnd: prior?.office_end.slice(0, 5) ?? '',
    workingDays: prior?.working_days ?? [],
    graceMinutes: prior ? String(prior.grace_minutes) : '',
    timezone: prior?.timezone ?? current.policy.timezone,
    effectiveFrom: '',
  }
}

export function localDay(timezone, instant) {
  if (!Number.isFinite(instant)) return null
  const parts = new Intl.DateTimeFormat('en', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(instant)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-')
}

function time(value, field) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw Object.assign(new Error('Enter office times in 24-hour HH:MM format.'), { field })
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
}

export function attendancePayload(form, context, prior) {
  const { officeStart, officeEnd, workingDays, timezone, effectiveFrom } = form
  const duration = time(officeEnd, 'officeEnd') - time(officeStart, 'officeStart')
  if (duration <= 0) throw Object.assign(new Error('Office end must be later on the same day.'), { field: 'officeEnd' })
  if (!Array.isArray(workingDays) || !workingDays.length || new Set(workingDays).size !== workingDays.length ||
    !workingDays.every(n => Number.isInteger(n) && n >= 1 && n <= 7)) throw Object.assign(new Error('Select one or more distinct working days.'), { field: 'workingDays' })
  const graceMinutes = Number(form.graceMinutes)
  if (!/^\d+$/.test(form.graceMinutes) || graceMinutes >= duration) {
    throw Object.assign(new Error('Enter whole grace minutes from 0 to ' + (duration - 1) + '.'), { field: 'graceMinutes' })
  }
  if (typeof timezone !== 'string' || !/^(UTC|[A-Za-z_]+\/[A-Za-z0-9_+/-]+)$/.test(timezone)) throw Object.assign(new Error('Select an IANA timezone or UTC.'), { field: 'timezone' })
  let local
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone })
    local = localDay(timezone, context.instant)
  } catch {
    throw Object.assign(new Error('Unknown timezone. Choose a supported IANA name.'), { field: 'timezone' })
  }
  if (!businessDate(effectiveFrom)) throw Object.assign(new Error('Enter a valid effective date in YYYY-MM-DD format.'), { field: 'effectiveFrom' })
  if (prior !== null) {
    storedAttendance(prior)
    if (prior.cancelled_at || prior.effective_to !== null || prior.id !== context.open?.id) throw new Error('Only the latest open version can be updated.')
    if (effectiveFrom <= prior.effective_from || effectiveFrom <= context.current.effectiveAt || (local && effectiveFrom <= local)) {
      throw Object.assign(new Error('Choose a date after the open version starts and after today in both timezones.'), { field: 'effectiveFrom' })
    }
  } else {
    if (local && effectiveFrom < local) throw Object.assign(new Error('Choose ' + local + ' or later in the selected timezone.'), { field: 'effectiveFrom' })
    if (context.rows.some(row => row.effective_from <= effectiveFrom && (!row.effective_to || effectiveFrom < row.effective_to))) {
      throw Object.assign(new Error('A policy covers this date. Choose an uncovered date or publish a successor.'), { field: 'effectiveFrom' })
    }
  }
  return { officeStart, officeEnd, workingDays: [...workingDays].sort((a, b) => a - b), graceMinutes, timezone, effectiveFrom }
}
