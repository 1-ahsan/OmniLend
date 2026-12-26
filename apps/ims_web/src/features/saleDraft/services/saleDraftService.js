import apiRequest from '../../../services/api/apiClient.js';
import { validReference } from '../../../shared/utils/navigation.js';
import { getSession, hasPermission } from '../../auth/utils/authSession.js';
import { canOpen, requireAccess } from '../../auth/utils/portalAccess.js';

export const pageSize = 20;

function summary(row) {
    if (!validReference(row?.id) || !Number.isSafeInteger(row.version) || row.version < 1
        || typeof row.number !== 'string' || row.branchId !== getSession()?.user.branchId) {
        throw new Error('Draft unavailable for this branch.');
    }
    const { id, version, number, createdAt, updatedAt } = row;
    return { id, version, number, createdAt, updatedAt };
}

export async function listDrafts({ page }) {
    requireAccess(canOpen('sale-drafts'));
    if (!Number.isSafeInteger(page) || page < 1) throw new Error('Invalid page.');
    const { data } = await apiRequest('/sale-drafts?' + new URLSearchParams({ page, limit: pageSize }));
    if (!Array.isArray(data)) throw new Error('Invalid draft list.');
    return data.map(summary);
}

// Detail responses can contain full provisional profiles. Retain only display fields.
function participant(person) {
    if (!['existing', 'provisional'].includes(person?.kind) || typeof person.name !== 'string'
        || typeof person.phone !== 'string' || (person.kind === 'existing' && !validReference(person.id))) {
        throw new Error('Invalid draft participant.');
    }
    return {
        kind: person.kind, name: person.name, phone: '***' + person.phone.slice(-4),
        id: person.kind === 'existing' ? person.id : null,
    };
}

export async function getDraft(id) {
    requireAccess(canOpen('sale-drafts/:id'));
    if (!validReference(id)) throw new Error('Invalid draft ID.');
    const { data } = await apiRequest('/sale-drafts/' + id);
    if (data?.id !== id.toLowerCase() || !Array.isArray(data.guarantors)) throw new Error('Invalid draft.');
    return { ...summary(data), buyer: participant(data.buyer), guarantors: data.guarantors.map(participant) };
}

export function discardDraft({ id, version }, key) {
    requireAccess(canOpen('sale-drafts') && hasPermission('sale_draft:discard'));
    if (!validReference(id) || !Number.isSafeInteger(version) || version < 1 || !key) throw new Error('Invalid discard request.');
    return apiRequest('/sale-drafts/' + id, {
        method: 'DELETE', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ version }),
    });
}
