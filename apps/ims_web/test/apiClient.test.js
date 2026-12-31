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
        ? Response.json({ success: true, data: { branch: { id: 'a' }, email: 'manager@example.test', permissions: ['vendor:view'] } })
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

test('commercial GET and keyed PUT require person and inventory permissions', async t => {
    const { loadCommercial, loadPolicy, saveCommercial } = await import('../src/features/saleDraft/services/commercialService.js');
    const fetch = session(t);
    const id = crypto.randomUUID();
    const path = '/sale-drafts/' + id + '/commercial';
    const form = { mode: 'cash', items: [{ productId: crypto.randomUUID() }] };
    const retry = { current: null };
    await assert.rejects(loadCommercial(id), { status: 403 });
    setPermissions(sessionSnapshot(), ['sale_draft:view']);
    await assert.rejects(saveCommercial(id, 1, form, null, retry), { status: 403 });
    await assert.rejects(loadPolicy('commercial-pricing'), { status: 403 });
    assert.equal(fetch.mock.callCount(), 0);
    setPermissions(sessionSnapshot(), ['sale_draft:view', 'person:view']);
    const grants = ['sale_draft:view', 'sale_draft:update', 'person:view', 'person:lookup', 'inventory:view'];
    const attempts = [];
    let version = 1;
    fetch.mock.mockImplementation((url, options) => {
        if (url === '/auth/me') return Response.json({ success: true, data: {
            branch: { id: 'a' }, email: 'manager@example.test', permissions: grants,
        } });
        assert.equal(url, path);
        if (options.method === 'GET') return Response.json({ data: { id, version, items: form.items, quote: null } });
        assert.equal(options.method, 'PUT');
        attempts.push([options.headers['Idempotency-Key'], options.body]);
        if (attempts.length === 1) throw new TypeError('Network');
        if (attempts.length === 3) return Response.json({ message: 'Stale' }, { status: 409 });
        version++;
        return new Response(null, { status: 204 });
    });
    assert.equal((await loadCommercial(id)).version, 1);
    setPermissions(sessionSnapshot(), grants.slice(0, -1));
    await assert.rejects(saveCommercial(id, 1, form, null, retry), { status: 403 });
    setPermissions(sessionSnapshot(), grants);
    await assert.rejects(saveCommercial(id, 1, form, null, retry), /Unable to connect/);
    assert.ok(retry.current.key);
    await assert.rejects(saveCommercial(id, 2, form, null, retry), /Reload/);
    await saveCommercial(id, 1, form, null, retry);
    assert.equal(retry.current, null);
    assert.deepEqual(attempts[0], attempts[1]);
    assert.equal((await loadCommercial(id)).version, 2);
    await assert.rejects(saveCommercial(id, 2, form, null, retry), { status: 409 });
    assert.notEqual(attempts[1][0], attempts[2][0]);
    assert.equal(retry.current, null);
});

test('a changed branch or lost assignment invalidates the session before a privileged sale action', async t => {
    const { reassign } = await import('../src/features/sales/sales.js');
    const fetch = session(t);
    const permissions = ['sale:view', 'sale:reassign'];
    const original = { ...globalThis.sessionStorage };
    const user = original.getItem('user');
    const token = original.getItem('accessToken');
    for (const branch of [null, { id: 'b' }]) {
        const values = { user, accessToken: token };
        globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
        setPermissions(sessionSnapshot(), permissions);
        fetch.mock.mockImplementation(url => {
            assert.equal(url, '/auth/me');
            return Response.json({ success: true, data: { branch, email: 'manager@example.test', permissions } });
        });
        await assert.rejects(reassign({ id: crypto.randomUUID(), branchId: 'a', mode: 'installment', status: 'approved',
            recoveryAssignmentRevision: 0, recoveryAgentId: null }, crypto.randomUUID(), 'Coverage'), /Branch assignment/);
        assert.equal(getSession(), null);
    }
    assert.equal(fetch.mock.callCount(), 2);
});

test('approval uses explicitly reviewed versions, installment agent and optional referral, never a draft key', async t => {
    const { approve, approvalBody } = await import('../src/features/sales/sales.js');
    const fetch = session(t);
    const permissions = ['sale:view', 'sale:approve', 'sale_draft:view', 'person:view', 'sale_draft:update', 'inventory:view'];
    const id = crypto.randomUUID(), agent = crypto.randomUUID(), referral = crypto.randomUUID();
    const draft = { id: crypto.randomUUID(), version: 7, branchId: 'a', buyer: { kind: 'existing', id },
        guarantors: [{ kind: 'provisional' }] };
    const terms = { version: 7, quote: [['Selling price', '33.20']],
        form: { mode: 'installment', months: '4', items: [{ inventoryUnitId: crypto.randomUUID() }] } };
    const reviews = { [id]: 3 };
    assert.throws(() => approvalBody(draft, terms, {}, agent));
    assert.throws(() => approvalBody(draft, terms, reviews));
    assert.throws(() => approvalBody({ ...draft, buyer: null }, terms, reviews, agent));
    assert.throws(() => approvalBody({ ...draft, version: 6 }, terms, reviews, agent));
    const cash = { ...terms, form: { ...terms.form, mode: 'cash' } };
    assert.throws(() => approvalBody(draft, cash, reviews, agent));
    assert.deepEqual(approvalBody(draft, cash, reviews), { version: 7, reviewedVersions: reviews });
    await assert.rejects(approve(draft, terms, reviews, agent), { status: 403 });
    setPermissions(sessionSnapshot(), permissions);
    fetch.mock.mockImplementation((url, options) => {
        if (url === '/auth/me') return Response.json({ success: true,
            data: { branch: { id: 'a' }, email: 'manager@example.test', permissions } });
        assert.equal(url, '/sale-drafts/' + draft.id + '/approve');
        assert.equal(options.method, 'POST');
        assert.equal(options.headers['Idempotency-Key'], undefined);
        assert.deepEqual(JSON.parse(options.body), { version: 7, reviewedVersions: reviews,
            recoveryAgentId: agent, referringEmployeeId: referral });
        return Response.json({ message: 'Stale' }, { status: 409 });
    });
    await assert.rejects(approve(draft, terms, reviews, agent, referral), { status: 409 });
    assert.equal(fetch.mock.callCount(), 2);
});

