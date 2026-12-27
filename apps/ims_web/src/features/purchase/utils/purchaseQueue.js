import { canDecideRecord } from '../../auth/utils/portalAccess.js';
import { createContext } from 'react';
import { getSession } from '../../auth/utils/authSession.js';
import { listApprovals, getReview, decidePurchase, approvalStates } from '../services/approvalService.js';

export const PurchaseQueue = createContext(null);

function manager() {
    const user = getSession()?.user;
    if (user?.accountType !== 'tenant_manager' || !user.branchId) {
        throw new Error('An assigned manager branch is required to review purchases.');
    }
    return user;
}

function checkScope(row, user) {
    if (row?.branchId !== user.branchId) {
        throw new Error('Purchase outside your authorized scope.');
    }
}

export async function loadQueue() {
    manager();
    return listApprovals();
}

export async function loadReview(id) {
    const user = manager();
    const row = await getReview(id);
    checkScope(row, user);
    if (String(row.id) !== id) throw new Error('Purchase unavailable.');
    return row;
}

export function canDecide(row, action) {
    return row.status === approvalStates.pending && canDecideRecord('purchase', action);
}

export async function decide(row, action, reason) {
    checkScope(row, manager());
    if (!canDecide(row, action)) throw new Error('Decision unavailable.');
    return decidePurchase(row.id, action, reason, row.version);
}
