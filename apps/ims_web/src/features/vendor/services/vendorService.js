import { requireAccess, canOpen, optionalRead } from '../../auth/utils/portalAccess.js';
import { getSession, hasPermission } from '../../auth/utils/authSession.js';
import apiRequest from '../../../services/api/apiClient.js';

export async function searchVendors({ q = '', status = 'all', page = 1, limit = 20 } = {}) {
    const params = new URLSearchParams({ q, status, page, limit });
    const { data, pagination } = await apiRequest(`/vendors?${params}`);
    if (!Array.isArray(data) || !pagination) {
        throw new Error('Invalid vendor list response.');
    }
    return { rows: data, pagination };
}

async function vendorRequest(endpoint, options) {
    const { data } = await apiRequest(endpoint, options);
    if (!data?.id || typeof data.isActive !== 'boolean') {
        throw new Error('The server returned an invalid vendor record.');
    }
    return data;
}

export function relatedVendor(id) {
    const fallback = { id, name: id, unavailable: true };
    return hasPermission('vendor:view') && id ? optionalRead(async () => {
        const vendor = await getVendor(id);
        return vendor.id === id ? vendor : fallback;
    }, fallback, true) : fallback;
}

export function getVendor(id) {
    return vendorRequest(`/vendors/${encodeURIComponent(id)}`);
}

export async function registerVendor(values) {
    requireAccess(canOpen('vendors/register'));
    return vendorRequest('/vendors', {
        method: 'POST',
        body: JSON.stringify(values),
    });
}

export async function updateVendor(id, values) {
    requireAccess(canOpen('vendors/:id/edit'));
    return vendorRequest(`/vendors/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(values),
    });
}

export async function changeVendorStatus(id, active) {
    const action = active ? 'reactivate' : 'deactivate';
    requireAccess(canOpen('vendors') && getSession().user.accountType === 'tenant_manager'
        && hasPermission('vendor:' + action));
    return vendorRequest(`/vendors/${encodeURIComponent(id)}/${action}`, {
        method: 'PATCH',
    });
}
