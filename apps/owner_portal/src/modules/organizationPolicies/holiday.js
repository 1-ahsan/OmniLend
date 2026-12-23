import { businessDate } from './attendancePolicy.js'
import { validId } from '../branches/services/branchService.js'

export function canManageHolidays(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !session.mustChangePassword &&
    (user.permissions == null || (Array.isArray(user.permissions) && user.permissions.includes('holiday:manage')))
}

function field(value, label, max = 500) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) {
    throw Object.assign(new Error('Enter a nonblank ' + label + ' of up to ' + max + ' characters.'), { field: label })
  }
  return value.trim()
}

export function holidayStatus(row, day) {
  if (row.cancelled_at) return 'Cancelled'
  if (!businessDate(day)) return 'Status unavailable'
  if (row.holiday_date === day) return 'Today'
  return row.holiday_date < day ? 'Past' : 'Upcoming'
}

export function checkHoliday(row) {
  if (!validId(row?.id) || !businessDate(row.holiday_date) ||
    (row.cancelled_at !== null && (typeof row.cancelled_at !== 'string' || !Number.isFinite(Date.parse(row.cancelled_at)))) ||
    (row.cancelled_at === null && row.cancellation_reason != null)) throw new Error('Invalid holiday response.')
  field(row.name, 'name', 120)
  if (row.description != null) field(row.description, 'description')
  if (row.cancelled_at) field(row.cancellation_reason, 'cancellation reason')
  return row
}

export function holidayBody(form, today, row) {
  if (!businessDate(today)) throw new Error('Refresh the tenant business date.')
  if (row) {
    if (!['Today', 'Upcoming'].includes(holidayStatus(checkHoliday(row), today))) throw new Error('This holiday cannot be cancelled.')
    return { cancellationReason: field(form.cancellationReason, 'cancellation reason') }
  }
  const { holidayDate, description } = form
  if (!businessDate(holidayDate) || holidayDate < today) throw Object.assign(new Error('Choose a valid holiday date on or after ' + today + '.'), { field: 'holidayDate' })
  const body = { holidayDate, name: field(form.name, 'name', 120) }
  if (description != null && description !== '') body.description = field(description, 'description')
  return body
}

export function holidayQuery({ page = 1, from = '', to = '', includeCancelled = false }) {
  if (!Number.isInteger(page) || page < 1 || page > 99999999 || typeof includeCancelled !== 'boolean' ||
    (from !== '' && !businessDate(from)) || (to !== '' && !businessDate(to)) || (from && to && from > to)) {
    throw new Error('Use valid YYYY-MM-DD dates with the start on or before the end.')
  }
  const query = new URLSearchParams({ page: String(page), limit: '20' })
  if (from) query.set('from', from)
  if (to) query.set('to', to)
  if (includeCancelled) query.set('includeCancelled', 'true')
  return query.toString()
}
