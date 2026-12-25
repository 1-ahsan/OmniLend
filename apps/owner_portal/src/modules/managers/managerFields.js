import { validId } from '../branches/services/branchService.js'
import { fields, profilePayload } from '../profileFields.js'

export { fields }

export function managerValues(manager) {
  return {
    name: manager?.name ?? '', email: manager?.email ?? '', phone: manager?.phone ?? '',
    cnic: manager?.cnic ?? '', joiningDate: manager?.joined ?? '', salary: '', bonus: '', branchId: null,
  }
}

export function managerPayload(values, manager) {
  const original = managerValues(manager)
  const definitions = manager ? fields.filter(field => ['name', 'phone', 'cnic', 'joiningDate'].includes(field.key)) : fields
  const body = profilePayload(definitions, values, manager && original)
  if (!manager) {
    if (values.branchId != null && !validId(values.branchId)) throw new Error('Select a valid branch.')
    body.branchId = values.branchId ?? null
  }
  return body
}
