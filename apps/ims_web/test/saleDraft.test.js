import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { clearSession, sessionSnapshot, setPermissions } from '../src/features/auth/utils/authSession.js';
import { canVisit } from '../src/features/auth/utils/portalAccess.js';
import { returnPath } from '../src/shared/utils/navigation.js';

const hooks = registerHooks({
    resolve(name, context, next) {
        if (name === '../../config/env' && context.parentURL.endsWith('/apiClient.js'))
            return { shortCircuit: true, url: 'data:text/javascript,export const ENV={API_BASE_URL:""}' };
        return next(name, context);
    },
});
const { listDrafts, getDraft, discardDraft } = await import('../src/features/saleDraft/services/saleDraftService.js');
hooks.deregister();

const id = '11111111-2222-3333-4444-555555555555';
const draft = { id, version: 3, number: 'SD-000001', branchId: 'a' };

function session(t, permissions, manager = true) {
    const user = { id: 'u', tenantId: 't', employeeId: 'e', branchId: 'a', email: 'user@example.test',
        accountType: manager ? 'tenant_manager' : 'tenant_user', role: manager ? 'MANAGER' : 'DATA_OPERATOR',
        mustChangePassword: false };
    const claims = { ...user, exp: Date.now() / 1000 + 600, purpose: 'access', token_version: 1 };
    const values = { user: JSON.stringify(user), accessToken: 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test' };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
    t.after(() => { clearSession(); delete globalThis.sessionStorage; });
    setPermissions(sessionSnapshot(), permissions);
    return t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected request'); });
}

test('branch directory and detail grants are separate', async t => {
    const fetch = session(t, ['sale_draft:view'], false);
    assert.equal(canVisit('/manager/sale-drafts'), false);
    assert.equal(returnPath('/data-operator/sale-drafts'), '/data-operator/sale-drafts');
    assert.equal(canVisit('/data-operator/sale-drafts/:id'), false);
    await assert.rejects(getDraft(id));
    assert.throws(() => discardDraft(draft, 'key'));
    fetch.mock.mockImplementation(() => Response.json({ data: [draft] }));
    assert.equal((await listDrafts({ page: 2 }))[0].number, draft.number);
    assert.equal(fetch.mock.calls[0].arguments[0], '/sale-drafts?page=2&limit=20');
    setPermissions(sessionSnapshot(), ['sale_draft:view', 'person:view']);
    assert.equal(returnPath('/data-operator/sale-drafts/' + id), '/data-operator/sale-drafts/' + id);
});

test('details retain masked display fields and refuse foreign branch records', async t => {
    const fetch = session(t, ['sale_draft:view', 'person:view']);
    const data = { ...draft, buyer: { kind: 'existing', id, name: 'Buyer', phone: '***1234' },
        guarantors: [{ kind: 'provisional', name: 'Example', cnic: '1234512345671', phone: '03001234567', address: 'Private' }] };
    fetch.mock.mockImplementation(() => Response.json({ data }));
    const result = await getDraft(id);
    assert.equal(result.buyer.id, id);
    assert.deepEqual(result.guarantors, [{ id: null, kind: 'provisional', name: 'Example', phone: '***4567' }]);
    data.branchId = 'other';
    await assert.rejects(getDraft(id));
    await assert.rejects(getDraft(id + '?sensitive=true'));
    assert.equal(fetch.mock.callCount(), 2);
});

test('discard sends version and retry key, preserves conflicts and accepts empty success', async t => {
    const fetch = session(t, ['sale_draft:view', 'sale_draft:discard']);
    fetch.mock.mockImplementation(() => Response.json({ message: 'Draft version changed' }, { status: 409 }));
    await assert.rejects(discardDraft(draft, 'first'), { status: 409 });
    fetch.mock.mockImplementation(() => new Response(null, { status: 204 }));
    assert.equal(await discardDraft({ ...draft, version: 4 }, 'second'), null);
    const [url, options] = fetch.mock.calls[1].arguments;
    assert.equal(url, '/sale-drafts/' + id);
    assert.equal(options.method, 'DELETE');
    assert.equal(options.headers['Idempotency-Key'], 'second');
    assert.deepEqual(JSON.parse(options.body), { version: 4 });
});
