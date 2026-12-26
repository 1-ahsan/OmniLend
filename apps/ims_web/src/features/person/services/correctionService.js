import apiRequest from '../../../services/api/apiClient.js';
import { validReference } from '../../../shared/utils/navigation.js';
import { requireAccess } from '../../auth/utils/portalAccess.js';
import { allowed, reasons } from '../utils/correction.js';

const root = '/person-corrections';

function reference(id) {
    if (!validReference(id)) throw new Error('Invalid reference.');
    return id;
}

export async function correctionStatus(id) {
    requireAccess(allowed('status'));
    const { data } = await apiRequest('/persons/' + reference(id) + '/correction-status');
    if (data?.personId !== id || typeof data.hasPendingCorrection !== 'boolean') throw new Error('Invalid correction status.');
    return data;
}

export async function listCorrections({ page, status }) {
    requireAccess(allowed('view'));
    const { data } = await apiRequest(root + '?' + new URLSearchParams({ page, status, limit: 20 }));
    if (!Array.isArray(data)) throw new Error('Invalid correction list.');
    return data;
}

export async function readCorrection(row) {
    requireAccess(allowed('detail'));
    const { data } = await apiRequest(root + '/' + reference(row.id));
    if (data?.id !== row.id || data.personId !== row.personId || data.status !== 'pending'
        || data.version !== row.version || !data.changes)
        throw Object.assign(new Error('Review the latest correction.'), { status: 409 });
    return data;
}

export async function submitCorrection(action, row, input = {}) {
    requireAccess(allowed(action) && ['create', 'update', 'approve', 'withdraw', 'reject'].includes(action));
    const creating = action === 'create';
    const editing = action === 'update';
    const endpoint = creating ? root : root + '/' + reference(row.id) + (editing ? '' : '/' + action);
    const body = creating ? { personId: reference(row.id), personVersion: row.version } : { version: row.version };
    if (creating || editing) body.changes = input.changes;
    if (editing) body.removeChanges = input.removeChanges;
    if (action === 'reject' && reasons.includes(input.reasonCode)) body.reasonCode = input.reasonCode;
    const { data } = await apiRequest(endpoint, { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    return data;
}
