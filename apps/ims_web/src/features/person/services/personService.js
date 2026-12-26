import apiRequest from '../../../services/api/apiClient.js';
import { validReference } from '../../../shared/utils/navigation.js';
import { getSession, hasAllPermissions, hasPermission, subscribeSession } from '../../auth/utils/authSession.js';
import { requireAccess } from '../../auth/utils/portalAccess.js';

export function validName(value) {
    return value.length <= 150 && !value.includes('\0') && value.replace(/\D/g, '').length < 13;
}

function path(id) {
    if (!validReference(id)) throw new Error('Invalid person ID.');
    return '/persons/' + id;
}

export async function searchPersons({ name, relationship, page }) {
    requireAccess(hasPermission('person:search'));
    if (!validName(name)) throw new Error('Check the name. Use exact lookup for CNIC.');
    const options = { page, limit: 20 };
    if (relationship) {
        requireAccess(['customer', 'guarantor'].includes(relationship) && hasPermission(relationship + ':view'));
        options.relationship = relationship;
    }
    const result = name.trim()
        ? await apiRequest('/persons/search', {
            method: 'POST', body: JSON.stringify({ ...options, name: name.trim() }),
        })
        : await apiRequest('/persons?' + new URLSearchParams(options));
    if (!Array.isArray(result.data) || result.page !== page || result.limit !== options.limit) {
        throw new Error('Invalid person directory response.');
    }
    return result.data;
}

export async function lookupPerson(value) {
    requireAccess(hasPermission('person:lookup'));
    const cnic = value.trim();
    if (!/^(?:\d{13}|\d{5}-\d{7}-\d)$/.test(cnic)) {
        throw new Error('Enter 13 digits or use XXXXX-XXXXXXX-X.');
    }
    const { data } = await apiRequest('/persons/lookup', {
        method: 'POST', body: JSON.stringify({ cnic: cnic.replaceAll('-', '') }),
    });
    if (data !== null && !validReference(data?.id)) throw new Error('Invalid lookup response.');
    return data;
}

export async function getPerson(id) {
    requireAccess(hasPermission('person:view'));
    const { data } = await apiRequest(path(id));
    if (!data || data.id !== id.toLowerCase()) throw new Error('Invalid person response.');
    return data;
}

export function canReadRelationships() {
    return hasAllPermissions(['person:view', 'person:view_relationships', 'customer:view']);
}

async function readRelationships(id) {
    requireAccess(canReadRelationships());
    const { data } = await apiRequest(path(id) + '/relationships');
    if (data?.personId !== id.toLowerCase()) throw new Error('Invalid relationship response.');
    return data;
}

export async function getRelationships(id) {
    const { personId, customer, guarantor } = await readRelationships(id);
    const result = { personId, customer };
    if (hasPermission('guarantor:view') && guarantor !== undefined) {
        result.guarantor = guarantor && { id: guarantor.id, establishedAt: guarantor.establishedAt };
    }
    return result;
}

export function canReadHistory() {
    const user = getSession()?.user;
    return user?.accountType === 'tenant_manager' && !!user.branchId && canReadRelationships()
        && hasAllPermissions(['guarantor:view', 'guarantor:history']);
}

export async function getParticipations(id) {
    requireAccess(canReadHistory());
    const { guarantor } = await readRelationships(id);
    requireAccess(canReadHistory());
    const rows = guarantor?.participations;
    if (!Array.isArray(rows) || rows.some(row => row.branchId !== getSession().user.branchId
        || !validReference(row.saleId) || !Number.isFinite(Date.parse(row.approvedAt)))) {
        throw new Error('Branch participation history unavailable.');
    }
    return rows.map(({ saleId, approvedAt }) => ({ saleId, approvedAt }));
}

export function canReveal() {
    const user = getSession()?.user;
    return user?.accountType === 'tenant_manager' && !!user.branchId
        && hasAllPermissions(['person:view', 'person:view_sensitive']);
}

// Each reveal owns its subscription. Closing it also invalidates a pending response.
export function revealPerson(id, publish) {
    requireAccess(canReveal());
    const endpoint = path(id) + '?sensitive=true';
    let active = true;
    const unsubscribe = subscribeSession(() => {
        close();
        publish(null);
    });
    function close() {
        active = false;
        unsubscribe();
    }
    apiRequest(endpoint).then(({ data }) => {
        if (active && canReveal()) {
            publish(data?.id === id.toLowerCase() ? { data } : { error: 'Invalid profile response.' });
        }
    }, error => {
        if (active && canReveal()) publish({ error: error.status === 403
            ? 'Sensitive details are unavailable for your branch or permissions.'
            : 'Unable to load sensitive details.' });
    });
    return close;
}
