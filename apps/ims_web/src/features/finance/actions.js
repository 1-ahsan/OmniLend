import apiRequest, { refreshPermissions } from '../../services/api/apiClient.js';
import { validReference } from '../../shared/utils/navigation.js';
import { hasPermission, sessionRevision, subscribeSession } from '../auth/utils/authSession.js';
import { canOpen, requireAccess } from '../auth/utils/portalAccess.js';
import { minorUnits } from '../purchase/utils/amounts.js';
import { actor, inBranch, manager, scoped } from './reads.js';

const cents = value => typeof value === 'string' ? minorUnits(value) : null;
const permission = (prefix, action) => hasPermission(prefix + ':' + action);

export function saleActions(sale) {
    if (!canOpen('sales') || !inBranch(sale) || !validReference(sale.id) || sale.status !== 'approved') return [];
    if (manager()) return sale.deliveredAt === null && sale.hasPendingReceipts === false
        && cents(sale.effectiveTotal) === 0n && hasPermission('sale:cancel') ? ['cancelSale'] : [];
    if (sale.deliveredAt === null && cents(sale.downPaymentDue) === 0n && sale.mode === 'installment') {
        return sale.awaitingDelivery && hasPermission('sale:deliver') ? ['deliver'] : [];
    }
    return canOpen('payments') && hasPermission('payment:record') && (sale.deliveredAt
        ? cents(sale.outstanding) > 0n : sale.deliveredAt === null && cents(sale.totalAmount) > 0n
            && (sale.mode === 'cash' || cents(sale.downPaymentDue) > 0n)) ? ['record'] : [];
}

export function paymentActions(row, proof) {
    if (!scoped(false, row) || !validReference(row.id)) return [];
    if (manager()) {
        return row.status === 'confirmed' && hasPermission('payment:reverse') && proof?.transactionId === row.id
            && proof.saleId === row.saleId && proof.lines?.length && proof.lines.every(line => line.kind === 'installment')
            ? ['reverse'] : [];
    }
    return row.status === 'recorded' ? ['confirm', 'void'].filter(name => permission('payment', name)) : [];
}

export function cashActions(row) {
    if (!canOpen('cash-handovers')) return [];
    if (!row) {
        const name = manager() ? 'request' : 'initiate';
        return permission('cash_handover', name) ? [name] : [];
    }
    if (!validReference(row.id) || !scoped(true, row) || row.status !== 'pending'
        || typeof row.managerInitiated !== 'boolean') return [];
    let name;
    if (manager() && actor().employeeId === row.managerId) {
        if (!row.managerInitiated || row.handedOverAt) name = 'decide';
        else if (row.handedOverAt === null) name = 'withdraw';
    } else if (!manager() && row.operatorId === actor().employeeId) {
        if (!row.managerInitiated) name = 'cancel';
        else if (row.handedOverAt === null) name = 'hand-over';
    }
    return name && permission('cash_handover', name.replace('-', '_')) ? [name] : [];
}

function money(value, allowZero = false) {
    if (typeof value !== 'string' || !/^\d{1,12}(?:\.\d{1,2})?$/.test(value) || (!allowZero && cents(value) === 0n)) {
        throw new Error('Enter ' + (allowZero ? 'a nonnegative' : 'a positive') + ' amount with up to 12 whole digits and two decimal places.');
    }
    return value;
}

function checkPayment(sale, value) {
    const due = cents(sale.mode === 'cash' ? sale.totalAmount : sale.downPaymentDue);
    if (!sale.deliveredAt && (due === null || cents(value) < due)) throw new Error('Cover the full upfront amount.');
    const limit = cents(sale.deliveredAt ? sale.outstanding : sale.totalAmount);
    if (limit === null || cents(value) > limit) throw new Error('Amount exceeds the unpaid sale amount.');
}

