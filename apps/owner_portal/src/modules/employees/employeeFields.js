import { fields, profilePayload } from '../profileFields.js'
import { validId } from '../branches/services/branchService.js'

export function employeeFields(operator, editing) {
  return fields.filter(({ key }) => key !== 'bonus' && !(editing && key === 'salary')).map(field => {
    if (field.key === 'email') return { ...field, label: operator ? 'Login email' : 'Email', required: operator, readOnly: operator && editing }
    if (field.key === 'salary') return { ...field, required: true }
    return field
  })
}

export function employeeValues(person) {
  return {
    name: person?.name ?? '', phone: person?.phone ?? '', cnic: person?.cnic ?? '',
    email: person?.email ?? '', joiningDate: person?.joined ?? '', salary: '',
  }
}

export function employeePayload(values, person, context) {
  if (person && (!validId(person.id) || !['operator', 'agent', 'other'].includes(person.role))) {
    throw new Error('Choose an editable employee. Use Manager Management for managers.')
  }
  if (!person && !['employee', 'operator'].includes(context)) throw new Error('Select a valid employee category.')
  const operator = person ? person.role === 'operator' : context === 'operator'
  return profilePayload(employeeFields(operator, !!person), values, person && employeeValues(person))
}

export { validateSalary } from '../organizationPolicies/salaryPolicy.js'
