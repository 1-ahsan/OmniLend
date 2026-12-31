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
const { listDrafts, getDraft, discardDraft, loadEditor, saveDraft } = await import('../src/features/saleDraft/services/saleDraftService.js');
const { assign, profileValues, draftBody, mustReload, saveError } = await import('../src/features/saleDraft/utils/participants.js');
const { pendingCreate, reconcileCreate, recoveryTime } = await import('../src/features/saleDraft/utils/createRecovery.js');
const { correctionStatus } = await import('../src/features/person/services/correctionService.js');
hooks.deregister();

const id = '11111111-2222-3333-4444-555555555555';
const draft = { id, version: 3, number: 'SD-000001', branchId: 'a' };

// Simulate a shared non-queuing Web Lock manager across independent module instances.
function mockLocks(t) {
    const held = new Set();
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
    const locks = {
        async request(name, options, callback) {
            assert.deepEqual(options, { mode: 'exclusive', ifAvailable: true });
            if (held.has(name)) return callback(null);
            held.add(name);
            try {
                await Promise.resolve();
                return await callback({ name });
            } finally {
                held.delete(name);
            }
        },
    };
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
    t.after(() => {
        if (original) Object.defineProperty(navigator, 'locks', original);
        else delete navigator.locks;
    });
}

test.beforeEach(mockLocks);

