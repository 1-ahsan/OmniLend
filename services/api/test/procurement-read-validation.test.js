import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { date, pagination, branchScope } from "../src/shared/validation/procurementReads.js";
import * as purchase from "../src/modules/procurement/purchase/domain/purchase.js";
import * as ledger from "../src/modules/procurement/vendor-ledger/application/usecases/read-vendor-ledger.js";

const branch = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const other = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const error = (message, statusCode = 400) => ({ constructor: Error, statusCode, message });

test("procurement read validators retain original implementations and exports", () => {
    assert.equal(purchase.date, date);
    assert.equal(ledger.pagination, pagination);
    assert.equal(ledger.branchScope, branchScope);
    // Function source fingerprints captured before extraction at 2ec3c28.
    assert.deepEqual([date, pagination, branchScope].map(fn =>
        createHash("sha256").update(fn.toString()).digest("hex")), [
        "6414d8776edbbd132e5d1aaa1a3f913d4f1ca5e221596aeead4e7a923c8c5954",
        "4413015c94fbd98eb4a985a5586b503bbf7588c91b2fc740b90f933bb8a5f9aa",
        "75f00f58a2ac25f24b1cb35cedb0e6f6ae0f52c8d82d73519e7624916966aa16"
    ]);
    const source = readFileSync(new URL("../src/shared/validation/procurementReads.js", import.meta.url), "utf8");
    assert.deepEqual(source.match(/^import .*$/gm), ['import { check, uuid } from "./references.js";']);
});

test("procurement dates preserve year and leap boundaries while Purchase rejects future dates", () => {
    for (const input of ["1000-01-01", "9999-12-31", "2000-02-29", "2024-02-29"]) {
        assert.equal(date(input), input);
    }
    for (const input of ["0999-12-31", "10000-01-01", "1900-02-29", "2023-02-29", "2024-04-31",
        "2024-00-01", "2024-1-01", "2024-01-01T00:00:00Z", "", undefined, null, 1, {}]) {
        assert.throws(() => date(input), error("Invalid date"));
    }
    assert.throws(() => purchase.changes({ purchaseDate: "9999-12-31" }), error("Future purchase date"));
});

test("procurement pagination preserves defaults, decimal string limits and exact offsets", () => {
    assert.deepEqual(pagination({}), { page: 1, limit: 20, offset: 0 });
    assert.deepEqual(pagination({ page: "2" }), { page: 2, limit: 20, offset: 20 });
    assert.deepEqual(pagination({ page: "999999999", limit: "100" }),
        { page: 999999999, limit: 100, offset: 99999999800 });
    for (const input of [{ page: "0" }, { page: "01" }, { page: "1000000000" }, { page: "1.5" },
        { limit: "101" }, { limit: "0" }, { limit: 1 }, { page: null }]) {
        assert.throws(() => pagination(input), error("Invalid pagination"));
    }
    assert.throws(() => pagination(), TypeError);
});

test("procurement scope validates Owner choices and preserves exact assigned-branch comparison", () => {
    const owner = { role: "OWNER" };
    assert.equal(branchScope(owner), undefined);
    assert.equal(branchScope(owner, branch.toUpperCase()), branch.toUpperCase());
    for (const role of ["MANAGER", "DATA_OPERATOR"]) {
        const actor = { role, branchId: branch };
        assert.equal(branchScope(actor), branch);
        assert.equal(branchScope(actor, branch), branch);
        for (const id of [other, branch.toUpperCase()]) {
            assert.throws(() => branchScope(actor, id), error("Branch denied", 403));
        }
    }
    for (const id of [null, "", "bad"]) {
        assert.throws(() => branchScope(owner, id), error("Invalid inventory reference"));
    }
    // The calling service validates actor assignment before selecting a read scope.
    assert.equal(branchScope({ role: "MANAGER" }), undefined);
    assert.throws(() => branchScope({ role: "MANAGER" }, branch), error("Branch denied", 403));
    assert.throws(() => branchScope(), TypeError);
});
