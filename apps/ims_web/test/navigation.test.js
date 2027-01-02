import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSession, sessionSnapshot, setPermissions } from '../src/features/auth/utils/authSession.js';
import { canVisit, optionalRead } from '../src/features/auth/utils/portalAccess.js';
import { directoryPath, homePath, returnPath, transactionPath } from '../src/shared/utils/navigation.js';

function manager(grants, branchId = 'a', change = {}) {
    const user = { id: 'u', tenantId: 't', employeeId: 'e', branchId, email: 'manager@example.test',
        accountType: 'tenant_manager', role: 'MANAGER', mustChangePassword: false, ...change };
    const claims = { ...user, purpose: user.mustChangePassword ? 'replace_password' : 'access', exp: Date.now() / 1000 + 600, token_version: 1 };
    const values = { user: JSON.stringify(user), accessToken: 'a.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.b' };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
    setPermissions(sessionSnapshot(), grants);
}

const id = '10101010-2222-4333-8444-555555555555';
const grants = ['product', 'vendor', 'inventory', 'purchase', 'purchase_return', 'vendor_payment',
    'stock_transfer', 'installment-plan'].flatMap(name => [name + ':view', name + ':approve']);

test('portal destinations and unknown route fallback respect role and permission', () => {
    for (const base of ['/manager', '/data-operator']) {
        const managerPortal = base === '/manager';
        manager(grants, 'a', managerPortal ? {} : { accountType: 'tenant_user', role: 'DATA_OPERATOR' });
        assert.equal(homePath(), base);
        for (const suffix of ['', '/profile', '/products', '/vendors', '/stock-overview', '/purchases', '/purchase-returns', '/vendor-payments'])
            assert.equal(canVisit(base + suffix), true, suffix);
        for (const page of ['approvals', 'approvals/plans', 'purchase-approvals', 'vendor-payment-approvals',
            'purchase-return-approvals', 'stock-transfer-approvals', 'stock-transfers'])
            assert.equal(canVisit(base + '/' + page), managerPortal, page);
        for (const page of ['customers', 'payments', 'reports', 'audit-logs', 'unknown'])
            assert.equal(canVisit(base + '/' + page), false);
    }
    assert.equal(transactionPath('PURCHASE', id, 'a'), null);
    assert.equal(transactionPath('STOCK_TRANSFER', id, 'a', 'a', 'b'), null);
    clearSession();
    assert.equal(homePath(), '/login');
});

test('transfer uses document reference and either participating branch', () => {
    manager(grants);
    for (const [from, to] of [['a','b'], ['b','a']])
        assert.equal(transactionPath('STOCK_TRANSFER', id, to, from, to), '/manager/stock-transfers/' + id);
    assert.equal(transactionPath('STOCK_TRANSFER', id, 'a', 'b', 'c'), null);
    assert.equal(transactionPath('STOCK_TRANSFER', id, 'a'), null);
    setPermissions(sessionSnapshot(), []);
    assert.equal(transactionPath('STOCK_TRANSFER', id, 'b', 'a', 'b'), null);
});

test('related documents require valid references and local scope', () => {
    manager(grants);
    for (const [type, page] of [['PURCHASE', 'purchases'], ['PURCHASE_RETURN', 'purchase-returns'], ['VENDOR_PAYMENT', 'vendor-payments']]) {
        assert.equal(transactionPath(type, id, 'a'), '/manager/' + page + '/' + id);
        assert.equal(transactionPath(type, id, 'b'), null);
        for (const bad of [undefined, null, '', '../edit']) assert.equal(transactionPath(type, bad, 'a'), null);
    }
    assert.equal(transactionPath('unknown', id, 'a'), null);
});

test('return paths retain inventory filters and reject foreign or revoked destinations', () => {
    manager(grants);
    const path = '/manager/stock-overview?page=3&view=units';
    assert.equal(returnPath(path), path);
    assert.equal(returnPath('/manager/vendor-payment-approvals/' + id), '/manager/vendor-payment-approvals/' + id);
    for (const bad of [undefined, '//example.org', '/manager/../vendors', '/data-operator/products', '/manager/purchases/new'])
        assert.equal(returnPath(bad), null);
    setPermissions(sessionSnapshot(), []);
    assert.equal(returnPath(path), null);
    assert.equal(directoryPath('purchases'), '/manager');
});

test('optional enrichment degrades independently and preserves authentication errors', async () => {
    manager(grants);
    for (const status of [403, 404, 503])
        assert.equal(await optionalRead(() => Promise.reject({ status }), 'reference', true), 'reference');
    await assert.rejects(optionalRead(() => Promise.reject({ status: 503 }), null), { status: 503 });
    await assert.rejects(optionalRead(() => Promise.reject({ status: 401 }), null, true), { status: 401 });
});

test('password replacement overrides remembered destinations', () => {
    manager(grants, 'a', { mustChangePassword: true });
    assert.equal(homePath(), '/replace-password');
    assert.equal(returnPath('/manager/products'), null);
    assert.equal(transactionPath('PURCHASE', id, 'a'), null);
});

test('optional purchase lookups cannot mask primary denial or expiry', async t => {
    const { registerHooks } = await import('node:module');
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name === '../../config/env' && context.parentURL.endsWith('/apiClient.js'))
                return { shortCircuit: true, url: 'data:text/javascript,export const ENV={API_BASE_URL:""}' };
            return next(name, context);
        },
    });
    t.after(() => hooks.deregister());
    const { getPurchase } = await import('../src/features/purchase/services/purchaseService.js');
    manager(grants);
    let primary = 200;
    let related = 503;
    t.mock.method(globalThis, 'fetch', async url => {
        if (url === '/auth/me') return Response.json({ success: true, data: { branch: { id: 'a' }, email: 'manager@example.test', permissions: grants } });
        if (url === '/purchases/' + id) return Response.json({ data: {
            id, branchId: 'a', vendorId: id, items: [{ productId: id, quantity: 1 }],
        } }, { status: primary });
        if (related === 200) return Response.json({ data: { id, name: 'Available', isActive: true } });
        return Response.json({ message: 'Unavailable' }, { status: related });
    });
    const purchase = await getPurchase(id);
    assert.equal(purchase.vendor.unavailable, true);
    assert.equal(purchase.lines[0].product.unavailable, true);
    related = 200;
    assert.equal((await getPurchase(id)).vendor.name, 'Available');
    primary = 403;
    await assert.rejects(getPurchase(id), { status: 403 });
    primary = 200;
    related = 401;
    await assert.rejects(getPurchase(id), /Session/);
});
