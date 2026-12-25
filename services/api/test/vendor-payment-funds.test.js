import test from "node:test";
import assert from "node:assert/strict";
import { validateFunding } from "../src/modules/procurement/vendor-ledger/domain/vendor-payment.js";
import { validateFunds } from "../src/modules/procurement/vendor-ledger/application/usecases/validate-vendor-payment-funds.js";
import { PostgresVendorPaymentRepository } from "../src/modules/procurement/vendor-ledger/infrastructure/postgres-vendor-payment-repository.js";

const allocation = (purchaseId, amount) => ({ purchaseId, amount });
const payment = (amount, allocations = [allocation("b", "0.20"), allocation("a", "0.10")]) =>
    ({ vendorId: "vendor", amount, allocations });
const balances = new Map([["a", "0.10"], ["b", "0.20"]]);
const active = { isActive: true };
const inactive = { isActive: false };
const approved = { status: "approved", availableAdvance: "0.10" };
const conflict = message => ({ constructor: Error, statusCode: 409, message });
const outstanding = conflict("Invalid purchase or insufficient outstanding balance");
const advance = conflict("Inactive vendor cannot receive new advances");

test("funding accepts full and partial allocations and preserves exact large decimal amounts", () => {
    for (const next of [payment("0.30"), payment("0.40"), payment("0.40", [])]) {
        assert.equal(validateFunding(next, [], balances, active), undefined);
    }
    const amount = "999999999999.99";
    const large = payment(amount, [allocation("a", amount)]);
    assert.equal(validateFunding(large, [], new Map([["a", amount]]), inactive), undefined);
    assert.throws(() => validateFunding(large, [], new Map([["a", "999999999999.98"]]), active), outstanding);
});

test("corrections restore only the matching purchase's previous allocation", () => {
    const current = new Map([["a", "0.01"], ["b", "0.20"]]);
    const next = payment("0.30");
    assert.equal(validateFunding(next, [allocation("a", "0.09")], current, active, approved), undefined);
    for (const previous of [[allocation("a", "0.08")], [allocation("b", "0.09")]]) {
        assert.throws(() => validateFunding(next, previous, current, active, approved), outstanding);
    }
});

test("inactive vendors permit settlement and retained approved advances but no new advance", () => {
    assert.equal(validateFunding(payment("0.30"), [], balances, inactive), undefined);
    assert.equal(validateFunding(payment("0.40"), [], balances, inactive, approved), undefined);
    assert.throws(() => validateFunding(payment("0.41"), [], balances, inactive, approved), advance);
    for (const old of [undefined, { ...approved, status: "rejected" }]) {
        assert.throws(() => validateFunding(payment("0.40"), [], balances, inactive, old), advance);
    }
});

test("amount and funds checks precede outstanding balance and inactive vendor conflicts", () => {
    const missing = new Map();
    assert.throws(() => validateFunding(payment("bad"), [], missing, inactive),
        { constructor: Error, statusCode: 400, message: "Invalid amount" });
    assert.throws(() => validateFunding(payment("0.29"), [], missing, inactive), conflict("Insufficient payment funds"));
    assert.throws(() => validateFunding(payment("0.40"), [], missing, inactive), outstanding);
});

test("funds coordinator locks proposed and prior purchases before settlement on the original client", async () => {
    const actor = { tenantId: "tenant", branchId: "branch", role: "MANAGER" };
    const calls = [];
    const client = {
        async query(sql, args) {
            assert.equal(this, client);
            assert.match(sql, /ORDER BY p\.id FOR UPDATE OF p/);
            assert.deepEqual(args, ["tenant", "vendor", "branch", ["b", "a", "a", "c"]]);
            calls.push("lock");
            return { rows: ["a", "b", "c"].map(id => ({ id, outstanding: id === "a" ? "0.00" : "0.20" })) };
        }
    };
    const repo = new PostgresVendorPaymentRepository(client, actor);
    const vendors = {
        async forSettlement(user, id, tx) {
            assert.equal(this, vendors);
            assert.equal(user, actor);
            assert.equal(id, "vendor");
            assert.equal(tx, client);
            calls.push("settlement");
            return inactive;
        }
    };
    const prior = [allocation("a", "0.10"), allocation("c", "0.05")];
    assert.equal(await validateFunds({ actor, repo, vendors, client, old: approved }, payment("0.40"), prior), undefined);
    assert.deepEqual(calls, ["lock", "settlement"]);
});

test("invalid purchase scope prevents vendor retrieval and takes precedence over insufficient funds", async t => {
    const client = { query: t.mock.fn(async () => ({ rows: [] })) };
    const repo = new PostgresVendorPaymentRepository(client, { tenantId: "tenant", branchId: "branch" });
    const vendors = { forSettlement: t.mock.fn() };
    await assert.rejects(validateFunds({ repo, vendors, client }, payment("0.01")), conflict("Invalid purchase scope"));
    assert.equal(client.query.mock.callCount(), 1);
    assert.equal(vendors.forSettlement.mock.callCount(), 0);
});

test("empty allocations still lock once and dependency failures propagate unchanged before arithmetic", async () => {
    for (const stop of ["lock", "settlement"]) {
        const failure = new Error(stop);
        const calls = [];
        const next = payment("invalid", []);
        const repo = {
            async lockPurchases(input, previous) {
                assert.equal(this, repo);
                assert.equal(input, next);
                assert.deepEqual(previous, []);
                calls.push("lock");
                if (stop === "lock") throw failure;
                return new Map();
            }
        };
        const vendors = { async forSettlement() { calls.push("settlement"); throw failure; } };
        await assert.rejects(validateFunds({ repo, vendors }, next), error => error === failure);
        assert.deepEqual(calls, stop === "lock" ? ["lock"] : ["lock", "settlement"]);
    }
});
