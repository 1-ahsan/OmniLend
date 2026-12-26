export function inScope(row, user) {
    return user?.accountType === 'tenant_manager' && user.branchId &&
        [row.sourceBranchId, row.destinationBranchId].includes(user.branchId);
}

export function allowed(row, user, action) {
    if (!inScope(row, user) || !user.permissions?.includes('stock_transfer:view') || !user.permissions.includes('stock_transfer:' + action)) return false;
    const source = row.sourceBranchId === user.branchId;
    const pending = row.status === 'pending_approval';
    switch (action) {
        case 'approve': return source && pending && row.requestedBy !== user.id;
        case 'reject': return source && pending;
        case 'cancel': return (!source && pending) || row.status === 'approved';
        case 'dispatch': return source && row.status === 'approved';
        case 'receive': return !source && ['in_transit', 'discrepancy'].includes(row.status);
        default: return false;
    }
}
