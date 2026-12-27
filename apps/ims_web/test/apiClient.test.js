import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { clearSession, getSession, hasPermission, sessionSnapshot, setPermissions } from '../src/features/auth/utils/authSession.js';

const hooks = registerHooks({
    resolve(name, context, next) {
        if (name === '../../config/env' && context.parentURL.endsWith('/apiClient.js'))
            return { shortCircuit: true, url: 'data:text/javascript,export const ENV={API_BASE_URL:""}' };
        return next(name, context);
    },
});
const { default: request, refreshPermissions } = await import('../src/services/api/apiClient.js');
hooks.deregister();

function session(t, seconds = 600) {
    const user = { id: 'u', tenantId: 't', employeeId: 'e', branchId: 'a', email: 'manager@example.test',
        accountType: 'tenant_manager', role: 'MANAGER', mustChangePassword: false };
    const claims = { ...user, exp: Date.now() / 1000 + seconds, purpose: 'access', token_version: 1 };
    const values = { user: JSON.stringify(user), accessToken: 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test' };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
    t.after(() => { clearSession(); delete globalThis.sessionStorage; });
    setPermissions(sessionSnapshot(), ['purchase:view']);
    return t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected request'); });
}

test('JSON and idempotency headers survive purchase submission', async t => {
    const fetch = session(t);
    const payload = { success: true, data: { id: 'p' } };
    fetch.mock.mockImplementation((url, options) => {
        assert.equal(url, '/purchases');
        assert.equal(options.headers['Idempotency-Key'], 'fixture-key');
        assert.equal(options.headers['Content-Type'], 'application/json');
        assert.equal(options.headers.Authorization, 'Bearer ' + sessionSnapshot().token);
        return Response.json(payload, { status: 201 });
    });
    assert.deepEqual(await request('/purchases', {
        method: 'POST', body: '{}', headers: { 'Idempotency-Key': 'fixture-key' },
    }), payload);
});

test('204 alone permits an empty successful body', async t => {
    const fetch = session(t);
    fetch.mock.mockImplementation(() => new Response(null, { status: 204 }));
    assert.equal(await request('/product/p', { method: 'DELETE' }), null);
    for (const body of ['', '{']) {
        fetch.mock.mockImplementation(() => new Response(body));
        await assert.rejects(request('/product'), { status: 200, message: /Unexpected server response/ });
    }
});

test('validation and ordinary conflict messages preserve status', async t => {
    const fetch = session(t);
    for (const status of [400, 409]) {
        const message = status === 400 ? 'Invalid input' : 'Version conflict';
        fetch.mock.mockImplementation(() => Response.json({ message }, { status }));
        await assert.rejects(request('/purchases/p'), { status, message });
    }
});

test('participation conflicts retain buyer zero and guarantor position without unrelated fields', async t => {
    const fetch = session(t);
    for (const [position, category] of [[0, 'customer'], [1, 'guarantor']]) {
        const body = { message: 'Participation limit exceeded', code: 'PARTICIPATION_LIMIT_EXCEEDED', position, category };
        fetch.mock.mockImplementation(() => Response.json({ ...body, extra: 'private' }, { status: 409 }));
        await assert.rejects(request('/sale-drafts', { method: 'POST', body: '{}' }), error => {
            assert.equal(error.message, body.message);
            assert.deepEqual({ ...error }, { status: 409, code: body.code, position, category });
            return true;
        });
    }
});

test('401 invalidates the authenticated session', async t => {
    const fetch = session(t);
    fetch.mock.mockImplementation(() => new Response(null, { status: 401 }));
    await assert.rejects(request('/auth/me'), { status: 401 });
    assert.equal(getSession(), null);
});

test('expired local session stops before fetch', async t => {
    const fetch = session(t, -60);
    await assert.rejects(request('/auth/me'), /Session expired/);
    assert.equal(fetch.mock.callCount(), 0);
});

test('403 refreshes permissions once and keeps the authenticated identity', async t => {
    const fetch = session(t);
    fetch.mock.mockImplementation(url => url === '/auth/me'
        ? Response.json({ success: true, data: { email: 'manager@example.test', permissions: ['vendor:view'] } })
        : Response.json({ message: 'Denied' }, { status: 403 }));
    await assert.rejects(request('/purchases'), { status: 403 });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(fetch.mock.callCount(), 2);
    assert.equal(getSession().user.id, 'u');
    assert.equal(hasPermission('purchase:view'), false);
    assert.equal(hasPermission('vendor:view'), true);
});

test('failed permission refresh fails closed without logging out on network loss', async t => {
    const fetch = session(t);
    fetch.mock.mockImplementation(() => { throw new TypeError('offline'); });
    await assert.rejects(refreshPermissions(), /Unable to connect/);
    assert.equal(hasPermission('purchase:view'), false);
    assert.equal(getSession().user.id, 'u');
});
