import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import Payment from "../src/modules/organization-management/tenant/application/usecases/UpdateTenantPayment.js";

const id = randomUUID();
const actor = { id: randomUUID() };
const data = { paymentDate: "2029-12-31", newDueDate: "2030-02-01" };
const client = {};
const work = { execute: fn => fn(client) };
const authorization = { async authorizePlatformWrite(original, permission, tx) {
    assert.equal(original, actor);
    assert.equal(permission, "tenant:payment");
    assert.equal(tx, client);
} };
const lockForMutation = async () => ({ id, subscriptionDue: "2030-01-01" });

test("invalid payment amounts never reach replay, mutation or audit", async () => {
    const payment = new Payment({ lockForMutation, findPaymentReplay: assert.fail,
        updatePayment: assert.fail, insertPayment: assert.fail }, work, { record: assert.fail }, authorization);
    for (const amount of [undefined, null, [], {}, true, Infinity, NaN, 0, -1, 1e10, 0.001, "0.00",
        " 1", ".10", "+1", "1.", "-1", "1e2", "1.000", "9999999999.9900001", "10000000000"]) {
        await assert.rejects(payment.execute(id, { ...data, amount }, actor, "retry"), { statusCode: 400 });
    }
});

test("exact ledger and audit strings preserve the legacy numeric hash at every scale", async () => {
    const rows = [], events = [];
    const payment = new Payment({
        lockForMutation,
        findPaymentReplay: async () => null,
        updatePayment: async () => ({ id }),
        insertPayment: async (row, tx) => {
            assert.equal(tx, client);
            rows.push(row);
            return randomUUID();
        }
    }, work, { record: async (action, user, before, after, tx, details) => {
        assert.equal(tx, client);
        events.push(details);
    } }, authorization);
    for (const [input, expected, token] of [
        ["0.01", "0.01", "0.01"], ["10", "10.00", "10"], ["010.00", "10.00", "10"],
        [10, "10.00", "10"], ["10.2", "10.20", "10.2"], ["10.20", "10.20", "10.2"],
        ["9999999999.99", "9999999999.99", "9999999999.99"]
    ]) {
        await payment.execute(id, { ...data, amount: input }, actor, "same");
        assert.equal(rows.at(-1).amount, expected);
        assert.equal(events.at(-1).amount, expected);
        const legacy = `{"amount":${token},"newDueDate":"2030-02-01","paymentDate":"2029-12-31"}`;
        assert.equal(rows.at(-1).requestHash, createHash("sha256").update(legacy).digest("hex"));
    }
});
