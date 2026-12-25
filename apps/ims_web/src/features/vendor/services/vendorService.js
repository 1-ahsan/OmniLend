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

export function getVendor(id) {
    return vendorRequest(`/vendors/${encodeURIComponent(id)}`);
}

export function registerVendor(values) {
    return vendorRequest('/vendors', {
        method: 'POST',
        body: JSON.stringify(values),
    });
}

export function updateVendor(id, values) {
    return vendorRequest(`/vendors/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(values),
    });
}

export function changeVendorStatus(id, active) {
    const action = active ? 'reactivate' : 'deactivate';
    return vendorRequest(`/vendors/${encodeURIComponent(id)}/${action}`, {
        method: 'PATCH',
    });
}
