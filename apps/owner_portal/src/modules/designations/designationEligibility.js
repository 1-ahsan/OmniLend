import { loadBranches, validId } from '../branches/services/branchService.js'
import { getDesignation } from './services/designationService.js'

export function branchAvailable(branch) {
  return validId(branch?.id) && branch.status === 'active' && !branch.deleted_at
}

export function eligibleDesignation(item, branch, context) {
  if (!branchAvailable(branch) || !validId(item?.id) || item.is_active !== true) return false
  if (item.branch_id !== null && item.branch_id !== branch.id) return false
  if (context === 'operator') {
    return item.is_system === true && item.system_code === 'DATA_OPERATOR' && item.is_login_eligible === true
  }
  return context === 'employee' && item.is_login_eligible === false &&
    !['BRANCH_MANAGER', 'DATA_OPERATOR'].includes(item.system_code)
}

export async function validateDesignationSelection({ branchId, context, selected }, signal) {
  if (!validId(branchId) || !validId(selected?.id)) throw new Error('Select a branch and designation.')
  const [{ rows }, item] = await Promise.all([
    loadBranches(branchId, signal, false), getDesignation(selected.id, signal),
  ])
  if (!eligibleDesignation(item, rows[0], context)) throw new Error('This designation is unavailable for this assignment.')
  return item.id
}
