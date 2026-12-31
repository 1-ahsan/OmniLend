import { pendingReviewFilter } from '../src/features/auth/utils/portalAccess.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getSession, sessionSnapshot, setPermissions, permissionState, sessionRevision } from '../src/features/auth/utils/authSession.js';
import { canVisit, canCount, canDecideRecord, canEditRecord } from '../src/features/auth/utils/portalAccess.js';
import { canEditPlan, canDeletePlan, hasReviewPermission } from '../src/features/product/utils/planAccess.js';
import { allowed } from '../src/features/stockTransfer/utils/lifecycle.js';

function session(manager, permissions, branchId = 'a') {
    const user = {
        id: 'u', tenantId: 't', employeeId: 'e', email: 'user@example.test', branchId,
        accountType: manager ? 'tenant_manager' : 'tenant_user',
        role: manager ? 'MANAGER' : 'DATA_OPERATOR', mustChangePassword: false,
    };
    const claims = { ...user, exp: Date.now() / 1000 + 600, token_version: 1, purpose: 'access' };
    const accessToken = 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test';
    const values = { user: JSON.stringify(user), accessToken };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null };
    setPermissions(sessionSnapshot(), permissions);
    return getSession().user;
}

test('manager creation requires auto-approval and form dependencies', () => {
    const grants = ['purchase:create', 'product:view', 'vendor:view'];
    session(true, grants);
    assert.equal(canVisit('/manager/purchases/new'), false);
    session(true, [...grants, 'purchase:approve']);
    assert.equal(canVisit('/manager/purchases/new'), true);
    assert.equal(canVisit('/data-operator/purchases/new'), false);
    assert.equal(canVisit('/manager/purchases/:id/edit'), false);
});

test('operator can submit a purchase but cannot enter manager or transfer routes', () => {
    session(false, ['purchase:create', 'product:view', 'vendor:view', 'stock_transfer:view', 'vendor:update']);
    assert.equal(canVisit('/data-operator/purchases/new'), true);
    assert.equal(canVisit('/manager/purchases/new'), false);
    assert.equal(canVisit('/data-operator/stock-transfers'), false);
    assert.equal(canVisit('/data-operator/vendors/:id/edit'), false);
});

test('view, allocation and correction are independent and refresh revokes access', () => {
    session(true, ['vendor_payment:view']);
    assert.equal(canVisit('/manager/vendor-payments/:id'), true);
    assert.equal(canVisit('/manager/vendor-payments/:id/allocate'), false);
    const grants = ['vendor_payment:view', 'vendor_payment:allocate', 'vendor:view'];
    setPermissions(sessionSnapshot(), grants);
    assert.equal(canVisit('/manager/vendor-payments/:id/allocate'), false);
    setPermissions(sessionSnapshot(), [...grants, 'vendor_ledger:outstanding']);
    assert.equal(canVisit('/manager/vendor-payments/:id/allocate'), true);
    assert.equal(canEditRecord('vendor_payment', true), false);
    setPermissions(sessionSnapshot(), []);
    assert.equal(canVisit('/manager/vendor-payments/:id'), false);
});

test('approval and rejection are independent, including actionable counts', () => {
    for (const resource of ['purchase', 'vendor_payment', 'purchase_return']) {
        for (const action of ['reject', 'approve']) {
            session(true, [resource + ':view', resource + ':' + action, 'vendor:view']);
            assert.equal(canDecideRecord(resource, action), true);
            assert.equal(canDecideRecord(resource, action === 'reject' ? 'approve' : 'reject'), false);
            assert.equal(canCount(resource), action === 'approve');
        }
    }
    session(true, ['purchase:view', 'purchase:reject']);
    assert.equal(canVisit('/manager/purchase-approvals/:id'), true);
    assert.equal(canVisit('/manager/purchase-approvals'), true);
});

test('queue routes and filters follow current grants', () => {
    for (const [resource, page] of Object.entries({
        purchase: 'purchase-approvals', vendor_payment: 'vendor-payment-approvals',
        purchase_return: 'purchase-return-approvals', stock_transfer: 'stock-transfer-approvals',
        'installment-plan': 'approvals/plans',
    })) {
        for (const approve of [true, false]) for (const reject of [true, false]) {
            const grants = ['vendor:view', resource + ':view'];
            if (approve) grants.push(resource + ':approve');
            if (reject) grants.push(resource + ':reject');
            session(true, grants);
            const visible = approve || (reject && resource !== 'stock_transfer');
            assert.equal(canVisit('/manager/' + page), visible);
            assert.equal(canCount(resource), approve);
            assert.equal(canDecideRecord(resource, 'reject'), reject);
            assert.equal(canDecideRecord(resource, 'approve'), approve);
            if (visible && !['stock_transfer', 'installment-plan'].includes(resource)) {
                assert.deepEqual(pendingReviewFilter(resource),
                    approve ? { actionable: true } : { status: 'pending_approval' });
            }
            setPermissions(sessionSnapshot(), grants.filter(code => code !== resource + ':view'));
            assert.equal(canVisit('/manager/' + page), false);
        }
    }
});