function session(t, permissions, manager = true, identity = {}, storage = new Map()) {
    globalThis.localStorage = {
        get length() { return storage.size; },
        key: index => [...storage.keys()][index] ?? null,
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
    };
    t.after(() => { delete globalThis.localStorage; });
    const user = { id: 'u', tenantId: 't', employeeId: 'e', branchId: 'a', ...identity, email: 'user@example.test',
        accountType: manager ? 'tenant_manager' : 'tenant_user', role: manager ? 'MANAGER' : 'DATA_OPERATOR',
        mustChangePassword: false };
    const claims = { ...user, exp: Date.now() / 1000 + 600, purpose: 'access', token_version: 1 };
    const values = { user: JSON.stringify(user), accessToken: 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test' };
    globalThis.sessionStorage = { getItem: key => values[key] ?? null, removeItem: key => delete values[key] };
    t.after(() => { if (globalThis.sessionStorage) clearSession(); delete globalThis.sessionStorage; });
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
    assert.equal(result.branchId, draft.branchId);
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

const provisional = { kind: 'provisional', name: 'Example', phone: '03001234567', address: 'Example Road', cnic: '12345-1234567-1' };
const existing = { kind: 'existing', id, name: 'Person', phone: '***1234' };

test('editor distinguishes create, read and update permissions', t => {
    session(t, ['sale_draft:create', 'person:lookup'], false);
    assert.equal(canVisit('/data-operator/sale-drafts/new'), true);
    assert.equal(canVisit('/manager/sale-drafts/new'), false);
    assert.equal(canVisit('/data-operator/sale-drafts/:id/edit'), false);
    const grants = ['sale_draft:view', 'sale_draft:update', 'person:lookup'];
    setPermissions(sessionSnapshot(), grants);
    assert.equal(canVisit('/data-operator/sale-drafts/:id/edit'), false);
    setPermissions(sessionSnapshot(), [...grants, 'person:view']);
    assert.equal(canVisit('/data-operator/sale-drafts/:id/edit'), true);
});

test('guarantors can be saved before a buyer and cannot be duplicated', () => {
    const first = assign([null], 1, existing);
    assert.deepEqual(JSON.parse(draftBody(first)), { buyer: null, guarantors: [{ personId: id }] });
    assert.throws(() => assign(first, 0, existing));
    const complete = assign(first, 0, provisional);
    assert.throws(() => assign(complete, 2, provisional));
    const body = JSON.parse(draftBody(complete, 3));
    assert.deepEqual(body.guarantors, [{ personId: id }]);
    assert.equal(body.buyer.cnic, '1234512345671');
    assert.equal(body.buyer.kind, undefined);
    assert.deepEqual(JSON.parse(draftBody([existing], 4)), { version: 4, buyer: { personId: id }, guarantors: [] });
});

test('provisional input enforces profile validation and drops unsupported keys', () => {
    for (const values of [{ cnic: '123' }, { phone: '12' }, { address: ' ' }, { name: '' },
        { email: 'invalid' }, { income: '1.234' }]) assert.throws(() => profileValues({ ...provisional, ...values }));
    assert.equal(profileValues({ ...provisional, branchId: 'other' }).branchId, undefined);
});

test('authorized editor keeps provisional values and masks permanent fields', async t => {
    const grants = ['sale_draft:view', 'sale_draft:update', 'person:lookup', 'person:view'];
    const fetch = session(t, grants);
    fetch.mock.mockImplementation(() => Response.json({ data: { ...draft, buyer: { ...existing, address: 'Private' },
        guarantors: [provisional] } }));
    const value = await loadEditor(id);
    assert.deepEqual(value.buyer, existing);
    assert.equal(value.guarantors[0].address, provisional.address);
    setPermissions(sessionSnapshot(), ['sale_draft:view', 'person:view']);
    await assert.rejects(loadEditor(id));
    assert.equal(fetch.mock.callCount(), 1);
});

test('save retries preserve the exact body and key, changed submissions get a new key', async t => {
    const fetch = session(t, ['sale_draft:view', 'person:view', 'person:lookup', 'sale_draft:create', 'sale_draft:update']);
    const retry = { current: null };
    const body = draftBody([existing]);
    fetch.mock.mockImplementation(() => Response.json({ message: 'Unavailable' }, { status: 503 }));
    await assert.rejects(saveDraft(null, body, retry));
    fetch.mock.mockImplementation(() => Response.json({ data: draft }));
    await saveDraft(null, body, retry);
    await saveDraft(null, draftBody([existing, provisional]), retry);
    await saveDraft(id, draftBody([existing], 3), retry);
    const calls = fetch.mock.calls.map(call => call.arguments);
    assert.deepEqual(calls[0], calls[1]);
    assert.equal(calls[0][0], '/sale-drafts');
    assert.equal(calls[0][1].method, 'POST');
    assert.notEqual(calls[1][1].headers['Idempotency-Key'], calls[2][1].headers['Idempotency-Key']);
    assert.equal(calls[3][0], '/sale-drafts/' + id);
    assert.equal(calls[3][1].method, 'PUT');
    assert.equal(JSON.parse(calls[3][1].body).version, 3);
});

test('participation conflicts preserve position and category without automatic retries', async t => {
    const fetch = session(t, ['sale_draft:create', 'person:lookup']);
    fetch.mock.mockImplementation(() => Response.json({ message: 'Limit', code: 'PARTICIPATION_LIMIT_EXCEEDED',
        position: 1, category: 'combined' }, { status: 409 }));
    await assert.rejects(saveDraft(null, draftBody([existing, provisional]), { current: null }), error =>
        error.status === 409 && !mustReload(error) && saveError(error) === 'Guarantor 1 exceeds the combined participation limit.');
    assert.equal(fetch.mock.callCount(), 1);
});

test('stale updates require a fresh review without an automatic overwrite', async t => {
    const fetch = session(t, ['sale_draft:view', 'person:view', 'sale_draft:update', 'person:lookup']);
    fetch.mock.mockImplementation(() => Response.json({ message: 'Draft version changed' }, { status: 409 }));
    await assert.rejects(saveDraft(id, draftBody([existing], 3), { current: null }), mustReload);
    assert.equal(fetch.mock.callCount(), 1);
});

const creation = ['sale_draft:create', 'person:lookup'];

test('unknown create survives editor reload and blocks both identical and changed creates', async t => {
    const fetch = session(t, creation);
    const retry = { current: null };
    const body = draftBody([provisional]);
    fetch.mock.mockImplementation(() => { throw new TypeError('Network unavailable'); });
    await assert.rejects(saveDraft(null, body, retry));
    const record = pendingCreate();
    assert.ok(record.key);
    const persisted = JSON.stringify(record);
    for (const value of ['1234512345671', provisional.name, provisional.address, provisional.phone,
        retry.current.key, sessionSnapshot().token]) assert.equal(persisted.includes(value), false);
    await assert.rejects(saveDraft(null, body, { current: null }), /Verify/);
    await assert.rejects(saveDraft(null, draftBody([existing]), retry), /Verify/);
    assert.equal(fetch.mock.callCount(), 1);
    await reconcileCreate(record);
    assert.equal(pendingCreate(), null);
    assert.equal(fetch.mock.callCount(), 1);
});

test('recovery permits exact in-memory replay and retains uncertainty on rejection', async t => {
    const fetch = session(t, creation);
    const retry = { current: null };
    const body = draftBody([existing]);
    fetch.mock.mockImplementation(() => Response.json({ message: 'Unavailable' }, { status: 503 }));
    await assert.rejects(saveDraft(null, body, retry));
    fetch.mock.mockImplementation(() => Response.json({ message: 'Invalid' }, { status: 400 }));
    await assert.rejects(saveDraft(null, body, retry));
    assert.ok(pendingCreate());
    fetch.mock.mockImplementation(() => Response.json({ data: draft }));
    assert.equal(await saveDraft(null, body, retry), id);
    assert.deepEqual(fetch.mock.calls[0].arguments, fetch.mock.calls[2].arguments);
    assert.equal(pendingCreate(), null);
});

test('recovery retains late success and isolates the originating account', async t => {
    const storage = new Map();
    const fetch = session(t, creation, true, {}, storage);
    const deferred = Promise.withResolvers();
    fetch.mock.mockImplementation(() => deferred.promise);
    const retry = { current: null };
    const saving = saveDraft(null, draftBody([existing]), retry);
    await new Promise(resolve => setImmediate(resolve));
    const record = pendingCreate();
    await assert.rejects(reconcileCreate(record));
    retry.current = null;
    deferred.resolve(Response.json({ data: draft }));
    await saving;
    assert.deepEqual(pendingCreate(), record);
    clearSession();
    assert.equal(storage.size, 1);
    for (const identity of [{ id: 'other' }, { tenantId: 'other' }, { branchId: 'other' }]) {
        session(t, creation, true, identity, storage);
        assert.equal(pendingCreate(), null);
        await assert.rejects(reconcileCreate(record));
    }
    session(t, creation, true, {}, storage);
    assert.deepEqual(pendingCreate(), record);
});

test('recovery blocks requests without writable storage and clears a definite rejection', async t => {
    const fetch = session(t, creation);
    const write = localStorage.setItem;
    localStorage.setItem = () => { throw new Error('Storage unavailable'); };
    await assert.rejects(saveDraft(null, draftBody([existing]), { current: null }), /No request/);
    assert.equal(fetch.mock.callCount(), 0);
    localStorage.setItem = write;
    fetch.mock.mockImplementation(() => Response.json({ message: 'Limit', code: 'PARTICIPATION_LIMIT_EXCEEDED' }, { status: 409 }));
    await assert.rejects(saveDraft(null, draftBody([existing]), { current: null }));
    assert.equal(pendingCreate(), null);
});

test('revocation blocks recovery and retry without dropping the marker', async t => {
    const fetch = session(t, creation);
    const retry = { current: null };
    fetch.mock.mockImplementation(() => { throw new TypeError('Offline'); });
    await assert.rejects(saveDraft(null, draftBody([existing]), retry));
    const record = pendingCreate();
    setPermissions(sessionSnapshot(), []);
    await assert.rejects(reconcileCreate(record));
    await assert.rejects(saveDraft(null, draftBody([existing]), retry));
    assert.deepEqual(pendingCreate(), record);
    assert.equal(fetch.mock.callCount(), 1);
});

test('corrupt timestamp retains blocking and shows a safe fallback', async t => {
    const fetch = session(t, creation);
    const body = draftBody([existing]);
    fetch.mock.mockImplementation(() => { throw new TypeError('Offline'); });
    await assert.rejects(saveDraft(null, body, { current: null }));
    const previous = pendingCreate();
    localStorage.setItem(previous.key, 'invalid');
    const record = pendingCreate();
    assert.equal(recoveryTime(record.time), 'time unavailable');
    assert.equal(recoveryTime(null), 'time unavailable');
    await assert.rejects(saveDraft(null, body, { current: null }), /Verify/);
    await assert.rejects(reconcileCreate(previous));
    await reconcileCreate(record);
    assert.equal(pendingCreate(), null);
    assert.equal(fetch.mock.callCount(), 1);
});

test('another tab cannot reconcile until the create settles and releases its lock', async t => {
    const fetch = session(t, creation);
    const other = await import('../src/features/saleDraft/utils/createRecovery.js?tab');
    const pending = Promise.withResolvers();
    fetch.mock.mockImplementation(() => pending.promise);
    const saving = saveDraft(null, draftBody([existing]), { current: null });
    await new Promise(resolve => setImmediate(resolve));
    const record = other.pendingCreate();
    assert.ok(record.key);
    await assert.rejects(other.reconcileCreate(record), /in progress/);
    assert.deepEqual(pendingCreate(), record);
    pending.reject(new TypeError('Offline'));
    await assert.rejects(saving);
    await other.reconcileCreate(record);
    assert.equal(pendingCreate(), null);
});

test('simultaneous tabs send one create and never queue the competing request', async t => {
    const fetch = session(t, creation);
    const other = await import('../src/features/saleDraft/services/saleDraftService.js?tab');
    const pending = Promise.withResolvers();
    fetch.mock.mockImplementation(() => pending.promise);
    const first = saveDraft(null, draftBody([existing]), { current: null });
    await assert.rejects(other.saveDraft(null, draftBody([provisional]), { current: null }), /in progress/);
    pending.resolve(Response.json({ data: draft }));
    assert.equal(await first, id);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(pendingCreate(), null);
});

test('missing or denied Web Locks fail closed for creation and reconciliation', async t => {
    const fetch = session(t, creation);
    fetch.mock.mockImplementation(() => { throw new TypeError('Offline'); });
    const create = () => saveDraft(null, draftBody([existing]), { current: null });
    await assert.rejects(create());
    const record = pendingCreate();
    for (const locks of [undefined, { request: async () => { throw new Error('Denied'); } }]) {
        Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
        await assert.rejects(create(), /Web Locks/);
        await assert.rejects(reconcileCreate(record), /Web Locks/);
        assert.equal(localStorage.getItem(record.key), record.time);
    }
    assert.equal(fetch.mock.callCount(), 1);
});

test('draft participants use canonical correction status independent of draft actions', async t => {
    const grants = ['sale_draft:view', 'sale_draft:update', 'sale_draft:discard', 'person:lookup', 'person:view'];
    const fetch = session(t, grants, false);
    assert.equal(canVisit('/data-operator/persons/:id'), true);
    await assert.rejects(correctionStatus(id));
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(canVisit('/data-operator/sale-drafts/:id/edit'), true);
    setPermissions(sessionSnapshot(), [...grants, 'person_correction:status']);
    for (const pending of [true, false]) {
        fetch.mock.mockImplementation(() => Response.json({ data: { personId: id, hasPendingCorrection: pending } }));
        assert.equal((await correctionStatus(id)).hasPendingCorrection, pending);
        assert.equal(fetch.mock.calls.at(-1).arguments[0], '/persons/' + id + '/correction-status');
    }
    setPermissions(sessionSnapshot(), ['person_correction:status']);
    assert.equal(canVisit('/data-operator/persons/:id'), false);
    await assert.rejects(correctionStatus(id));
    assert.equal(fetch.mock.callCount(), 2);
});

test('invalid participant status cannot be interpreted as clearance', async t => {
    const fetch = session(t, ['person:view', 'person_correction:status']);
    for (const data of [{ personId: id }, { personId: 'other', hasPendingCorrection: false }]) {
        fetch.mock.mockImplementation(() => Response.json({ data }));
        await assert.rejects(correctionStatus(id), /Invalid correction status/);
    }
});
