import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSession, isCurrent, sessionSnapshot, setPermissions } from '../src/features/auth/utils/authSession.js';
import { canDecideRecord, canCount, canVisit } from '../src/features/auth/utils/portalAccess.js';
import { categories, createCounter, summarizeApprovals } from '../src/features/approvals/utils/approvalCounts.js';

const resources = categories.map(([, , code]) => code);
const count = totalPending => ({ data: { totalPending } });
const tick = () => new Promise(resolve => setImmediate(resolve));

function manager(grants, branchId = 'a', change = {}) {
    const user = { id: 'u', tenantId: 't', employeeId: 'e', branchId, email: 'manager@example.test',
        accountType: 'tenant_manager', role: 'MANAGER', mustChangePassword: false, ...change };
    const claims = { ...user, purpose: 'access', exp: Date.now() / 1000 + 600, token_version: 1 };
    const values = { user: JSON.stringify(user), accessToken: 'a.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.b' };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
    setPermissions(sessionSnapshot(), grants);
}

const approvals = (...names) => ['vendor:view', ...names.flatMap(name => [name + ':view', name + ':approve'])];

test('each authorized resource contributes once, including a real zero', () => {
    manager(approvals(...resources));
    const queues = Object.fromEntries(resources.map((name, index) => [name, count(index)]));
    const result = summarizeApprovals(queues);
    assert.equal(result.items.length, 5);
    assert.equal(result.total, 10);
    assert.equal(result.incomplete, false);
    manager(approvals('installment-plan'));
    assert.equal(summarizeApprovals(queues).total, 0);
    assert.equal(summarizeApprovals(queues).items.length, 1);
});

test('unassigned, unavailable and inaccessible grants have no total or queue requests', async () => {
    for (const [grants, branch] of [[[], 'a'], [null, 'a'], [approvals(...resources), null]]) {
        manager(grants, branch);
        const result = summarizeApprovals({ purchase: count(9) });
        assert.equal(result.items.length, 0);
        assert.equal(result.total, null);
        let calls = 0;
        const queue = createCounter(() => calls++, () => canCount('purchase'));
        const stop = queue.subscribe(() => {});
        queue.retry();
        await tick();
        assert.equal(calls, 0);
        stop();
    }
});

test('approval-only and rejection-only access remain distinct', () => {
    manager(['installment-plan:view', 'installment-plan:reject', 'purchase:view', 'purchase:reject']);
    const result = summarizeApprovals({ purchase: count(5) });
    assert.deepEqual(result.items.map(item => item.reviewOnly), [true, true]);
    assert.equal(result.total, null);
    assert.equal(result.incomplete, false);
    assert.equal(canVisit('/manager/purchase-approvals/:id'), true);
    assert.equal(canVisit('/manager/purchase-approvals'), true);
    manager(['purchase:view', 'purchase:approve']);
    assert.equal(canCount('purchase'), false);
    manager(approvals('purchase'));
    assert.equal(summarizeApprovals({ purchase: count(5) }).total, 5);
});

test('partial loading, failure and invalid totals preserve the available subtotal', () => {
    manager(approvals('purchase', 'vendor_payment'));
    for (const other of [{ loading: true }, { error: 'Denied' }, count(-1), count('3'), count(1.5)]) {
        const result = summarizeApprovals({ purchase: count(0), vendor_payment: other });
        assert.equal(result.total, 0);
        assert.equal(result.incomplete, true);
        assert.equal(result.loading, Boolean(other.loading));
        assert.equal(result.failed, !other.loading);
    }
    const failed = summarizeApprovals({ purchase: { error: 'Offline' }, vendor_payment: { error: 'Denied' } });
    assert.equal(failed.total, null);
    assert.equal(failed.incomplete, true);
    assert.equal(failed.failed, true);
});

test('an unfiltered list supplies its full total without a second request', async () => {
    manager(approvals('purchase', 'purchase_return'));
    let calls = 0;
    const queue = createCounter(async () => ({ totalPending: ++calls === 1 ? 42 : 41 }), () => canCount('purchase'));
    const stop = queue.subscribe(() => {});
    const release = queue.follow({ total: 42 });
    await tick();
    assert.equal(calls, 0);
    assert.equal(queue.snapshot().data.totalPending, 42);
    release();
    queue.retry();
    await tick();
    const summary = () => summarizeApprovals({ purchase: queue.snapshot(), purchase_return: count(3) });
    assert.equal(summary().total, 45);
    queue.retry();
    await tick();
    assert.equal(summary().total, 44);
    stop();
});

test('revocation and concurrent requests ignore late results', async () => {
    manager(approvals('stock_transfer'));
    const resolves = [];
    const queue = createCounter(() => new Promise(resolve => resolves.push(resolve)), () => canCount('stock_transfer'));
    const stop = queue.subscribe(() => {});
    await tick();
    queue.retry();
    queue.retry();
    await tick();
    assert.equal(resolves.length, 2);
    resolves[1]({ totalPending: 2 });
    resolves[0]({ totalPending: 20 });
    await tick();
    assert.equal(queue.snapshot().data.totalPending, 2);
    queue.retry();
    await tick();
    setPermissions(sessionSnapshot(), []);
    resolves[2]({ totalPending: 99 });
    await tick();
    assert.equal(queue.snapshot().data, undefined);
    assert.equal(summarizeApprovals({ stock_transfer: queue.snapshot() }).items.length, 0);
    stop();
});