test('unavailable grants and missing branch fail closed', () => {
    const user = session(true, null);
    const plan = { createdBranchId: 'a', approvalStatus: 'pending' };
    assert.equal(canVisit('/manager/stock-overview'), false);
    assert.equal(canEditPlan(user, plan, 'a'), false);
    assert.equal(canDeletePlan(user, plan, 'a'), false);
    assert.equal(hasReviewPermission(user, 'reject'), false);
    session(true, ['purchase:view'], null);
    assert.equal(canVisit('/manager/purchases'), false);
});

test('plan ownership, status and branch apply alongside grants', () => {
    const user = session(false, ['installment-plan:view', 'installment-plan:update']);
    const plan = { createdBranchId: 'a', createdByUserId: 'u', approvalStatus: 'pending' };
    assert.equal(canEditPlan(user, plan), true);
    assert.equal(canEditPlan(user, { ...plan, createdByUserId: 'other' }), false);
    assert.equal(canEditPlan(user, { ...plan, approvalStatus: 'approved' }), false);
    assert.equal(canEditPlan(user, { ...plan, createdBranchId: 'b' }), false);
});

test('transfer actions require permission, correct branch and lifecycle', () => {
    const row = { sourceBranchId: 'a', destinationBranchId: 'b', status: 'pending_approval', requestedBy: 'other' };
    const user = session(true, ['stock_transfer:view', 'stock_transfer:approve', 'stock_transfer:receive']);
    assert.equal(allowed(row, user, 'approve'), true);
    assert.equal(allowed({ ...row, requestedBy: 'u' }, user, 'approve'), false);
    assert.equal(allowed(row, user, 'reject'), false);
    assert.equal(allowed(row, user, 'receive'), false);
    assert.equal(allowed({ ...row, status: 'in_transit' }, { ...user, branchId: 'b' }, 'receive'), true);
});

test('manager with all workflow grants can open operational routes', () => {
    const resources = ['product', 'installment-plan', 'vendor', 'purchase', 'purchase_return',
        'vendor_payment', 'inventory', 'stock_transfer'];
    session(true, [...resources.map(resource => resource + ':view'), 'vendor_ledger:outstanding',
        'stock_transfer:create', 'purchase_return:create', 'purchase_return:approve', 'installment-plan:reject']);
    for (const page of ['products', 'vendors', 'purchases', 'purchase-returns/new', 'vendor-payments',
        'stock-overview', 'stock-transfers/new', 'approvals/plans', 'approvals']) {
        assert.equal(canVisit('/manager/' + page), true, page);
    }
    assert.equal(canCount('installment-plan'), false);
});

// Resolve Vite's environment import in Node without changing the application config.
const { registerHooks } = await import('node:module');
const hooks = registerHooks({
    resolve(specifier, context, next) {
        if (specifier === '../../config/env' && context.parentURL.endsWith('/apiClient.js')) {
            return { shortCircuit: true, url: 'data:text/javascript,export const ENV={API_BASE_URL:""}' };
        }
        return next(specifier, context);
    },
});
const { default: api, refreshPermissions } = await import('../src/services/api/apiClient.js');
const { default: products } = await import('../src/features/product/services/productService.js');
const { default: plans } = await import('../src/features/product/services/installmentPlanService.js');
const { changeVendorStatus, relatedVendor } = await import('../src/features/vendor/services/vendorService.js');
const { getPurchase, savePurchase } = await import('../src/features/purchase/services/purchaseService.js');
const { savePayment } = await import('../src/features/vendorPayment/services/paymentService.js');
const { submitReturn, decideReturn } = await import('../src/features/purchaseReturn/services/returnService.js');
const { saveTransfer, readTransfers } = await import('../src/features/stockTransfer/services/transferService.js');
hooks.deregister();

test('refresh compares grant sets, preserves snapshots and responds to revocation', async t => {
    const original = ['vendor:view', 'vendor:create'];
    session(true, original);
    const before = permissionState();
    let permissions = original;
    t.mock.method(globalThis, 'fetch', async () => Response.json({
        success: true, data: { branch: { id: 'a' }, email: 'user@example.test', permissions },
    }));
    await refreshPermissions();
    assert.equal(permissionState(), before);
    permissions = ['vendor:create', 'vendor:view', 'vendor:create'];
    await refreshPermissions();
    assert.equal(permissionState(), before);
    permissions = [...original, 'inventory:view'];
    await refreshPermissions();
    assert.equal(canVisit('/manager/vendors/register'), true);
    permissions = ['vendor:view'];
    await refreshPermissions();
    assert.equal(canVisit('/manager/vendors/register'), false);
    assert.equal(canVisit('/manager/vendors'), true);
});

