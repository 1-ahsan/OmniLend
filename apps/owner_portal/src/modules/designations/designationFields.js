import { validId } from '../branches/services/branchService.js'

const reserved = new Set(['branchmanager', 'dataoperator', 'salesagent', 'recoveryagent',
  'securityguard', 'sweeper', 'manager', 'operator'])

export function normalizeName(value) {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ')
}

export function designationPayload({ name, branchSpecific, branchId }, item) {
  if (item && item.is_system !== false) throw new Error('System designations are protected.')
  const normalized = normalizeName(name)
  if (!normalized) throw new Error('Enter a designation name.')
  if (normalized.length > 100) throw new Error('Use at most 100 characters after normalization.')
  if (!/[\p{L}\p{N}]/u.test(normalized)) throw new Error('Include at least one letter or number.')
  if (/[\p{Cc}\p{Cf}]/u.test(normalized)) throw new Error('Remove control or invisible formatting characters.')
  if (reserved.has(normalized.toLowerCase().replace(/[^a-z0-9]/g, ''))) throw new Error('This designation name is reserved.')
  if (item && normalized === normalizeName(item.name)) throw new Error('Change the name before saving.')
  if (!item && branchSpecific) {
    if (!validId(branchId)) throw new Error('Select an active branch.')
    return { name: normalized, branchId }
  }
  return { name: normalized }
}
