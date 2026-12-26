import { requireAccess, canDecideRecord, canOpen, canResubmit } from '../../auth/utils/portalAccess.js';
import apiRequest from '../../../services/api/apiClient.js';
import { getPurchase, listPurchases } from '../../purchase/services/purchaseService.js';
import { readVendorFinance } from '../../vendorPayment/services/paymentService.js';

const root = '/purchase-returns';
const endpoint = id => root + '/' + encodeURIComponent(id);

async function pages(fetchPage) {
    const rows = [];
    for (let page = 1; ; page++) {
        const { data, pagination } = await fetchPage(page);
        if (!Array.isArray(data) || pagination?.page !== page || !Number.isInteger(pagination.totalPages)) {
            throw new Error('Unable to verify return eligibility.');
        }
        rows.push(...data);
        if (page >= pagination.totalPages) {
            if (rows.length !== pagination.total) throw new Error('Records changed. Refresh and try again.');
            return rows;
        }
    }
}

export async function readReturns(kind, id, filters) {
    if (kind === 'purchases') return listPurchases(JSON.stringify({ ...filters, status: 'received' }));
    if (kind === 'options') {
        const purchase = await getPurchase(id);
        if (purchase.status !== 'received') throw new Error('A received purchase is required.');
        const [eligible, balances] = await Promise.all([
            pages(page => apiRequest(root + '/eligible-units?' + new URLSearchParams({ purchaseId: id, page, limit: 100 }))),
            pages(page => readVendorFinance(purchase.vendorId, 'outstanding-purchases', page)),
        ]);
        return { purchase, eligible, balances };
    }
    if (kind === 'detail' || kind === 'review') return (await apiRequest(endpoint(id))).data;
    if (kind === 'reconciliation') return (await apiRequest(endpoint(id) + '/reconciliation')).data;
    if (kind === 'history') return apiRequest(endpoint(id) + '/history?page=' + filters.page);
    const params = new URLSearchParams(kind === 'queue' ? { actionable: true, limit: 1 } : filters);
    return apiRequest(root + '?' + params);
}

export async function submitReturn(id, body, key) {
    requireAccess(canOpen(id ? 'purchase-returns/:id/edit' : 'purchase-returns/new'));
    const { data } = await apiRequest(id ? endpoint(id) : root, {
        method: id ? 'PATCH' : 'POST',
        headers: id ? {} : { 'Idempotency-Key': key },
        body: JSON.stringify(body),
    });
    if (!data?.id || (id && data.id !== id)) throw new Error('Return not confirmed. Check the directory before retrying.');
    return data;
}

export async function decideReturn(id, action, reason, version) {
    requireAccess(action === 'submit' ? canResubmit('purchase_return') : canDecideRecord('purchase_return', action));
    const { data } = await apiRequest(endpoint(id) + '/' + action, {
        method: 'POST',
        body: JSON.stringify(action === 'reject' ? { version, reason } : { version }),
    });
    if (data?.id !== id) throw new Error('Return status could not be confirmed.');
    return { message: 'Return ' + data.status.replaceAll('_', ' ') + '.' };
}
