import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { snapshot } from '../../auth/session.js'
import { canManageHolidays, checkHoliday, holidayBody, holidayQuery } from '../holiday.js'

const base = '/organization-policies/holidays'

export async function holidayPage(key, signal) {
  const filters = JSON.parse(key)
  const data = await apiRequest(base + '?' + holidayQuery(filters), { signal, cache: 'no-store' })
  if (data?.page !== (filters.page ?? 1) || data.limit !== 20 || !Array.isArray(data.items) || data.items.length > 20) {
    throw new Error('Invalid holiday page.')
  }
  return { ...data, items: data.items.map(checkHoliday) }
}

export async function holidayDetail(id, signal) {
  if (!validId(id)) throw new Error('Invalid holiday ID.')
  const row = checkHoliday(await apiRequest(base + '/' + id, { signal, cache: 'no-store' }))
  if (row.id !== id.toLowerCase()) throw new Error('Unexpected holiday ID.')
  return row
}

export async function saveHoliday(form, today, row) {
  if (!canManageHolidays(snapshot().session)) throw Object.assign(new Error('Holiday management permission required.'), { status: 403 })
  const body = holidayBody(form, today, row)
  const saved = checkHoliday(await apiRequest(row ? base + '/' + row.id + '/cancel' : base, {
    method: row ? 'PATCH' : 'POST', body,
  }))
  if (row ? saved.id !== row.id || !saved.cancelled_at || saved.cancellation_reason !== body.cancellationReason :
    saved.cancelled_at || saved.holiday_date !== body.holidayDate || saved.name !== body.name) {
    throw new Error('Unexpected holiday response.')
  }
  return saved
}
