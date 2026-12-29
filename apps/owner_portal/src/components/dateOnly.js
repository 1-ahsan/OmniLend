// Local noon keeps calendar days independent of UTC offsets and midnight DST changes.
export function localDate(value) {
  return new Date(value + 'T12:00:00')
}

export function dateOnly(date) {
  return [String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}

export function calendarDay(value) {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const date = localDate(value)
  return Number.isFinite(date.getTime()) && dateOnly(date) === value ? date : undefined
}

export function shiftDay(value, days) {
  const date = calendarDay(value)
  if (!date) return undefined
  date.setDate(date.getDate() + days)
  return calendarDay(dateOnly(date)) && dateOnly(date)
}

export function clampDay(value, minimum, maximum) {
  if (minimum && value < minimum) return minimum
  if (maximum && value > maximum) return maximum
  return value
}

// Business dates have no offset. Only timestamp fields should shift into local time.
export function displayDay(value) {
  const day = calendarDay(value)
  if (day) return day.toLocaleDateString()
  if (typeof value !== 'string' || !value.includes('T')) return '—'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString() : '—'
}

export function displayTime(value) {
  if (typeof value !== 'string' || !value.includes('T')) return displayDay(value)
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : '—'
}
