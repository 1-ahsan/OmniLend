import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { clearSession, sessionSnapshot, setPermissions } from '../src/features/auth/utils/authSession.js';
import { canOpen } from '../src/features/auth/utils/portalAccess.js';

const hooks = registerHooks({
    resolve(name, context, next) {
        if (name === '../../config/env' && context.parentURL.endsWith('/apiClient.js'))
            return { shortCircuit: true, url: 'data:text/javascript,export const ENV={API_BASE_URL:""}' };
        return next(name, context);
    },
});
const { saleActions, cashActions, paymentActions, execute, intent } = await import('../src/features/finance/actions.js');
const { balance, history, receipt, transaction, operators } = await import('../src/features/finance/reads.js');
hooks.deregister();

const operatorId = crypto.randomUUID(), managerId = crypto.randomUUID(), branchId = crypto.randomUUID();
const grants = ['payment:view', 'payment:record', 'payment:confirm', 'payment:void', 'payment:reverse',
    'sale:view', 'sale:deliver', 'sale:cancel', 'employee:view',
    ...['view', 'request', 'withdraw', 'hand_over', 'decide', 'initiate', 'cancel'].map(key => 'cash_handover:' + key)];
const sale = { branchId, id: crypto.randomUUID(), status: 'approved', mode: 'installment', recoveryAgentId: null,
    outstanding: '80.01', downPaymentDue: '20.00', totalAmount: '100.01', deliveredAt: null,
    hasPendingReceipts: false, effectiveTotal: '0.00' };
const payment = { id: crypto.randomUUID(), branchId, saleId: sale.id, receivedBy: operatorId, status: 'recorded', amount: '20.00' };
const handover = { id: crypto.randomUUID(), operatorId, managerId, branchId, amount: '20.00',
    status: 'pending', managerInitiated: true, handedOverAt: null };