test('assignment revision zero is valid, missing assignment fields never imply unassigned', async t => {
    const { canAssign, reassign, listSales, agents, overdue, employees } = await import('../src/features/sales/sales.js');
    const fetch = session(t);
    const permissions = ['sale:view', 'sale:reassign', 'employee:view', 'sale:approve', 'sale_draft:view',
        'person:view', 'sale_draft:update', 'inventory:view'];
    setPermissions(sessionSnapshot(), permissions);
    const agent = crypto.randomUUID();
    const row = { id: crypto.randomUUID(), branchId: 'a', mode: 'installment', status: 'approved', lifecycle: 'overdue',
        recoveryAssignmentRevision: 0, recoveryAgentId: null };
    assert.equal(canAssign(row), true);
    for (const patch of [{ branchId: 'b' }, { status: 'completed' }, { mode: 'cash' },
        { recoveryAgentId: undefined }, { recoveryAssignmentRevision: null }]) {
        assert.equal(canAssign({ ...row, ...patch }), false);
    }
    await assert.rejects(reassign({ ...row, recoveryAgentId: agent }, agent, 'Coverage'));
    await assert.rejects(reassign(row, agent, '  '));
    assert.equal(fetch.mock.callCount(), 0);
    fetch.mock.mockImplementation((url, options) => {
        const pagination = { page: 1, limit: 20, hasMore: true };
        if (url === '/auth/me') return Response.json({ success: true,
            data: { branch: { id: 'a' }, email: 'manager@example.test', permissions } });
        if (url === '/recovery-agents?page=1&limit=20') return Response.json({ data: [{ id: agent, name: 'Agent' }], pagination });
        if (url === '/recovery-agents/overdue-installments?page=1&limit=20&recoveryAgentId=' + agent)
            return Response.json({ data: [{ saleId: row.id, installmentId: crypto.randomUUID(), recoveryAgentId: agent }], pagination });
        if (url === '/employees?page=1&limit=20&employmentStatus=active') return Response.json({ data: {
            page: 1, items: [{ id: agent, name: 'Agent', tenant_id: 't', branch_id: 'a', employment_status: 'active', salary: '1.00' }],
        } });
        if (url === '/sales?page=1&limit=20&branchId=a&lifecycle=overdue')
            return Response.json({ data: [{ ...row, branchId: 'b' }], pagination: { page: 1, totalPages: 1 } });
        assert.equal(url, '/sales/' + row.id + '/reassign');
        assert.equal(options.method, 'POST');
        assert.deepEqual(JSON.parse(options.body), { expectedRevision: 0, recoveryAgentId: agent, reason: 'Coverage' });
        return Response.json({ data: row });
    });
    assert.equal((await agents(1)).more, true);
    assert.equal((await overdue(JSON.stringify([1, agent]))).rows[0].saleId, row.id);
    assert.deepEqual((await employees(1)).rows[0], { id: agent, name: 'Agent' });
    await assert.rejects(listSales(JSON.stringify([1, 'overdue'])), /Invalid/);
    await reassign(row, agent, ' Coverage ');
});

test('sale detail accepts omitted nested saleId but rejects mismatched sale, branch and explicit installment parent', async t => {
    const { getSale } = await import('../src/features/sales/sales.js');
    const fetch = session(t);
    setPermissions(sessionSnapshot(), ['sale:view']);
    const id = crypto.randomUUID();
    const sale = { id, branchId: 'a', mode: 'installment', lifecycle: 'active_repayment', installments: [{ id: crypto.randomUUID() }] };
    let data = sale;
    fetch.mock.mockImplementation(() => Response.json({ data }));
    assert.deepEqual(await getSale(id), sale);
    for (const patch of [{ id: crypto.randomUUID() }, { branchId: 'b' }, { installments: [{ saleId: crypto.randomUUID() }] }]) {
        data = { ...sale, ...patch };
        await assert.rejects(getSale(id));
    }
});

test('branch refresh accepts missing employee contact email and preserves login identity', async t => {
    const fetch = session(t);
    const email = getSession().user.email;
    fetch.mock.mockImplementation(() => Response.json({ success: true,
        data: { branch: { id: 'a' }, email: null, permissions: ['sale:view'] } }));
    await refreshPermissions();
    assert.equal(getSession().user.email, email);
    assert.ok(hasPermission('sale:view'));
});
