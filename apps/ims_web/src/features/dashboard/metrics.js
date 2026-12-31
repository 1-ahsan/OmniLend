const unavailable = 'Unavailable';
const money = value => typeof value === 'string' && /^-?\d+\.\d{2}$/.test(value) ? value : unavailable;
const count = value => Number.isSafeInteger(value) && value >= 0 ? String(value) : unavailable;

export function dashboardAccess(user, permissions) {
    if (!user?.branchId || !['tenant_manager', 'tenant_user'].includes(user.accountType) || !permissions) return null;
    const manager = user.accountType === 'tenant_manager';
    const has = resource => permissions.includes(resource + ':view');
    const access = {
        manager,
        sales: has('sale'),
        collections: has('payment'),
        custody: has('cash_handover'),
        inventory: manager && has('inventory'),
        drafts: has('sale_draft'),
        recovery: manager && has('sale') && has('employee'),
    };
    return access.sales || access.collections || access.custody || access.inventory || access.drafts ? access : null;
}

export function dashboardMetrics(data, access) {
    if (!access || typeof data?.businessDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.businessDate)
        || typeof data.asOf !== 'string' || !Number.isFinite(Date.parse(data.asOf))) {
        throw new Error('Invalid dashboard response.');
    }
    const cards = [];
    function add(section, field, label, format = money) {
        if (section && Object.hasOwn(section, field)) cards.push([label, format(section[field])]);
    }
    if (access.sales) {
        add(data.sales, 'todayCount', 'Branch sales today', count);
        if (access.manager) {
            add(data.sales, 'todayAmount', 'Sales amount today');
            add(data.receivables, 'outstandingAmount', 'Outstanding');
            add(data.receivables, 'overdueAmount', 'Overdue amount');
            add(data.receivables, 'overdueCount', 'Overdue installments', count);
        }
    }
    if (access.collections) add(data.collections, 'todayAmount', access.manager ? 'Collections today' : 'My collections today');
    if (access.custody) {
        add(data.cashCustody, 'operatorAmount', access.manager ? 'Operator cash' : 'My cash');
        add(data.cashCustody, 'availableAmount', 'Available cash');
        if (access.manager) add(data.cashCustody, 'managerAmount', 'Manager cash');
        add(data.handovers, 'pendingCount', 'Pending handovers', count);
        add(data.handovers, 'pendingAmount', 'Pending handover amount');
    }
    if (access.inventory) {
        add(data.inventory, 'availableQuantity', 'Available units', count);
        add(data.inventory, 'inStockProductCount', 'Products in stock', count);
    }
    if (access.drafts) add(data.drafts, 'openCount', 'Open branch drafts', count);
    const recovery = access.recovery && Array.isArray(data.recovery) ? data.recovery.map(row => [
        typeof row?.employeeId === 'string' && row.employeeId ? row.employeeId : unavailable,
        count(row?.activeSalesCount), count(row?.overdueCount), money(row?.overdueAmount),
    ]) : null;
    if (!cards.length && !recovery) throw new Error('Missing dashboard metrics.');
    return { businessDate: data.businessDate, asOf: data.asOf, cards, recovery };
}
