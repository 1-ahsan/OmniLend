import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardAccess, dashboardMetrics } from '../src/features/dashboard/metrics.js';

const all = ['sale:view', 'payment:view', 'employee:view', 'cash_handover:view', 'inventory:view', 'sale_draft:view'];
const manager = { branchId: 'branch', accountType: 'tenant_manager' };
const sample = {
    businessDate: '2026-12-31', asOf: '2026-12-31T05:00:00Z',
    sales: { todayCount: 0, todayAmount: '9007199254740993.01' }, collections: { todayAmount: '5.00' },
    cashCustody: { managerAmount: '100.00', operatorAmount: '9.00', availableAmount: '7.00' },
    handovers: { pendingCount: 1, pendingAmount: '2.00' }, drafts: { openCount: 3 },
    inventory: { availableQuantity: 8, inStockProductCount: 4 }, receivables: { overdueAmount: '4.30' },
    recovery: [{ employeeId: 'agent', activeSalesCount: 5, overdueCount: 1, overdueAmount: '4.30' }],
};
test('operator gets count, personal activity and drafts even when manager fields arrive', () => {
    const access = dashboardAccess({ ...manager, accountType: 'tenant_user' }, all);
    const { cards, recovery } = dashboardMetrics(sample, access);
    assert.deepEqual(cards.map(pair => pair[1]), ['0', '5.00', '9.00', '7.00', '1', '2.00', '3']);
    assert.equal(recovery, null);
});
test('manager amounts remain distinct and exact, workload needs both grants', () => {
    const { cards, recovery } = dashboardMetrics(sample, dashboardAccess(manager, all));
    assert.equal(Object.fromEntries(cards)['Sales amount today'], '9007199254740993.01');
    assert.equal(Object.fromEntries(cards)['Collections today'], '5.00');
    assert.deepEqual(recovery, [['agent', '5', '1', '4.30']]);
    for (const missing of ['sale:view', 'employee:view']) {
        assert.equal(dashboardMetrics(sample, dashboardAccess(manager, all.filter(p => p !== missing))).recovery, null);
    }
});
test('invalid amounts unavailable, absent fields hidden, failed reads never turn into totals', () => {
    const access = dashboardAccess(manager, ['payment:view']);
    assert.deepEqual(dashboardMetrics({ ...sample, collections: { todayAmount: 0 } }, access).cards,
        [['Collections today', 'Unavailable']]);
    for (const data of [{ data: sample }, { ...sample, collections: undefined }, { success: false }]) {
        assert.throws(() => dashboardMetrics(data, access));
    }
});
test('reject missing branch, invalid role or absent grants', () => {
    assert.equal(dashboardAccess({ ...manager, branchId: null }, all), null);
    assert.equal(dashboardAccess({ ...manager, accountType: 'tenant_owner' }, all), null);
    assert.equal(dashboardAccess(manager, null), null);
    assert.equal(dashboardAccess(manager, []), null);
});