export function intent(action, { row, value, counterpart, proof, available, sale }) {
    let path;
    const body = {};
    if (['record', 'deliver', 'cancelSale'].includes(action)) {
        requireAccess(saleActions(row).includes(action));
        if (action === 'record') {
            path = '/payments';
            body.saleId = row.id;
            body.amount = money(value);
            checkPayment(row, value);
        } else path = '/sales/' + row.id + (action === 'deliver' ? '/deliver' : '/cancel');
    } else if (['confirm', 'void', 'reverse'].includes(action)) {
        requireAccess(paymentActions(row, proof).includes(action));
        path = '/payments/' + row.id + '/' + action;
        if (action === 'confirm' && sale) {
            requireAccess(inBranch(sale) && sale.id === row.saleId && sale.status === 'approved');
            if (!sale.deliveredAt && sale.mode === 'installment' && cents(sale.downPaymentDue) === 0n) {
                throw new Error('Deliver the sale first.');
            }
            checkPayment(sale, money(row.amount));
        }
    } else {
        requireAccess(cashActions(row).includes(action));
        if (action === 'request' || action === 'initiate') {
            if (!validReference(counterpart) || counterpart === actor().employeeId) throw new Error('Select the other employee.');
            path = '/cash-handovers' + (action === 'request' ? '/requests' : '');
            body[action === 'request' ? 'operatorId' : 'managerId'] = counterpart;
            body.amount = money(value);
            if (cents(available) === null || cents(value) > cents(available)) throw new Error('Verify the available cash before proceeding.');
        } else {
            path = '/cash-handovers/' + row.id + '/' + action;
            if (action === 'decide') body.countedAmount = money(value, true);
        }
    }
    if (['void', 'reverse', 'cancelSale'].includes(action)) {
        if (!value?.trim() || value.length > 500) throw new Error('Enter a reason of up to 500 characters.');
        body.reason = value.trim();
    }
    return { path, body: JSON.stringify(body), keyed: ['deliver', 'record', 'request', 'initiate'].includes(action) };
}

// Keep uncertain keys in this tab's memory only, scoped to the original session and target.
const uncertain = new Map();
const active = new Set();
let revisionAtOpen = sessionRevision();
subscribeSession(() => {
    if (revisionAtOpen === sessionRevision()) return;
    revisionAtOpen = sessionRevision();
    uncertain.clear();
    active.clear();
});

function scope(action, input) {
    return [sessionRevision(), action, input.row?.id || input.counterpart].join('/');
}

export function unresolved(action, input) {
    return uncertain.get(scope(action, input));
}

export function reconcile(action, input, previous) {
    const target = scope(action, input);
    if (!active.has(target) && uncertain.get(target) === previous) uncertain.delete(target);
}

export async function execute(action, input, retry) {
    const target = scope(action, input);
    if (active.has(target)) throw new Error('Transaction already in progress.');
    const revision = sessionRevision();
    const request = intent(action, input);
    const prior = uncertain.get(target);
    if ((prior && prior !== retry.current) || (retry.current && (retry.current.path !== request.path
        || retry.current.body !== request.body || retry.current.revision !== revision))) {
        throw new Error('Reconcile the earlier transaction first.');
    }
    active.add(target);
    try {
        await refreshPermissions();
        requireAccess(revision === sessionRevision());
        intent(action, input);
        if (request.keyed) {
            retry.current ??= { ...request, revision, key: crypto.randomUUID() };
            uncertain.set(target, retry.current);
        }
        const headers = request.keyed ? { 'Idempotency-Key': retry.current.key } : {};
        const { data } = await apiRequest(request.path, { method: 'POST', body: request.body, headers });
        if (!validReference(data?.id) || (input.row && action !== 'record' && data.id !== input.row.id)) {
            throw new Error('Invalid transaction result.');
        }
        uncertain.delete(target);
        retry.current = null;
        return data;
    } catch (error) {
        // A rejected replay cannot establish the outcome of an earlier interrupted call.
        if (!prior && [400, 401, 403, 404, 409].includes(error.status)) {
            uncertain.delete(target);
            retry.current = null;
        }
        throw error;
    } finally {
        active.delete(target);
    }
}
