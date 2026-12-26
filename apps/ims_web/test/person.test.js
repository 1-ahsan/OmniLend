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
const { searchPersons, lookupPerson, getPerson, getRelationships, canReveal, revealPerson } =
    await import('../src/features/person/services/personService.js');
hooks.deregister();

const id = '11111111-2222-3333-4444-555555555555';
const grants = ['person:view', 'person:view_sensitive'];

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

test('directory, lookup and direct details have separate grants', t => {
    session(t, ['person:lookup'], false);
    assert.equal(returnPath('/data-operator/persons'), '/data-operator/persons');
    assert.equal(canVisit('/manager/persons'), false);
    assert.equal(canVisit('/data-operator/persons/:id'), false);
    setPermissions(sessionSnapshot(), ['person:view']);
    assert.equal(canVisit('/data-operator/persons'), false);
    assert.equal(canVisit('/data-operator/persons/:id'), true);
    assert.equal(canVisit('/data-operator/persons/register'), false);
});

test('directory uses page and limit without totals and posts prefixes', async t => {
    const fetch = session(t, ['person:search', 'customer:view']);
    const input = { name: '', relationship: 'customer', page: 2 };
    fetch.mock.mockImplementation(() => Response.json({ data: [], page: 2, limit: 20 }));
    assert.deepEqual(await searchPersons(input), []);
    assert.equal(fetch.mock.calls[0].arguments[0], '/persons?page=2&limit=20&relationship=customer');
    await searchPersons({ ...input, name: ' Ali ' });
    const [url, options] = fetch.mock.calls[1].arguments;
    assert.equal(url, '/persons/search');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { ...input, name: 'Ali', limit: 20 });
    await assert.rejects(searchPersons({ ...input, relationship: 'guarantor' }));
    await assert.rejects(searchPersons({ ...input, name: '12345-1234567-1' }));
    assert.equal(fetch.mock.callCount(), 2);
});

test('CNIC is normalized only in POST body and null is unmatched', async t => {
    const fetch = session(t, ['person:lookup']);
    fetch.mock.mockImplementation(() => Response.json({ data: null }));
    for (const value of ['12345-1234567-1', ' 1234512345671 ']) {
        assert.equal(await lookupPerson(value), null);
        const [url, options] = fetch.mock.calls.at(-1).arguments;
        assert.equal(url, '/persons/lookup');
        assert.equal(options.method, 'POST');
        assert.deepEqual(JSON.parse(options.body), { cnic: '1234512345671' });
    }
    for (const value of ['123', '12345 1234567 1', '12345123456712']) await assert.rejects(lookupPerson(value));
    assert.equal(fetch.mock.callCount(), 2);
});

test('operator cannot reveal even with sensitive grant and relationships require customer access', async t => {
    const fetch = session(t, [...grants, 'person:view_relationships'], false);
    assert.equal(canReveal(), false);
    assert.throws(() => revealPerson(id, () => {}));
    await assert.rejects(getRelationships(id));
    await assert.rejects(getPerson(id + '?sensitive=true'));
    fetch.mock.mockImplementation(() => Response.json({ data: { id } }));
    await getPerson(id);
    assert.equal(fetch.mock.calls[0].arguments[0], '/persons/' + id);
    setPermissions(sessionSnapshot(), ['person:view', 'person:view_relationships', 'customer:view']);
    fetch.mock.mockImplementation(() => Response.json({ data: { personId: id, customer: null } }));
    assert.equal((await getRelationships(id)).customer, null);
    assert.equal(fetch.mock.calls[1].arguments[0], '/persons/' + id + '/relationships');
});

test('explicit reveal clears on revocation', async t => {
    const fetch = session(t, grants);
    fetch.mock.mockImplementation(() => Response.json({ data: { id } }));
    const results = [];
    const stop = revealPerson(id, value => results.push(value));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(fetch.mock.calls[0].arguments[0], '/persons/' + id + '?sensitive=true');
    assert.deepEqual(results, [{ data: { id } }]);
    setPermissions(sessionSnapshot(), ['person:view']);
    assert.equal(results.at(-1), null);
    stop();
});

for (const action of ['hide', 'revoke', 'logout']) {
    test('pending reveal cannot restore data after ' + action, async t => {
        const fetch = session(t, grants);
        const pending = Promise.withResolvers();
        fetch.mock.mockImplementation(() => pending.promise);
        const results = [];
        const stop = revealPerson(id, value => results.push(value));
        if (action === 'hide') stop();
        if (action === 'logout') clearSession();
        if (action === 'revoke') {
            setPermissions(sessionSnapshot(), ['person:view']);
            setPermissions(sessionSnapshot(), grants);
        }
        pending.resolve(Response.json({ data: { id } }));
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(results, action === 'hide' ? [] : [null]);
        stop();
    });
}

test('branch denial leaves masked details available and never publishes a sensitive body', async t => {
    const fetch = session(t, grants);
    fetch.mock.mockImplementation(url => url.endsWith('?sensitive=true')
        ? Response.json({ message: 'Sensitive profile unavailable' }, { status: 403 })
        : Response.json({ success: true, data: { id, email: 'user@example.test', permissions: grants } }));
    const results = [];
    const stop = revealPerson(id, result => results.push(result));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(results.length, 1);
    assert.match(results[0].error, /branch/);
    assert.equal(results[0].data, undefined);
    assert.equal((await getPerson(id)).id, id);
    stop();
});
