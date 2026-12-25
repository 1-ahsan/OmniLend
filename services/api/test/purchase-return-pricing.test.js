import test from "node:test";
import assert from "node:assert/strict";
import { calculatePrice } from "../src/modules/procurement/purchase-return/domain/purchase-return.js";
import { price } from "../src/modules/procurement/purchase-return/application/usecases/price-purchase-return.js";
import { ApprovePurchaseReturn } from "../src/modules/procurement/purchase-return/application/usecases/approve-purchase-return.js";

const unit = (inventoryUnitId, unitCost) => ({ inventoryUnitId, unitCost });
const units = [unit("a", "0.10"), unit("b", "0.20")];
const selectors = [unit("a", "999.99"), unit("b", "999.99")];
const pending = { id: "return", purchaseId: "purchase", status: "pending_approval", units, totalAmount: "0.30" };
const conflict = message => ({ constructor: Error, statusCode: 409, message });

test("pure return pricing uses authoritative numeric strings and preserves unit order and totals", () => {
    const rows = Array.from({ length: 100 }, (_, i) => unit(String(i), "999999999999.99"));
    assert.deepEqual(calculatePrice(rows, rows), { units: rows, totalAmount: "99999999999999.00", totalQuantity: 100 });
    assert.deepEqual(calculatePrice(units, selectors, pending), { units, totalAmount: "0.30", totalQuantity: 2 });
    assert.deepEqual(calculatePrice([], []), { units: [], totalAmount: "0.00", totalQuantity: 0 });
});

test("missing, ineligible and duplicate units take precedence over amount and prior-cost errors", () => {
    const bad = unit("a", "invalid");
    for (const rows of [[], [units[0]], [bad], [bad, bad]]) {
        assert.throws(() => calculatePrice(rows, selectors, pending), conflict("Duplicate or unavailable purchase units"));
    }
    assert.throws(() => calculatePrice([bad, units[1]], selectors, pending),
        { constructor: Error, statusCode: 400, message: "Invalid amount" });
});

test("return pricing rejects stale totals and changed individual costs even with an unchanged sum", () => {
    const stale = conflict("Purchase costs changed");
    assert.throws(() => calculatePrice(units, selectors, { ...pending, totalAmount: "0.31" }), stale);
    assert.throws(() => calculatePrice([unit("a", "0.11"), unit("b", "0.19")], selectors, pending), stale);
    assert.throws(() => calculatePrice([unit("a", "0.1"), units[1]], selectors, pending), stale);
});

test("pricing resolves once on the supplied repository and reuses only a pending claim", async () => {
    for (const [prior, claim] of [[undefined, null], [{ ...pending, status: "rejected" }, null], [pending, pending.id]]) {
        let calls = 0;
        const repo = {
            async resolve(...args) {
                calls++;
                assert.equal(this, repo);
                assert.equal(args[1], selectors);
                assert.deepEqual(args, [pending.purchaseId, selectors, claim]);
                return units;
            }
        };
        const result = await price(repo, pending.purchaseId, selectors, prior);
        assert.equal(calls, 1);
        assert.equal(result.units, units);
        assert.deepEqual(result, { units, totalAmount: "0.30", totalQuantity: 2 });
    }
});

test("pricing propagates resolution errors before inspecting pricing inputs", async t => {
    const failure = new Error("resolution failed");
    const resolve = t.mock.fn(async () => { throw failure; });
    await assert.rejects(price({ resolve }, pending.purchaseId, undefined, pending), error => error === failure);
    assert.equal(resolve.mock.callCount(), 1);
});

test("approval locks the purchase before resolving units and stops before transition on stale costs", async () => {
    const calls = [];
    const repo = {
        async lockPurchase(id) { calls.push(["lock", id]); },
        async resolve(id, selected, claim) {
            calls.push(["resolve", id, claim]);
            assert.equal(selected, units);
            return [unit("a", "0.15"), units[1]];
        },
        async transition() { assert.fail("Unexpected transition"); }
    };
    await assert.rejects(new ApprovePurchaseReturn().execute({ repo, old: pending, body: { version: 1 } }),
        conflict("Purchase costs changed"));
    assert.deepEqual(calls, [["lock", pending.purchaseId], ["resolve", pending.purchaseId, pending.id]]);
});
