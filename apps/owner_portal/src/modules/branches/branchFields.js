export const fields = [
  { key: 'branchName', label: 'Branch name', required: true, limit: 150, match: /\bbranch[ _-]?name\b/i },
  { key: 'code', label: 'Branch code', required: true, limit: 30, match: /\bbranch[ _-]?code\b|^["']?code\b/i },
  { key: 'branchPhone', label: 'Phone', required: true, limit: 30, keyboard: 'phone-pad', match: /\b(?:branch[ _-]?)?phone\b/i },
  { key: 'region', label: 'Region', required: true, limit: 100, match: /\bregion\b/i },
  { key: 'branchAddress', label: 'Address', required: true, limit: 500, match: /\b(?:branch[ _-]?)?address\b/i },
  { key: 'openingDate', label: 'Opening date', match: /\bopening[ _-]?date\b/i },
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

function normalize(value) {
  return typeof value === 'string' ? value.trim() : value
}

export function fieldChanged(value, initial) {
  return normalize(value) !== normalize(initial)
}

export function branchChanges(values, initial) {
  const changes = {}
  for (const { key } of fields) {
    if (key !== 'code' && Object.hasOwn(values, key) && fieldChanged(values[key], initial[key])) {
      changes[key] = normalize(values[key])
    }
  }
  return changes
}

export function fieldError({ key, label, required, limit }, input) {
  const value = normalize(input)
  if (value == null || value === '') return required ? label + ' is required.' : ''
  if (typeof value !== 'string') return label + ' must be text.'
  if (limit && [...value].length > limit) return label + ' must be at most ' + limit + ' characters.'
  if (key === 'code') {
    if (!/^[a-zA-Z0-9]+(?:[._-][a-zA-Z0-9]+)*$/.test(value)) {
      return 'Use letters or numbers with single hyphens, underscores or dots between them.'
    }
  } else if (key === 'branchPhone') {
    if (!/^\+?\d(?:[ -]?\d){9,14}$/.test(value)) {
      return 'Enter 10–15 digits with an optional leading + and spaces or hyphens between digits.'
    }
  } else if (key === 'openingDate') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000') ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
      return 'Select a valid opening date.'
    }
  } else if (!/\p{L}/u.test(value)) {
    return label + ' must contain at least one letter.'
  }
  return ''
}

export function branchValidationError(message, body) {
  const matches = fields.filter(field => field.match.test(message))
  const key = matches.length === 1 && matches[0].key
  const error = new Error(message)
  if (key && Object.hasOwn(body, key)) error.fieldErrors = { [key]: message }
  return error
}

export function branchPayload(values, editing) {
  const body = {}
  const fieldErrors = {}
  for (const field of fields) {
    const { key } = field
    if (editing && (key === 'code' || !Object.hasOwn(values, key))) continue
    const error = fieldError(field, values[key])
    if (error) fieldErrors[key] = error
    else body[key] = normalize(values[key]) || null
  }
  if (Object.keys(fieldErrors).length) {
    throw Object.assign(new Error(Object.values(fieldErrors)[0]), { fieldErrors })
  }
  if (editing && !Object.keys(body).length) throw new Error('No changes have been made.')
  return body
}
