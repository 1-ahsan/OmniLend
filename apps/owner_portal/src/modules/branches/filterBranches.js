export function filterBranches(rows, query, status) {
  const term = query.trim().toLowerCase()
  return rows.filter(branch => {
    if (branch.deleted_at || (status && branch.status !== status)) return false
    return !term || [branch.branch_name, branch.code, branch.region, branch.branch_address, branch.manager]
      .some(value => value?.toLowerCase().includes(term))
  })
}
