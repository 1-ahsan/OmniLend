import { isMoney } from './organizationPolicies/salaryPolicy.js'

export const fields = [
  { key: 'name', label: 'Full name', limit: 150, required: true },
  { key: 'email', label: 'Login email', limit: 255, required: true, keyboard: 'email-address' },
  { key: 'phone', label: 'Phone', limit: 30, keyboard: 'phone-pad' },
  { key: 'cnic', label: 'CNIC', limit: 30 },
  { key: 'joiningDate', label: 'Joining date', placeholder: 'YYYY-MM-DD' },
  { key: 'salary', label: 'Salary', keyboard: 'decimal-pad', placeholder: '0.00' },
  { key: 'bonus', label: 'Initial bonus', keyboard: 'decimal-pad', placeholder: '0.00' },
]

export function profilePayload(definitions, values, original) {
  const body = {}
  for (const { key, label, limit, required, readOnly } of definitions) {
    if (readOnly) continue
    const value = (values[key] ?? '').trim()
    if (original && value === original[key].trim()) continue
    if (!value) {
      if (required) throw new Error(label + ' is required.')
      if (original) throw new Error(label + ' cannot be cleared. Restore the original value or enter a replacement.')
      continue
    }
    if (value.includes('\0')) throw new Error('Invalid ' + label.toLowerCase() + '.')
    if (limit && value.length > limit) throw new Error(label + ' must be at most ' + limit + ' characters.')
    if (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid email.')
    if (key === 'joiningDate' && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000') ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
      throw new Error('Enter a valid joining date in YYYY-MM-DD format.')
    }
    if (['salary', 'bonus'].includes(key) && !isMoney(value)) {
      throw new Error(label + ' must be nonnegative with up to 10 whole digits and 2 decimal places.')
    }
    body[key] = key === 'email' ? value.toLowerCase() : value
  }
  if (original && !Object.keys(body).length) throw new Error('Change a profile field before saving.')
  return body
}
