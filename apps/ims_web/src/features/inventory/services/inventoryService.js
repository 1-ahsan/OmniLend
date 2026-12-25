import apiRequest from '../../../services/api/apiClient.js';

export const tracking = { serialized: 'serialized', quantity: 'quantity' };
export const statuses = ['AVAILABLE', 'RESERVED', 'SOLD', 'IN_TRANSIT', 'DAMAGED', 'LOST', 'RETURNED_TO_VENDOR'];
export const movementTypes = [
    'RECEIVED', 'RETURNED_TO_VENDOR', 'TRANSFER_RESERVED', 'TRANSFER_RELEASED',
    'TRANSFER_DISPATCHED', 'TRANSFER_RECEIVED', 'TRANSFER_DAMAGED', 'TRANSFER_LOST',
];

export async function getInventory(kind, filters = {}, unitId) {
    const unit = '/inventory/units/' + encodeURIComponent(unitId);
    const paths = {
        summary: '/inventory', units: '/inventory/units', movements: '/inventory/movements',
        detail: unit, history: unit + '/movements',
    };
    if (kind === 'detail') return (await apiRequest(unit)).data;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        if (value !== '' && value != null) params.set(key, value);
    }
    const { data, pagination } = await apiRequest(paths[kind] + '?' + params);
    if (!Array.isArray(data) || !Number.isInteger(pagination?.total) ||
        !Number.isInteger(pagination.totalPages) || pagination.page !== Number(filters.page || 1)) {
        throw new Error('Invalid inventory response.');
    }
    return { rows: data, pagination };
}

export async function inventoryOptions() {
    const branches = new Map();
    const products = new Map();
    for (let page = 1; ; page++) {
        const { rows, pagination } = await getInventory('summary', { page, limit: 100 });
        for (const row of rows) {
            products.set(row.productId, row);
            for (const branch of row.branches) branches.set(branch.branchId, branch.branchName);
        }
        if (page >= pagination.totalPages) {
            if (products.size !== pagination.total) throw new Error('Inventory changed. Reload filters.');
            return { branches, products };
        }
    }
}
