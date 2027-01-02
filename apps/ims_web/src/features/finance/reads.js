import apiRequest from '../../services/api/apiClient.js';
import { validReference } from '../../shared/utils/navigation.js';
import { getSession, hasPermission, sessionRevision } from '../auth/utils/authSession.js';
import { canOpen, requireAccess } from '../auth/utils/portalAccess.js';

export const short = id => validReference(id) ? id.slice(-8) : 'Unavailable';
export const statuses = ['recorded', 'confirmed', 'voided', 'reversed', 'legacy'];
export const actor = () => getSession()?.user;
export const manager = () => actor()?.accountType === 'tenant_manager';
export const resource = cash => cash ? 'cash-handovers' : 'payments';
export const inBranch = row => !!actor()?.branchId && row?.branchId === actor().branchId;
export const scoped = (cash, row) => canOpen(resource(cash)) && inBranch(row)
    && (manager() || (cash ? row.operatorId : row.receivedBy) === actor().employeeId);

function check(value) {
    if (!value) throw new Error('Invalid or out-of-scope financial record.');
}

async function read(cash, suffix) {
    requireAccess(canOpen(resource(cash)));
    const response = await apiRequest('/' + resource(cash) + suffix);
    requireAccess(canOpen(resource(cash)));
    return response;
}

export async function history(key) {
    const [cash, page, status, saleId] = JSON.parse(key);
    check(Number.isSafeInteger(page) && page > 0);
    const query = new URLSearchParams({ page, limit: 25 });
    if (status) {
        check(!cash && statuses.includes(status));
        query.set('status', status);
    }
    if (saleId) {
        check(!cash && validReference(saleId));
        query.set('saleId', saleId);
    }
    const { data, pagination } = await read(cash, '?' + query);
    check(pagination?.page === page && Array.isArray(data) && data.every(row =>
        validReference(row?.id) && scoped(cash, row) && (!saleId || row.saleId === saleId) && (!status || row.status === status)));
    check(cash ? typeof pagination.hasMore === 'boolean' : Number.isSafeInteger(pagination.totalPages));
    return { rows: data, more: cash ? pagination.hasMore : page < pagination.totalPages };
}

// No handover status query exists. Only fetch additional pages on an explicit pending search.
export async function pendingHistory(key) {
    const [cash, page, status] = JSON.parse(key);
    check(cash && status === 'pending' && Number.isSafeInteger(page) && page > 0);
    const revision = sessionRevision();
    const found = new Map();
    const start = (page - 1) * 4 + 1;
    for (let current = start; current < start + 4; current++) {
        const { rows, more } = await history(JSON.stringify([true, current]));
        requireAccess(revision === sessionRevision() && canOpen('cash-handovers'));
        for (const row of rows) if (row.status === 'pending') found.set(row.id, row);
        if (!more || current === start + 3) return { rows: [...found.values()], more, start, end: current };
    }
}

export async function transaction(key) {
    const [cash, id] = JSON.parse(key);
    check(validReference(id));
    const { data } = await read(cash, '/' + id);
    check(data?.id === id.toLowerCase() && scoped(cash, data));
    check(cash ? validReference(data.operatorId) && validReference(data.managerId)
        : validReference(data.saleId) && validReference(data.receivedBy));
    return data;
}

export async function receipt(key) {
    const [cash, id] = JSON.parse(key);
    check(validReference(id));
    const { data } = await read(cash, '/' + id + '/receipt');
    check(data?.transactionId === id && scoped(cash, data)
        && data.type === (cash ? 'cash_handover' : 'payment') && (cash || Array.isArray(data.lines)));
    return data;
}

export async function balance(key) {
    const [cash, operatorId] = JSON.parse(key);
    const self = actor()?.employeeId;
    if (operatorId) requireAccess(manager() && validReference(operatorId));
    if (!cash && manager()) requireAccess(!!operatorId);
    const { data } = await read(cash, (cash ? '/balances' : '/balance') + (operatorId ? '?operatorId=' + operatorId : ''));
    check(inBranch(data) && (operatorId ? data.operatorId === operatorId
        : manager() ? data.managerId === self : data.operatorId === self));
    return data;
}

export async function operators(page) {
    const allowed = () => manager() && hasPermission('employee:view') && (canOpen('cash-handovers') || canOpen('payments'));
    requireAccess(allowed());
    check(Number.isSafeInteger(page) && page > 0);
    const { data } = await apiRequest('/employees?' + new URLSearchParams({ page, limit: 20, employmentStatus: 'active' }));
    requireAccess(allowed());
    check(data?.page === page && Array.isArray(data.items));
    const rows = data.items.filter(row => row.role === 'operator' && row.employment_status === 'active'
        && row.branch_id === actor().branchId && row.tenant_id === actor().tenantId
        && validReference(row.id) && typeof row.name === 'string').map(({ id, name }) => ({ id, name }));
    return { rows, more: data.items.length === 20 };
}
