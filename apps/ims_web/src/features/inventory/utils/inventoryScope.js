import { getSession } from '../../auth/utils/authSession.js';

export function portal() {
    return getSession()?.user.accountType === 'tenant_manager' ? '/manager' : '/data-operator';
}

export function inventoryPath() {
    return portal() + '/stock-overview';
}

export function transactionPath(type, id, branchId) {
    if (!id || !branchId || branchId !== getSession()?.user.branchId) return null;
    if (type === 'PURCHASE') return portal() + '/purchases/' + encodeURIComponent(id);
    if (type === 'PURCHASE_RETURN') return portal() + '/purchase-returns/' + encodeURIComponent(id);
    return null;
}

export function label(value) {
    return value?.replaceAll('_', ' ').toLowerCase();
}

export function unitStatus(unit) {
    if (unit.pendingReturn) return 'Pending return · unavailable';
    return unit.status === 'AVAILABLE' ? 'Available' : label(unit.status) + ' · unavailable';
}

export function scopedInventory(result, kind, filters, unitId) {
    if (kind === 'detail') {
        if (result?.id !== unitId) throw new Error('Unit unavailable.');
        return result;
    }
    for (const row of result.rows) {
        if (filters.productId && row.productId !== filters.productId) throw new Error('Unexpected product.');
        if (kind === 'history' && row.unitId !== unitId) throw new Error('Unexpected unit history.');
        if (kind === 'summary' && (!Array.isArray(row.branches) || row.availableQuantity == null)) {
            throw new Error('Missing branch availability.');
        }
        if (!filters.branchId) continue;
        const matches = kind === 'summary' ? row.branches.every(b => b.branchId === filters.branchId)
            : row.branchId === filters.branchId || row.fromBranchId === filters.branchId;
        if (!matches) throw new Error('Unexpected inventory branch.');
    }
    return result;
}
