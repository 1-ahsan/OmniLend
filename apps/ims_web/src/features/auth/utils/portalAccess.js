import { getSession, sessionSnapshot, isCurrent, hasAllPermissions, hasAnyPermission, hasPermission } from './authSession.js';

const reviews = {
    'approvals/plans': 'installment-plan',
    'purchase-approvals': 'purchase',
    'vendor-payment-approvals': 'vendor_payment',
    'purchase-return-approvals': 'purchase_return',
    'stock-transfer-approvals': 'stock_transfer',
};

export function canCount(resource) {
    return canDecideRecord(resource, 'approve');
}

export function pendingReviewFilter(resource) {
    if (canCount(resource)) return { actionable: true };
    requireAccess(canDecideRecord(resource, 'reject'));
    return { status: 'pending_approval' };
}

export function canDecideRecord(resource, action) {
    const user = getSession()?.user;
    if (user?.accountType !== 'tenant_manager' || !user.branchId || !hasPermission(resource + ':view')) return false;
    if (action === 'reject') return hasPermission(resource + ':reject');
    return action === 'approve' && hasPermission(resource + ':approve')
        && (!['purchase', 'vendor_payment'].includes(resource) || hasPermission('vendor:view'));
}

export function canEditRecord(resource, correction) {
    const user = getSession()?.user;
    if (!user?.branchId) return false;
    const manager = user.accountType === 'tenant_manager';
    if (correction && !manager) return false;
    const required = [resource + ':view', resource + (correction ? ':correct' : ':update')];
    if (resource === 'vendor_payment') required.push('vendor:view', 'vendor_ledger:outstanding');
    if (resource === 'purchase' && !correction) required.push('vendor:view', 'product:view');
    return hasAllPermissions(required);
}

// Use registered route patterns, never a raw or encoded browser URL.
export function canVisit(path) {
    const user = getSession()?.user;
    if (!user) return false;
    const manager = user.accountType === 'tenant_manager';
    const base = manager ? '/manager' : '/data-operator';
    if (path === base || path === base + '/profile') return true;
    if (!path.startsWith(base + '/')) return false;
    const page = path.slice(base.length + 1);
    const all = (...codes) => hasAllPermissions(codes);
    const create = resource => hasPermission(resource + ':create')
        && (!manager || hasPermission(resource + ':approve'));

    switch (page) {
        case 'products': case 'products/:id': return hasPermission('product:view');
        case 'products/add': return hasPermission('product:create');
        case 'products/:id/edit': return all('product:view', 'product:update');
        case 'person-corrections': return !!user.branchId && !!user.employeeId && all('person:view', 'person_correction:view');
        case 'sale-drafts/new':
            return !!user.branchId && !!user.employeeId && all('sale_draft:create', 'person:lookup');
        case 'payments': case 'payments/:id': return !!user.branchId && hasPermission('payment:view');
        case 'cash-handovers': case 'cash-handovers/:id': return !!user.branchId && hasPermission('cash_handover:view');
        case 'sales': case 'sales/:id': return !!user.branchId && hasPermission('sale:view');
        case 'recovery': return manager && canVisit(base + '/sales');
        case 'sale-drafts/:id/commercial': return canVisit(base + '/sale-drafts/:id');
        case 'sale-drafts/:id/edit':
            return canVisit(base + '/sale-drafts/:id') && all('sale_draft:update', 'person:lookup');
        case 'sale-drafts': case 'sale-drafts/:id':
            return !!user.branchId && !!user.employeeId && hasPermission('sale_draft:view')
                && (page === 'sale-drafts' || hasPermission('person:view'));
        case 'customers': return all('person:search', 'customer:view');
        case 'customers/:id': return all('person:view', 'customer:view');
        case 'guarantors': return all('person:search', 'guarantor:view');
        case 'persons': return hasAnyPermission(['person:search', 'person:lookup']);
        case 'persons/:id': return hasPermission('person:view');
        case 'vendors': case 'vendors/:id': return hasPermission('vendor:view');
        case 'vendors/register': return manager && hasPermission('vendor:create');
        case 'vendors/:id/edit': return manager && all('vendor:view', 'vendor:update');
        case 'stock-overview': case 'stock-overview/:stockId': case 'stock-overview/units/:unitId':
            return hasPermission('inventory:view');
    }
    if (!user.branchId) return false;
    switch (page) {
        case 'purchases': case 'purchases/:id': return hasPermission('purchase:view');
        case 'purchases/new': return create('purchase') && all('vendor:view', 'product:view');
        case 'purchases/:id/edit': return canEditRecord('purchase', false) || canEditRecord('purchase', true);
        case 'vendor-payments': case 'vendor-payments/:id': return hasPermission('vendor_payment:view');
        case 'vendor-payments/new': return create('vendor_payment') && all('vendor:view', 'vendor_ledger:outstanding');
        case 'vendor-payments/:id/edit': return canEditRecord('vendor_payment', false) || canEditRecord('vendor_payment', true);
        case 'vendor-payments/:id/allocate':
            return manager && all('vendor_payment:view', 'vendor_payment:allocate', 'vendor:view', 'vendor_ledger:outstanding');
        case 'purchase-returns': case 'purchase-returns/:id': return hasPermission('purchase_return:view');
        case 'purchase-returns/new': case 'purchase-returns/:id/edit':
            return all('purchase_return:view', 'purchase:view', 'vendor:view', 'vendor_ledger:outstanding')
                && (page.endsWith('/new') ? create('purchase_return') : !manager && hasPermission('purchase_return:update'));
        case 'stock-transfers': case 'stock-transfers/:id': return manager && hasPermission('stock_transfer:view');
        case 'stock-transfers/new': return manager && all('stock_transfer:create', 'inventory:view');
        case 'approvals': return manager && (canVisit(base + '/person-corrections')
            || Object.keys(reviews).some(key => canVisit(base + '/' + key)));
        case 'purchase-approvals/:id':
            return manager && hasPermission('purchase:view')
                && (canDecideRecord('purchase', 'approve') || canDecideRecord('purchase', 'reject'));
        case 'approvals/plans':
            return manager && hasPermission('installment-plan:view')
                && hasAnyPermission(['installment-plan:approve', 'installment-plan:reject']);
        default: {
            const key = page.replace(/\/:id$/, '');
            if (!Object.hasOwn(reviews, key)) return false;
            const resource = reviews[key];
            return canCount(resource) ||
                (resource !== 'stock_transfer' && canDecideRecord(resource, 'reject'));
        }
    }
}

export function canOpen(page) {
    const base = getSession()?.user.accountType === 'tenant_manager' ? '/manager/' : '/data-operator/';
    return canVisit(base + page);
}

export function canResubmit(resource) {
    const user = getSession()?.user;
    if (user?.accountType !== 'tenant_user' || !user.branchId || !hasPermission(resource + ':view')) return false;
    if (resource === 'purchase_return') return hasPermission('purchase_return:create');
    if (resource === 'purchase') return hasAllPermissions(['purchase:create', 'vendor:view']);
    return resource === 'vendor_payment' && hasAllPermissions(['vendor_payment:submit', 'vendor:view']);
}

export function requireAccess(allowed) {
    if (!allowed) throw Object.assign(new Error('Access denied. Check your current permissions.'), { status: 403 });
}

export async function optionalRead(load, fallback, tolerateOutage = false) {
    const snapshot = sessionSnapshot();
    try {
        return await load();
    } catch (error) {
        if (error.status === 401 || !isCurrent(snapshot) || !getSession()) throw error;
        if (!tolerateOutage && ![403, 404].includes(error.status)) throw error;
        return fallback;
    }
}
