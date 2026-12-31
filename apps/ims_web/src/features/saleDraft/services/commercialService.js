import apiRequest, { refreshPermissions } from '../../../services/api/apiClient.js';
import { getSession, hasPermission } from '../../auth/utils/authSession.js';
import { canOpen, requireAccess } from '../../auth/utils/portalAccess.js';
import { validReference } from '../../../shared/utils/navigation.js';
import { commercialBody, commercialDraft, effectivePolicy } from '../utils/commercial.js';

function path(id) {
    requireAccess(canOpen('sale-drafts/:id/commercial'));
    if (!validReference(id)) throw new Error('Invalid draft ID.');
    return '/sale-drafts/' + id + '/commercial';
}

export async function loadCommercial(id) {
    const { data } = await apiRequest(path(id));
    requireAccess(canOpen('sale-drafts/:id/commercial'));
    if (data?.id !== id.toLowerCase()) throw new Error('Draft mismatch.');
    return commercialDraft(data, getSession()?.user.branchId);
}

export async function loadPolicy(resource) {
    requireAccess(['commercial-pricing', 'installment-duration'].includes(resource)
        && canOpen('sale-drafts/:id/commercial') && hasPermission(resource + ':view'));
    const { data } = await apiRequest('/organization-policies/' + resource + '/effective');
    requireAccess(hasPermission(resource + ':view'));
    return effectivePolicy(resource, data);
}

export async function saveCommercial(id, version, form, duration, retry) {
    const endpoint = path(id);
    const allowed = () => canOpen('sale-drafts/:id/edit') && (!form.items.length || hasPermission('inventory:view'));
    requireAccess(allowed());
    const body = commercialBody(version, form, duration);
    if (retry.current && (retry.current.body !== body || retry.current.endpoint !== endpoint)) {
        throw new Error('Reload before changing an uncertain request.');
    }
    await refreshPermissions();
    requireAccess(allowed());
    retry.current ??= { endpoint, body, key: crypto.randomUUID() };
    try {
        await apiRequest(endpoint, { method: 'PUT', body, headers: { 'Idempotency-Key': retry.current.key } });
        retry.current = null;
    } catch (error) {
        if ([400, 401, 403, 404, 409].includes(error.status)) retry.current = null;
        throw error;
    }
}
