import apiRequest, { refreshPermissions } from '../../services/api/apiClient.js';
import { validReference } from '../../shared/utils/navigation.js';
import { getSession, hasAllPermissions, hasPermission } from '../auth/utils/authSession.js';
import { canOpen, requireAccess } from '../auth/utils/portalAccess.js';
import { getPerson } from '../person/services/personService.js';

const branch = () => getSession()?.user.branchId;
const manager = () => getSession()?.user.accountType === 'tenant_manager';
export const canApprove = () => manager() && canOpen('sale-drafts/:id')
    && hasAllPermissions(['sale:approve', 'sale_draft:update', 'inventory:view']);
const revision = n => Number.isSafeInteger(n) && n >= 0;
export const amount = value => typeof value === 'string' && /^\d+(?:\.\d{1,2})?$/.test(value) ? value : 'Unavailable';
export const lifecycles = ['awaiting_payment', 'awaiting_delivery', 'active_repayment', 'overdue', 'settled', 'cancelled'];

function check(ok) {
    if (!ok) throw new Error('Invalid or unavailable sale record.');
}

function sale(row) {
    check(validReference(row?.id) && row.branchId === branch() && ['cash', 'installment'].includes(row.mode)
        && lifecycles.includes(row.lifecycle));
    return row;
}

export async function getSale(id) {
    requireAccess(canOpen('sales/:id'));
    check(validReference(id));
    const { data } = await apiRequest('/sales/' + id);
    requireAccess(canOpen('sales/:id'));
    check(data?.id === id.toLowerCase() && Array.isArray(data.installments)
        && data.installments.every(row => row && (!Object.hasOwn(row, 'saleId') || row.saleId === data.id)));
    return sale(data);
}

export async function listSales(key) {
    requireAccess(canOpen('sales'));
    const [page, lifecycle] = JSON.parse(key);
    check(revision(page) && page && (!lifecycle || lifecycles.includes(lifecycle)));
    const query = new URLSearchParams({ page, limit: 20, branchId: branch() });
    if (lifecycle) query.set('lifecycle', lifecycle);
    const { data, pagination } = await apiRequest('/sales?' + query);
    requireAccess(canOpen('sales'));
    check(Array.isArray(data) && pagination?.page === page && revision(pagination.totalPages));
    return { rows: data.map(sale), more: page < pagination.totalPages };
}

async function recovery(page, overdue, id) {
    requireAccess(canOpen('recovery'));
    check(revision(page) && page && (!id || validReference(id)));
    const query = new URLSearchParams({ page, limit: 20 });
    if (id) query.set('recoveryAgentId', id);
    const { data, pagination } = await apiRequest('/recovery-agents' + (overdue ? '/overdue-installments' : '') + '?' + query);
    requireAccess(canOpen('recovery'));
    check(Array.isArray(data) && pagination?.page === page && typeof pagination.hasMore === 'boolean');
    check(data.every(row => overdue
        ? validReference(row.saleId) && validReference(row.installmentId) && validReference(row.recoveryAgentId)
            && (!id || row.recoveryAgentId === id)
        : validReference(row.id) && typeof row.name === 'string'));
    return { rows: data, more: pagination.hasMore };
}
export const agents = page => recovery(page, false);
export const overdue = key => {
    const [page, id] = JSON.parse(key);
    return recovery(page, true, id);
};

export async function employees(page) {
    requireAccess(canApprove() && hasPermission('employee:view'));
    check(revision(page) && page);
    const { data } = await apiRequest('/employees?' + new URLSearchParams({ page, limit: 20, employmentStatus: 'active' }));
    requireAccess(canApprove() && hasPermission('employee:view'));
    check(data?.page === page && Array.isArray(data.items));
    const rows = data.items.map(row => {
        check(row.tenant_id === getSession()?.user.tenantId && row.branch_id === branch() && row.employment_status === 'active'
            && validReference(row.id) && typeof row.name === 'string');
        return { id: row.id, name: row.name };
    });
    return { rows, more: rows.length === 20 };
}

export async function identity(id) {
    requireAccess(canApprove());
    const { version, name, phone } = await getPerson(id);
    requireAccess(canApprove());
    check(revision(version) && typeof name === 'string' && typeof phone === 'string');
    return { version, name, phone: '***' + phone.slice(-4) };
}

export function approvalBody(draft, commercial, reviewed, agent, referral) {
    check(validReference(draft.id) && draft.branchId === branch() && draft.buyer && draft.version === commercial.version
        && revision(draft.version) && draft.version > 0 && commercial.quote && commercial.form.items.length
        && commercial.form.items.every(item => validReference(item.inventoryUnitId)));
    const { mode, months } = commercial.form;
    const body = { version: draft.version };
    const versions = {};
    for (const person of [draft.buyer, ...draft.guarantors]) {
        if (person.kind === 'provisional') continue;
        check(person.kind === 'existing' && validReference(person.id) && revision(reviewed[person.id]));
        versions[person.id] = reviewed[person.id];
    }
    if (Object.keys(versions).length) body.reviewedVersions = versions;
    if (mode === 'installment') {
        check(months && validReference(agent));
        body.recoveryAgentId = agent;
    } else check(mode === 'cash' && !agent);
    if (referral) {
        check(validReference(referral));
        body.referringEmployeeId = referral;
    }
    return body;
}

export async function approve(draft, commercial, reviewed, agent, referral) {
    requireAccess(canApprove());
    const body = approvalBody(draft, commercial, reviewed, agent, referral);
    await refreshPermissions();
    requireAccess(canApprove() && draft.branchId === branch() && (!agent || canOpen('recovery')));
    const { data } = await apiRequest('/sale-drafts/' + draft.id + '/approve', { method: 'POST', body: JSON.stringify(body) });
    check(validReference(data?.id));
    return data.id;
}

export function canAssign(row) {
    return canOpen('recovery') && hasPermission('sale:reassign') && row.branchId === branch()
        && row.mode === 'installment' && row.status === 'approved' && revision(row.recoveryAssignmentRevision)
        && (row.recoveryAgentId === null || validReference(row.recoveryAgentId));
}

export async function reassign(row, recoveryAgentId, reason) {
    requireAccess(canAssign(row));
    check(validReference(row.id) && validReference(recoveryAgentId) && recoveryAgentId.toLowerCase() !== row.recoveryAgentId?.toLowerCase()
        && reason.trim() && reason.length <= 500);
    await refreshPermissions();
    requireAccess(canAssign(row));
    await apiRequest('/sales/' + row.id + '/reassign', {
        method: 'POST', body: JSON.stringify({ expectedRevision: row.recoveryAssignmentRevision, recoveryAgentId, reason: reason.trim() }),
    });
}
