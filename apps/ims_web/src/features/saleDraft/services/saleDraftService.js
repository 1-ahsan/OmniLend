import { beginCreate, endCreate, withCreateLock } from '../utils/createRecovery.js';
import { profileValues } from '../utils/participants.js';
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
    return { ...summary(data), branchId: data.branchId, buyer: data.buyer == null ? null : participant(data.buyer), guarantors: data.guarantors.map(participant) };
}

export function discardDraft({ id, version }, key) {
    requireAccess(canOpen('sale-drafts') && hasPermission('sale_draft:discard'));
    if (!validReference(id) || !Number.isSafeInteger(version) || version < 1 || !key) throw new Error('Invalid discard request.');
    return apiRequest('/sale-drafts/' + id, {
        method: 'DELETE', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ version }),
    });
}

function editable(person) {
    const masked = participant(person);
    if (masked.id) return masked;
    return { kind: 'provisional', ...profileValues(person) };
}

export async function loadEditor(id) {
    requireAccess(canOpen('sale-drafts/:id/edit'));
    if (!validReference(id)) throw new Error('Invalid draft ID.');
    const { data } = await apiRequest('/sale-drafts/' + id);
    requireAccess(canOpen('sale-drafts/:id/edit'));
    if (data?.id !== id.toLowerCase() || !Array.isArray(data.guarantors)) throw new Error('Invalid draft.');
    return { ...summary(data), buyer: data.buyer == null ? null : editable(data.buyer), guarantors: data.guarantors.map(editable) };
}

export async function saveDraft(id, body, retry, active) {
    if (id) return sendDraft(id, body, retry);
    return withCreateLock(() => {
        if (active && !active.current) throw new Error('Draft editor closed.');
        return sendDraft(id, body, retry);
    });
}

async function sendDraft(id, body, retry) {
    requireAccess(canOpen(id ? 'sale-drafts/:id/edit' : 'sale-drafts/new'));
    if (id && !validReference(id)) throw new Error('Invalid draft ID.');
    const endpoint = id ? '/sale-drafts/' + id : '/sale-drafts';
    const request = retry.current?.body === body && retry.current.endpoint === endpoint
        ? retry.current : { body, endpoint, key: crypto.randomUUID() };
    const replay = !id && beginCreate(request);
    retry.current = request;
    let resolved = false;
    try {
        const { data } = await apiRequest(endpoint, {
            method: id ? 'PUT' : 'POST', body, headers: { 'Idempotency-Key': request.key },
        });
        if (!validReference(data?.id) || (id && data.id !== id.toLowerCase())) throw new Error('Invalid draft receipt.');
        resolved = retry.current === request;
        return data.id;
    } catch (error) {
        // A rejected retry does not establish the outcome of an earlier attempt.
        resolved = !replay && ([400, 401, 403, 404].includes(error.status)
            || error.code === 'PARTICIPATION_LIMIT_EXCEEDED');
        throw error;
    } finally {
        if (!id) {
            if (resolved && retry.current === request) retry.current = null;
            endCreate(request, resolved);
        }
    }
}
