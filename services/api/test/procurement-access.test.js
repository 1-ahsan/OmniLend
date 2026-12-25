import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createProcurementAccess, returnLedger, returnPayments } from "../src/modules/procurement/vendor-ledger/vendor-ledger.module.js";
import { PostgresVendorPaymentRepository } from "../src/modules/procurement/vendor-ledger/infrastructure/postgres-vendor-payment-repository.js";
import "../src/modules/procurement/purchase-return/purchase-return.module.js";

const actor = { id: "manager", tenantId: "tenant", branchId: "branch", employeeId: "employee", role: "MANAGER" };
const permission = "purchase_return:approve";

test("Purchase Returns has only scoped access, reconciliation and posting capabilities", () => {
    const access = createProcurementAccess({ query: assert.fail, getTransactionStatus: () => "T" }, actor);
    for (const [scope, methods] of [[access, ["authorize", "lockBranch"]],
        [returnLedger, ["postReturn"]], [returnPayments, ["reconcileReturn"]]]) {
        assert.deepEqual(Reflect.ownKeys(scope).sort(), methods);
        assert.equal(Object.getPrototypeOf(scope), Object.prototype);
        assert.ok(Object.isFrozen(scope));
    }
    const root = new URL("../src/modules/procurement/purchase-return/", import.meta.url);
    for (const file of readdirSync(root, { recursive: true }).filter(name => name.endsWith(".js"))) {
        assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"),
            /PostgresVendorPaymentRepository|vendor-ledger\/infrastructure|vendorPaymentService|vendorLedgerService/, file);
    }
});

test("procurement access rejects missing, pooled, idle, failed and expired transactions", async t => {
    const query = t.mock.fn();
    for (const client of [undefined, null, {}, { query }, { getTransactionStatus: () => "T" },
        ...["I", "E", null].map(status => ({ query, getTransactionStatus: () => status }))]) {
        assert.throws(() => createProcurementAccess(client, actor), /active transaction/);
    }
    let status = "T";
    const access = createProcurementAccess({ query, getTransactionStatus: () => status }, actor);
    status = "I";
    await assert.rejects(access.lockBranch(), /active transaction/);
    await assert.rejects(access.authorize(permission), /active transaction/);
    assert.equal(query.mock.callCount(), 0);
});

test("detached access methods share one repository, actor and client without forwarding a payment ID", async t => {
    const client = { query: assert.fail, getTransactionStatus: () => "T" };
    let locked;
    t.mock.method(PostgresVendorPaymentRepository.prototype, "lockBranch", async function (...args) {
        assert.deepEqual(args, []);
        assert.equal(this.actor, actor);
        assert.equal(this.client, client);
        locked = this;
        this.branch = "locked";
        return "lock result";
    });
    t.mock.method(PostgresVendorPaymentRepository.prototype, "authorize", async function (code) {
        assert.equal(this, locked);
        assert.equal(this.branch, "locked");
        assert.equal(code, permission);
        return "authorization result";
    });
    const { lockBranch, authorize } = createProcurementAccess(client, actor);
    assert.equal(await lockBranch("untrusted-payment"), "lock result");
    assert.equal(await authorize(permission), "authorization result");
});

test("return access preserves tenant, branch and actor lock SQL, bindings and query counts", async () => {
    async function capture(factory, readOnly) {
        const calls = [];
        const client = {
            getTransactionStatus: () => "T",
            async query(sql, params) {
                assert.equal(this, client);
                calls.push({ sql, params });
                return { rows: [{ id: actor.branchId, status: "active", deleted_at: null }] };
            }
        };
        const access = factory(client, actor);
        if (!readOnly) await access.lockBranch();
        await access.authorize(readOnly ? "purchase_return:view" : "purchase_return:create");
        await access.authorize(permission);
        return calls;
    }
    for (const readOnly of [false, true]) {
        const expected = await capture((client, user) => new PostgresVendorPaymentRepository(client, user), readOnly);
        const calls = await capture(createProcurementAccess, readOnly);
        assert.deepEqual(calls, expected);
        assert.equal(calls.length, readOnly ? 2 : 4);
        if (!readOnly) {
            assert.match(calls[0].sql, /FOR UPDATE/);
            assert.match(calls[1].sql, /FOR SHARE/);
            assert.deepEqual(calls[1].params, [actor.tenantId, actor.branchId, undefined]);
        }
        assert.match(calls.at(-1).sql, /FOR SHARE OF u/);
    }
});

test("access preserves database errors and does not retry failed locks or authorization", async t => {
    const failure = new Error("query failed");
    const query = t.mock.fn(async () => { throw failure; });
    const access = createProcurementAccess({ query, getTransactionStatus: () => "T" }, actor);
    await assert.rejects(access.lockBranch(), error => error === failure);
    await assert.rejects(access.authorize(permission), error => error === failure);
    assert.equal(query.mock.callCount(), 2);
});
