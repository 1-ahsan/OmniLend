const directories = {
  branches: 'branch:view',
  managers: 'manager:view',
  designations: 'designation:view',
  employees: 'employee:view',
}

const policyTypes = {
  'commercial-pricing': 'commercial-pricing',
  'installment-duration': 'installment-duration',
  salary: 'salary-policy',
  'manager-limits': 'manager-limit',
  attendance: 'attendance-policy',
  holidays: 'holiday',
  bonus: 'bonus-policy',
}

export function canOpenDirectory(session, route) {
  const user = session?.user
  if (user?.accountType !== 'tenant_owner' || !user.tenantId || session.mustChangePassword ||
      !Array.isArray(user.permissions)) return false
  const has = code => user.permissions.includes(code)
  const [, directory, page] = route.split('/')
  if (directory === 'account-settings') return true
  if (directory === 'sale-drafts') return has('sale_draft:view') && (!page || has('person:view'))
  if (directory === 'catalog') return has('product:view')
  if (directory === 'finance') return ['sale:view', 'payment:view', 'cash_handover:view'].some(has)
  if (directory === 'compensation') return has('salary-policy:view')
  if (directory === 'organization-policies') {
    if (page === 'automatic-bonuses') return has('bonus-policy:view')
    const allowed = resource => has(resource + ':view') ||
      (!['commercial-pricing', 'installment-duration'].includes(resource) && has(resource + ':manage'))
    if (!page || page === 'index') return Object.values(policyTypes).some(allowed)
    return Object.hasOwn(policyTypes, page) && allowed(policyTypes[page])
  }
  return Object.hasOwn(directories, directory) && has(directories[directory]) &&
    (page !== 'salary-history' || has('employee:history'))
}
