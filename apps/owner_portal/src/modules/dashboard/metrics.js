const fields = [
  ['sales', 'sale:view', [
    ['todayAmount', 'Sales today'], ['todayCount', 'Sales count today'],
  ]],
  ['collections', 'payment:view', [['todayAmount', 'Collections today']]],
  ['receivables', 'sale:view', [
    ['outstandingAmount', 'Outstanding'], ['overdueAmount', 'Overdue'], ['overdueCount', 'Overdue installments'],
  ]],
  ['cashCustody', 'cash_handover:view', [
    ['operatorAmount', 'Operator custody'], ['availableAmount', 'Available cash'], ['managerAmount', 'Manager custody'],
  ]],
  ['handovers', 'cash_handover:view', [
    ['pendingCount', 'Pending handovers'], ['pendingAmount', 'Pending handover amount'],
  ]],
  ['inventory', 'inventory:view', [
    ['availableQuantity', 'Available units'], ['inStockProductCount', 'Products in stock'],
  ]],
]

export function canReadMetrics(session) {
  const user = session?.user
  return user?.accountType === 'tenant_owner' && !!user.tenantId && !session.mustChangePassword &&
    Array.isArray(user.permissions) && fields.some(([, permission]) => user.permissions.includes(permission))
}

export function ownerMetrics(session, data) {
  if (!canReadMetrics(session) || !/^\d{4}-\d{2}-\d{2}$/.test(data?.businessDate) ||
      typeof data.asOf !== 'string' || !data.asOf.endsWith('Z') || !Number.isFinite(Date.parse(data.asOf))) {
    throw new Error('Invalid dashboard snapshot.')
  }
  const has = code => session.user.permissions.includes(code)
  function read(source, branch = false) {
    const rows = []
    for (const [section, permission, metrics] of fields) {
      if (!has(permission) || (branch && section === 'inventory') || !Object.hasOwn(source, section)) continue
      for (const [key, label] of metrics) {
        if (!Object.hasOwn(source[section] ?? {}, key)) continue
        const value = source[section][key]
        const valid = key.endsWith('Amount')
          ? typeof value === 'string' && /^-?\d+\.\d{2}$/.test(value)
          : Number.isSafeInteger(value) && value >= 0
        rows.push([label, valid ? String(value) : 'Unavailable'])
      }
    }
    return rows
  }
  const rows = read(data)
  if (!rows.length) throw new Error('No dashboard metrics available.')
  const branches = []
  if (['branch:view', 'sale:view', 'payment:view'].every(has) && Array.isArray(data.branches)) {
    for (const branch of data.branches) {
      if (!branch?.branchId || typeof branch.branchName !== 'string') continue
      const metrics = read(branch, true)
      if (metrics.length) branches.push({ id: branch.branchId, name: branch.branchName, rows: metrics })
    }
  }
  return { businessDate: data.businessDate, asOf: data.asOf, rows, branches }
}
