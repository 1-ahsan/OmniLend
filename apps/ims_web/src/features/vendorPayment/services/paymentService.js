import { requireAccess, canDecideRecord, canEditRecord, canOpen, canResubmit } from '../../auth/utils/portalAccess.js';
import apiRequest from '../../../services/api/apiClient.js';

export async function readVendorFinance(vendorId, resource, page, filters) {
    const query = new URLSearchParams();
    if (resource !== 'balance') {
        query.set('page', page);
        query.set('limit', 20);
    }
    if (resource === 'ledger') {
        for (const key of ['from', 'to', 'entryType']) {
            if (filters[key]) query.set(key, filters[key]);
        }
    }

    const path = `/vendors/${encodeURIComponent(vendorId)}/${resource}`;
    return apiRequest(query.size ? `${path}?${query}` : path);
}

const endpoint = id => '/vendor-payments/' + encodeURIComponent(id);

export async function readPayments(kind, id, filters) {
    if (kind === 'options') {
        const purchases = [];
        let page = 1;
        while (true) {
            const { data, pagination } = await readVendorFinance(id, 'outstanding-purchases', page);
            if (!Array.isArray(data) || pagination?.page !== page || !Number.isInteger(pagination.totalPages)) {
                throw new Error('Invalid outstanding purchases response.');
            }
            purchases.push(...data);
            if (page >= pagination.totalPages) break;
            page++;
        }
        return purchases;
    }
    if (kind === 'detail' || kind === 'review') return (await apiRequest(endpoint(id))).data;
    if (kind === 'corrections' || kind === 'allocations') {
        return apiRequest(endpoint(id) + '/' + kind + '?page=' + filters.page);
    }
    const params = new URLSearchParams(kind === 'queue' ? { actionable: true, limit: 1 } : filters);
    return apiRequest('/vendor-payments?' + params);
}

export async function savePayment(id, action, body, key) {
    if (!id) requireAccess(canOpen('vendor-payments/new'));
    else if (!action || action === 'corrections') requireAccess(canEditRecord('vendor_payment', Boolean(action)));
    else if (action === 'allocations') requireAccess(canOpen('vendor-payments/:id/allocate'));
    else if (action === 'submit') requireAccess(canResubmit('vendor_payment'));
    else requireAccess(canDecideRecord('vendor_payment', action));
    const path = id ? endpoint(id) + (action ? '/' + action : '') : '/vendor-payments';
    const { data } = await apiRequest(path, {
        method: id && !action ? 'PATCH' : 'POST',
        headers: id ? {} : { 'Idempotency-Key': key },
        body: JSON.stringify(body),
    });
    if (!data?.id || (id && data.id !== id)) throw new Error('Payment not confirmed. Check the directory before retrying.');
    return data;
}

export async function decidePayment(id, action, reason, version) {
    const payment = await savePayment(id, action, action === 'reject' ? { version, reason } : { version });
    return { message: 'Payment ' + payment.status.replaceAll('_', ' ') + '.' };
}
