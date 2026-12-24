import { apiRequest } from '../../../services/apiClient.js'
import { validId } from '../../branches/services/branchService.js'
import { checkedEffective, storedAttendance, businessDate, resetDay } from '../attendancePolicy.js'
import { resetPayload } from '../salaryPolicy.js'

import { snapshot } from '../../auth/session.js'
import { attendancePayload, canManageAttendance } from '../attendanceDraft.js'

const base = '/organization-policies/attendance-policies'
const read = (path, signal) => apiRequest(base + path, { signal, cache: 'no-store' })

export async function attendanceContext(key, signal) {
  let instant
  const current = checkedEffective(await apiRequest(base + '/effective', {
    signal, cache: 'no-store', onServerDate: value => { instant = Date.parse(value) },
  }))
  const rows = []
  for (let page = 1; ; page++) {
    const data = await read('?history=true&limit=100&page=' + page, signal)
    if (data?.page !== page || data.limit !== 100 || !Array.isArray(data.items)) throw new Error('Invalid versions.')
    const active = data.items.map(storedAttendance).filter(row => !row.cancelled_at)
    rows.push(...active)
    if (data.items.length < 100 || active.some(row => row.effective_from <= current.effectiveAt)) break
  }
  return { current, instant, rows, open: rows.find(row => row.effective_to === null) }
}

export async function publishAttendance(form, context, prior) {
  if (!canManageAttendance(snapshot().session)) throw Object.assign(new Error('Attendance management permission required.'), { status: 403 })
  const body = attendancePayload(form, context, prior)
  const row = storedAttendance(await apiRequest(base + (prior ? '/' + prior.id : ''), {
    method: prior ? 'PUT' : 'POST', body,
  }))
  if (row.id === prior?.id || row.effective_from !== body.effectiveFrom || row.timezone !== body.timezone ||
    row.office_start.slice(0, 5) !== body.officeStart || row.office_end.slice(0, 5) !== body.officeEnd ||
    row.grace_minutes !== body.graceMinutes || row.working_days.join() !== body.workingDays.join()) {
    throw new Error('Unexpected publication response.')
  }
  return row
}

export async function effectiveAttendance(key, signal) {
  return checkedEffective(await read('/effective', signal))
}

export async function resetResolution(day, signal) {
  if (!businessDate(day)) throw new Error('Invalid reset date.')
  const data = checkedEffective(await read('/effective?at=' + day, signal))
  if (data.effectiveAt !== day) throw new Error('Unexpected reset date.')
  return data
}

export function attendanceResetBody(options = {}) {
  if (typeof options.reason === 'string' && options.reason.includes('\0')) throw new Error('Remove invalid characters from the reason.')
  return resetPayload(options)
}

export async function resetAttendance(current, options) {
  if (!canManageAttendance(snapshot().session)) throw Object.assign(new Error('Attendance management permission required.'), { status: 403 })
  if (!resetDay(current)) throw new Error('Only a current configured schedule can be reset.')
  const body = attendanceResetBody(options)
  const data = checkedEffective(await apiRequest(base + '/' + current.policy.id + '/reset', { method: 'PATCH', body }))
  const ids = data.cancelledPolicyIds
  if (data.effectiveAt <= current.effectiveAt || data.policy.id === current.policy.id ||
    typeof data.changed !== 'boolean' || !Array.isArray(ids) || !ids.every(validId) ||
    ((!data.changed || body.scheduled === 'preserve') && ids.length)) throw new Error('Unexpected reset result.')
  return data
}

export async function attendancePage(key, signal) {
  const [number, at, mode] = key.split(':')
  const page = Number(number)
  if (!Number.isInteger(page) || page < 1 || page > 99999999 || (at && !businessDate(at))) throw new Error('Invalid filter.')
  const filter = at ? '&at=' + at : mode === 'history' ? '&history=true' : ''
  const data = await read('?page=' + page + '&limit=20' + filter, signal)
  if (data?.page !== page || data.limit !== 20 || !Array.isArray(data.items)) throw new Error('Invalid attendance list.')
  return { ...data, items: data.items.map(storedAttendance) }
}

export async function attendanceDetail(id, signal) {
  if (!validId(id)) throw new Error('Invalid attendance ID.')
  const row = storedAttendance(await read('/' + id, signal))
  if (row.id !== id.toLowerCase()) throw new Error('Unexpected attendance ID.')
  return row
}