function login(t, manager = false, permissions = grants) {
    const user = { id: 'u', tenantId: 't', employeeId: manager ? managerId : operatorId, branchId, email: 'test@example.test',
        accountType: manager ? 'tenant_manager' : 'tenant_user', role: manager ? 'MANAGER' : 'DATA_OPERATOR', mustChangePassword: false };
    const claims = { ...user, exp: Date.now() / 1000 + 600, purpose: 'access', token_version: 1 };
    const values = { user: JSON.stringify(user), accessToken: 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test' };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
    t.after(() => { clearSession(); delete globalThis.sessionStorage; });
    setPermissions(sessionSnapshot(), permissions);
    return handler => t.mock.method(globalThis, 'fetch', async (url, options) => {
        if (url === '/auth/me') return Response.json({ success: true, data: { email: user.email, branch: { id: branchId }, permissions } });
        return handler(url, options);
    });
}

test('unassigned sales are payable and exact upfront, full cash, overdue and zero-upfront rules apply', t => {
    login(t);
    const record = (value, row = sale) => intent('record', { row, value });
    assert.deepEqual(saleActions(sale), ['record']);
    assert.deepEqual(JSON.parse(record('20.00').body), { saleId: sale.id, amount: '20.00' });
    for (const invalid of ['0', '19.99', '100.02', '1e2', '-1', '20.000', '1234567890123', ' 20', 20]) {
        assert.throws(() => record(invalid));
    }
    assert.throws(() => record('100.00', { ...sale, mode: 'cash' }));
    assert.ok(record('100.01', { ...sale, mode: 'cash' }).keyed);
    const delivered = { ...sale, deliveredAt: '2026-01-01', overdue: true };
    assert.throws(() => record('80.02', delivered));
    assert.ok(record('80.01', delivered));
    const zero = { ...sale, downPaymentDue: '0.00', awaitingDelivery: true };
    assert.deepEqual(saleActions(zero), ['deliver']);
    assert.deepEqual(intent('deliver', { row: zero }), { path: '/sales/' + sale.id + '/deliver', body: '{}', keyed: true });
    assert.throws(() => record('1', zero));
    assert.throws(() => intent('confirm', { row: payment, sale: zero }));
});

test('only the recording operator can confirm or void an open payment', t => {
    login(t);
    assert.deepEqual(paymentActions(payment), ['confirm', 'void']);
    assert.equal(intent('confirm', { row: payment, sale }).body, '{}');
    assert.throws(() => intent('void', { row: payment, value: '  ' }));
    assert.equal(intent('void', { row: payment, value: 'Incorrect amount' }).path, '/payments/' + payment.id + '/void');
    for (const patch of [{ receivedBy: managerId }, { branchId: 'elsewhere' }, { status: 'legacy' }, { status: 'confirmed' }]) {
        assert.deepEqual(paymentActions({ ...payment, ...patch }), []);
    }
    setPermissions(sessionSnapshot(), []);
    assert.equal(canOpen('payments'), false);
    assert.equal(canOpen('cash-handovers'), false);
    assert.deepEqual(paymentActions(payment), []);
    assert.deepEqual(cashActions(handover), []);
});

test('Manager cancellation requires undelivered and no pending or confirmed funds, reversal excludes upfront', t => {
    login(t, true);
    assert.equal(intent('cancelSale', { row: sale, value: 'Cancelled by customer' }).path, '/sales/' + sale.id + '/cancel');
    for (const patch of [{ deliveredAt: 'date' }, { hasPendingReceipts: true }, { effectiveTotal: '0.01' }, { status: 'cancelled' }]) {
        assert.deepEqual(saleActions({ ...sale, ...patch }), []);
    }
    const row = { ...payment, status: 'confirmed' };
    const proof = { transactionId: row.id, saleId: sale.id, lines: [{ kind: 'installment' }] };
    assert.deepEqual(paymentActions(row), []);
    assert.deepEqual(paymentActions(row, proof), ['reverse']);
    assert.equal(intent('reverse', { row, proof, value: 'Duplicate' }).path, '/payments/' + row.id + '/reverse');
    assert.deepEqual(paymentActions(row, { ...proof, lines: [...proof.lines, { kind: 'down_payment' }] }), []);
});

test('Manager requests, withdraws only before handover, and decides both flows with exact or mismatched count', async t => {
    const mock = login(t, true);
    const input = { counterpart: operatorId, available: '21.00', value: '21.00' };
    assert.deepEqual(cashActions(null), ['request']);
    assert.equal(intent('request', input).path, '/cash-handovers/requests');
    assert.throws(() => intent('request', { ...input, value: '21.01' }));
    assert.deepEqual(cashActions(handover), ['withdraw']);
    assert.throws(() => intent('decide', { row: handover, value: '20.00' }));
    assert.deepEqual(cashActions({ ...handover, managerId: 'other' }), []);
    const row = { ...handover, handedOverAt: 'date' };
    assert.deepEqual(cashActions(row), ['decide']);
    assert.deepEqual(cashActions({ ...handover, managerInitiated: false }), ['decide']);
    assert.throws(() => intent('withdraw', { row }));
    mock((url, options) => {
        assert.equal(url, '/cash-handovers/' + row.id + '/decide');
        const { countedAmount } = JSON.parse(options.body);
        assert.deepEqual(options.headers['Idempotency-Key'], undefined);
        return Response.json({ data: { ...row, countedAmount, status: countedAmount === row.amount ? 'confirmed' : 'rejected' } });
    });
    for (const value of ['20.00', '19.99', '0.00']) {
        const result = await execute('decide', { row, value }, { current: null });
        assert.equal(result.countedAmount, value);
        assert.equal(result.status, value === '20.00' ? 'confirmed' : 'rejected');
        assert.deepEqual(cashActions(result), []);
    }
});

test('Operator initiation, cancellation, physical acknowledgement and transfer conflict never auto-replay', async t => {
    const mock = login(t);
    assert.deepEqual(cashActions(null), ['initiate']);
    const input = { counterpart: managerId, available: '12.00', value: '12.00' };
    const initial = intent('initiate', input);
    assert.equal(initial.path, '/cash-handovers');
    assert.deepEqual(JSON.parse(initial.body), { managerId, amount: '12.00' });
    assert.deepEqual(cashActions({ ...handover, managerInitiated: false }), ['cancel']);
    assert.deepEqual(cashActions(handover), ['hand-over']);
    assert.deepEqual(cashActions({ ...handover, handedOverAt: 'date' }), []);
    assert.deepEqual(cashActions({ ...handover, operatorId: managerId }), []);
    const fetch = mock((url, options) => {
        assert.equal(url, '/cash-handovers/' + handover.id + '/hand-over');
        assert.equal(options.body, '{}');
        return Response.json({ message: 'Transfer due' }, { status: 409 });
    });
    await assert.rejects(execute('hand-over', { row: handover }, { current: null }), { status: 409 });
    assert.equal(fetch.mock.callCount(), 2);
});

test('uncertain payment retries preserve key and request, changed input blocked, fresh intent gets a new key', async t => {
    const calls = [];
    login(t)((url, options) => {
        assert.equal(url, '/payments');
        calls.push([options.headers['Idempotency-Key'], options.body]);
        if (calls.length === 1) throw new TypeError('Offline');
        return Response.json({ data: payment }, { status: 201 });
    });
    const retry = { current: null }, input = { row: sale, value: '20.00' };
    await assert.rejects(execute('record', input, retry));
    await assert.rejects(execute('record', { ...input, value: '20.01' }, retry), /Reconcile/);
    await execute('record', input, retry);
    await execute('record', input, retry);
    assert.match(calls[0][0], /^[a-f0-9-]{36}$/);
    assert.deepEqual(calls[0], calls[1]);
    assert.notEqual(calls[1][0], calls[2][0]);
});

test('scoped reads reject out-of-branch, wrong operator and wrong transaction, preserve exact balances', async t => {
    login(t)((url) => {
        if (url === '/cash-handovers/balances') return Response.json({ data: { branchId, operatorId, available: '0.00' } });
        if (url === '/payments/balance') return Response.json({ data: { branchId, operatorId: managerId, amount: '1.00' } });
        if (url === '/payments?page=1&limit=25&status=recorded&saleId=' + sale.id)
            return Response.json({ data: [payment], pagination: { page: 1, totalPages: 2 } });
        if (url === '/payments/' + payment.id) return Response.json({ data: { ...payment, branchId: 'other' } });
        if (url === '/payments/' + payment.id + '/receipt') return Response.json({ data: { ...payment, transactionId: 'other' } });
        throw new Error('Unexpected request');
    });
    assert.equal((await balance('[true,null]')).available, '0.00');
    await assert.rejects(balance('[false,null]'));
    const list = await history(JSON.stringify([false, 1, 'recorded', sale.id]));
    assert.equal(list.more, true);
    await assert.rejects(transaction(JSON.stringify([false, payment.id])));
    await assert.rejects(receipt(JSON.stringify([false, payment.id])));
    await assert.rejects(operators(1), { status: 403 });
});

test('pending search crosses empty history pages without unsupported query fields, with bounded continuation', async t => {
    const { pendingHistory } = await import('../src/features/finance/reads.js');
    const seen = [];
    login(t)((url) => {
        const page = seen.push(url);
        assert.equal(url, '/cash-handovers?page=' + page + '&limit=25');
        const status = page === 3 || page === 5 ? 'pending' : 'confirmed';
        return Response.json({ data: [{ ...handover, id: crypto.randomUUID(), status }],
            pagination: { page, limit: 25, hasMore: page < 5 } });
    });
    const first = await pendingHistory('[true,1,"pending"]');
    assert.equal(first.rows.length, 1);
    assert.equal(first.more, true);
    assert.equal(first.end, 4);
    assert.equal(seen.length, 4);
    const last = await pendingHistory('[true,2,"pending"]');
    assert.equal(last.rows.length, 1);
    assert.equal(last.start, 5);
    assert.equal(last.more, false);
    assert.equal(seen.length, 5);
});

test('in-flight duplicates blocked, unresolved handover survives reopening, conflicts preserve original key', async t => {
    const { unresolved, reconcile } = await import('../src/features/finance/actions.js');
    const attempts = [];
    login(t)((url, options) => {
        assert.equal(url, '/cash-handovers');
        attempts.push(options.headers['Idempotency-Key']);
        if (attempts.length === 1) throw new TypeError('Interrupted');
        return Response.json({ message: 'Reservation changed' }, { status: 409 });
    });
    const input = { counterpart: managerId, available: '40.00', value: '20.00' };
    const retry = { current: null };
    const first = execute('initiate', input, retry);
    await assert.rejects(execute('initiate', input, { current: null }), /already in progress/);
    await assert.rejects(first);
    assert.ok(retry.current.key);
    await assert.rejects(execute('initiate', input, { current: null }), /Reconcile/);
    const reopened = { current: unresolved('initiate', input) };
    assert.equal(reopened.current, retry.current);
    await assert.rejects(execute('initiate', input, reopened), { status: 409 });
    assert.deepEqual(attempts, [retry.current.key, retry.current.key]);
    assert.equal(unresolved('initiate', input), retry.current);
    reconcile('initiate', input, retry.current);
    assert.equal(unresolved('initiate', input), undefined);
});

test('unresolved financial retry state clears at session invalidation', async t => {
    const { unresolved } = await import('../src/features/finance/actions.js');
    login(t)(() => { throw new TypeError('Offline'); });
    const input = { row: sale, value: '20.00' };
    await assert.rejects(execute('record', input, { current: null }));
    assert.ok(unresolved('record', input));
    clearSession();
    assert.equal(unresolved('record', input), undefined);
});
