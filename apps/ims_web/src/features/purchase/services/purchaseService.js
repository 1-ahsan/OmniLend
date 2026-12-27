import { optionalRead, requireAccess, canDecideRecord, canEditRecord, canOpen, canResubmit } from '../../auth/utils/portalAccess.js';
import apiRequest from '../../../services/api/apiClient.js';
import { hasPermission, getSession } from '../../auth/utils/authSession.js';
import { relatedVendor } from '../../vendor/services/vendorService.js';
import productService from '../../product/services/productService.js';

const endpoint = id => '/purchases/' + encodeURIComponent(id);

function scoped(row) {
    const user = getSession()?.user;
    if (!user?.branchId || row?.branchId !== user.branchId ||
        (user.accountType === 'tenant_user' && row.createdBy !== user.id)) {
        throw new Error('Purchase outside your authorized scope.');
    }
    return row;
}

export async function listPurchases(key) {
    const filters = JSON.parse(key);
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
    const { data, pagination } = await apiRequest('/purchases?' + params);
    const rows = data.map(scoped);
    const vendors = new Map();
    if (filters.limit !== 1 && hasPermission('vendor:view')) {
        await Promise.all([...new Set(rows.map(row => row.vendorId))].map(async id => {
            vendors.set(id, await relatedVendor(id));
        }));
    }
    return { rows: rows.map(row => ({ ...row, vendor: vendors.get(row.vendorId) ?? { name: row.vendorId } })), pagination };
}

export async function getPurchase(id) {
    const { data } = await apiRequest(endpoint(id));
    const row = scoped(data);
    if (row.id !== id) throw new Error('Purchase unavailable.');
    const [vendor, products] = await Promise.all([
        relatedVendor(row.vendorId),
        Promise.all([...new Set(row.items.map(item => item.productId))].map(async id => {
            const fallback = { id, name: id, isActive: false, unavailable: true };
            if (!hasPermission('product:view')) return fallback;
            return optionalRead(async () => {
                const { data } = await productService.getProductById(id);
                return data?.id === id ? data : fallback;
            }, fallback, true);
        })),
    ]);
    const catalog = new Map(products.map(product => [product.id, product]));
    return {
        ...row, vendor, branch: row.branchId, date: row.purchaseDate, reference: row.referenceNumber,
        lines: row.items.map((item, key) => ({
            ...item, key, quantity: String(item.quantity), cost: item.unitCost,
            product: catalog.get(item.productId) ?? { id: item.productId, name: item.productId },
        })),
    };
}

export function getCorrections(key) {
    const [id, page] = JSON.parse(key);
    return apiRequest(endpoint(id) + '/corrections?page=' + page);
}

export async function savePurchase(id, action, body, key) {
    if (!id) requireAccess(canOpen('purchases/new') && (!body.vendor || canOpen('vendors/register')));
    else if (!action || action === 'corrections') requireAccess(canEditRecord('purchase', Boolean(action)));
    else if (action === 'submit') requireAccess(canResubmit('purchase'));
    else requireAccess(canDecideRecord('purchase', action));
    const path = id ? endpoint(id) + (action ? '/' + action : '') : '/purchases';
    const { data } = await apiRequest(path, {
        method: id && !action ? 'PATCH' : 'POST',
        headers: id ? {} : { 'Idempotency-Key': key },
        body: JSON.stringify(body),
    });
    return scoped(data);
}