test('revoked actions fail before fetch, even from previously obtained handlers', async t => {
    const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
    session(true, ['product:view', 'product:delete', 'vendor:view', 'vendor:deactivate']);
    const mutations = [
        () => products.deleteProduct('p'),
        () => changeVendorStatus('v', false),
        () => plans.updatePlan('id', {}),
        () => savePurchase('id', 'approve', {}),
        () => savePayment('id', 'allocations', {}),
        () => decideReturn('id', 'reject', 'reason', 1),
        () => saveTransfer(null, 'create', {}, {}, sessionRevision()),
    ];
    for (const grants of [[], null]) {
        setPermissions(sessionSnapshot(), grants);
        for (const call of mutations) await assert.rejects(call, { status: 403 });
    }
    assert.equal(request.mock.callCount(), 0);
});

test('manager auto-approval and inline vendor creation require additional grants', async t => {
    const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
    const grants = ['vendor:view', 'vendor_ledger:outstanding', 'product:view', 'purchase:view',
        'purchase_return:view', 'installment-plan:view', 'installment-plan:create', 'purchase:create',
        'purchase_return:create', 'vendor_payment:create'];
    session(true, grants);
    await assert.rejects(plans.createPlan('p', {}), { status: 403 });
    await assert.rejects(savePurchase(null, '', {}), { status: 403 });
    await assert.rejects(savePayment(null, '', {}), { status: 403 });
    await assert.rejects(submitReturn(null, {}), { status: 403 });
    setPermissions(sessionSnapshot(), [...grants, 'purchase:approve']);
    await assert.rejects(savePurchase(null, '', { vendor: {} }), { status: 403 });
    assert.equal(request.mock.callCount(), 0);
});

test('independent approve and reject grants permit only their own requests', async t => {
    const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { id: 'r', status: 'approved' } }));
    for (const action of ['approve', 'reject']) {
        session(true, ['purchase_return:view', 'purchase_return:' + action]);
        await decideReturn('r', action, 'reason', 1);
        await assert.rejects(decideReturn('r', action === 'reject' ? 'approve' : 'reject', 'reason', 1), { status: 403 });
    }
    assert.deepEqual(request.mock.calls.map(call => call.arguments[0]), ['/purchase-returns/r/approve', '/purchase-returns/r/reject']);
});

test('optional vendor, product, inventory and history denials preserve primary records', async t => {
    const permissions = ['purchase:view', 'vendor:view', 'product:view', 'inventory:view', 'stock_transfer:view', 'stock_transfer:history'];
    session(true, permissions);
    t.mock.method(globalThis, 'fetch', async url => {
        if (url === '/auth/me') return Response.json({ success: true, data: { branch: { id: 'a' }, email: 'user@example.test', permissions } });
        if (url === '/purchases/p') return Response.json({ data: {
            id: 'p', branchId: 'a', vendorId: 'v', items: [{ productId: 'item', quantity: 1 }],
        } });
        if (url === '/stock-transfers/t') return Response.json({ data: {
            id: 't', sourceBranchId: 'a', destinationBranchId: 'b', items: [], units: [],
        } });
        return Response.json({ message: 'Denied' }, { status: 403 });
    });
    const purchase = await getPurchase('p');
    assert.equal(purchase.vendor.id, 'v');
    assert.equal(purchase.lines[0].product.id, 'item');
    assert.equal((await relatedVendor('v')).id, 'v');
    const transfer = await readTransfers(JSON.stringify([sessionRevision(), 'detail', { id: 't' }]));
    assert.equal(transfer.id, 't');
    assert.equal(transfer.events, undefined);
    assert.equal(getSession().user.id, 'u');
    await assert.rejects(readTransfers(JSON.stringify([sessionRevision(), 'options', {}])), { status: 403 });
});

test('FE-FIX-01 preserves 204, rejects malformed JSON and retains position zero', async t => {
    session(true, []);
    const conflict = { message: 'Limit', code: 'PARTICIPATION_LIMIT_EXCEEDED', category: 'customer', position: 0 };
    const responses = [new Response(null, { status: 204 }), new Response('{'), Response.json(conflict, { status: 409 })];
    t.mock.method(globalThis, 'fetch', async () => responses.shift());
    assert.equal(await api('/discard'), null);
    await assert.rejects(api('/invalid'), { status: 200, message: /Unexpected/ });
    await assert.rejects(api('/conflict'), { ...conflict, status: 409 });
});

test('sales and approval review routes respect branch, role and participant access', () => {
    const grants = ['sale:view', 'sale_draft:view'];
    session(false, grants);
    assert.equal(canVisit('/data-operator/sales'), true);
    assert.equal(canVisit('/data-operator/sales/:id'), true);
    assert.equal(canVisit('/data-operator/recovery'), false);
    assert.equal(canVisit('/data-operator/sale-drafts/:id/commercial'), false);
    session(true, [...grants, 'person:view']);
    assert.equal(canVisit('/manager/recovery'), true);
    assert.equal(canVisit('/manager/sale-drafts/:id/commercial'), true);
    session(true, grants, null);
    assert.equal(canVisit('/manager/sales'), false);
    assert.equal(canVisit('/manager/recovery'), false);
});