test('failed category retries independently and recovers to zero', async () => {
    manager(approvals('purchase'));
    let calls = 0;
    const queue = createCounter(async () => {
        if (!calls++) throw new Error('Unavailable');
        return { totalPending: 0 };
    }, () => canCount('purchase'));
    const stop = queue.subscribe(() => {});
    await tick();
    const result = summarizeApprovals({ purchase: { ...queue.snapshot(), retry: queue.retry } });
    assert.equal(result.items[0].error, 'Unavailable');
    result.items[0].retry();
    await tick();
    assert.equal(summarizeApprovals({ purchase: queue.snapshot() }).total, 0);
    stop();
});

test('purchase approval re-reads the actionable total, independent of the page length', async t => {
    manager(approvals('purchase'));
    const { registerHooks } = await import('node:module');
    const hooks = registerHooks({
        resolve(specifier, context, next) {
            if (specifier === '../../config/env' && context.parentURL.endsWith('/apiClient.js')) {
                return { shortCircuit: true, url: 'data:text/javascript,export const ENV={API_BASE_URL:""}' };
            }
            return next(specifier, context);
        },
    });
    const { listApprovals, decidePurchase } = await import('../src/features/purchase/services/approvalService.js')
        .finally(() => hooks.deregister());
    let total = 41;
    const calls = t.mock.method(globalThis, 'fetch', async (path, options) => {
        const row = { id: 'p', branchId: 'a' };
        if (options.method === 'POST') {
            assert.equal(path, '/purchases/p/approve');
            assert.deepEqual(JSON.parse(options.body), { version: 3 });
            total--;
            return Response.json({ data: { ...row, status: 'received' } });
        }
        assert.equal(path, '/purchases?actionable=true&limit=1');
        return Response.json({ data: [row], pagination: { page: 1, limit: 1, total, totalPages: total } });
    });
    const queue = createCounter(listApprovals, () => canCount('purchase'));
    const stop = queue.subscribe(() => {});
    await tick();
    const summary = () => summarizeApprovals({ purchase: queue.snapshot() });
    assert.equal(summary().total, 41);
    await decidePurchase('p', 'approve', null, 3);
    queue.retry();
    await tick();
    assert.equal(summary().items[0].pending, 40);
    assert.equal(summary().total, 40);
    assert.equal(calls.mock.callCount(), 3);
    stop();
});

test('logout, account switch and branch changes invalidate an outstanding count', async () => {
    for (const change of [{ id: 'other' }, { tenantId: 'next' }, { branchId: 'b' }, null]) {
        manager(approvals('purchase'));
        const snapshot = sessionSnapshot();
        let resolve;
        const queue = createCounter(() => new Promise(done => { resolve = done; }),
            () => isCurrent(snapshot) && canCount('purchase'));
        const stop = queue.subscribe(() => {});
        await tick();
        if (change) manager(approvals('purchase'), 'a', change);
        else clearSession();
        resolve({ totalPending: 84 });
        await tick();
        assert.equal(queue.snapshot().data, undefined);
        stop();
    }
});

test('vendor access gates both financial approval counts while preserving rejection', () => {
    for (const resource of ['purchase', 'vendor_payment']) {
        manager([resource + ':view', resource + ':approve', resource + ':reject']);
        assert.equal(canCount(resource), false);
        assert.equal(canDecideRecord(resource, 'reject'), true);
        const { items, total } = summarizeApprovals({ [resource]: count(10) });
        const path = resource === 'purchase' ? '/manager/purchase-approvals' : '/manager/vendor-payment-approvals';
        assert.deepEqual(items.map(item => [item.path, item.reviewOnly, item.pending]),
            [[path, true, null]]);
        assert.equal(total, null);
        manager(approvals(resource));
        assert.equal(canCount(resource), true);
    }
});

test('a paginated list supersedes pending badge requests and releases the count for filtered views', async () => {
    manager(approvals('stock_transfer'));
    let finish;
    const queue = createCounter(() => new Promise(resolve => { finish = resolve; }), () => canCount('stock_transfer'));
    const stop = queue.subscribe(() => {});
    await tick();
    const close = queue.follow({ total: 87 });
    finish({ totalPending: 100 });
    await tick();
    assert.equal(queue.snapshot().data.totalPending, 87);
    close();
    await tick();
    assert.equal(queue.snapshot().data.totalPending, 87);
    queue.retry();
    await tick();
    finish({ totalPending: 86 });
    await tick();
    assert.equal(queue.snapshot().data.totalPending, 86);
    stop();
    assert.equal(queue.snapshot().data, undefined);
});

test('an error cannot present an older count as verified', () => {
    manager(approvals('purchase'));
    const result = summarizeApprovals({ purchase: { ...count(12), error: 'Unavailable' } });
    assert.equal(result.total, null);
    assert.equal(result.incomplete, true);
    assert.equal(result.failed, true);
});
