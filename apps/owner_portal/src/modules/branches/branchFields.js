export const fields = [
  { key: 'branchName', label: 'Branch name', required: true, limit: 150 },
  { key: 'code', label: 'Branch code', required: true, limit: 30 },
  { key: 'branchPhone', label: 'Phone', limit: 30, keyboard: 'phone-pad' },
  { key: 'region', label: 'Region', limit: 100 },
  { key: 'branchAddress', label: 'Address' },
  { key: 'openingDate', label: 'Opening date', placeholder: 'YYYY-MM-DD', keyboard: 'numbers-and-punctuation' },
]

export function branchValues(branch) {
  return {
    branchName: branch?.branch_name ?? '',
    code: branch?.code ?? '',
    branchPhone: branch?.branch_phone ?? '',
    region: branch?.region ?? '',
    branchAddress: branch?.branch_address ?? '',
    openingDate: branch?.opening_date?.slice(0, 10) ?? '',
  }
}

export function branchPayload(values, editing) {
  const body = {}
  for (const { key, label, limit, required } of fields) {
    if (editing && key === 'code') continue
    const value = values[key]?.trim() || null
    if (required && !value) throw new Error(label + ' is required.')
    if (limit && value && [...value].length > limit) {
      throw new Error(label + ' must be at most ' + limit + ' characters.')
    }
    body[key] = value
  }
  const date = body.openingDate
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') ||
    !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
    throw new Error('Enter a valid opening date in YYYY-MM-DD format.')
  }
  return body
}
