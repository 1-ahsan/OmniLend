import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { check, uuid } from "../src/shared/validation/references.js";
import * as inventory from "../src/modules/inventory/serialized-stock/domain/inventory-unit.js";
import * as purchase from "../src/modules/procurement/purchase/domain/purchase.js";
import * as payments from "../src/modules/procurement/vendor-ledger/domain/vendor-payment.js";
import * as transfers from "../src/modules/inventory/stock-transfer/domain/stock-transfer.js";
import * as returns from "../src/modules/procurement/purchase-return/domain/purchase-return.js";

const valid = "ABCDef01-1234-FFFF-0000-1234567890Ab";
const assertions = [[], [false, 409, "Conflict"], [0, 403, "Denied"], ["", 400, ""], [null], [NaN], [true], [1], ["0"], [{}], [[]]];
const references = [valid, valid.toLowerCase(), "00000000-0000-0000-0000-000000000000", "ffffffff-ffff-ffff-ffff-ffffffffffff",
    undefined, null, 0, true, {}, [valid], new String(valid), Symbol(), "", " "+valid, valid+"\n", valid+"0",
    valid.slice(1), valid.replaceAll("-", ""), valid.replace("-", "_"), valid.replace("A", "G"), "{"+valid+"}"];

test("shared validators match the original Inventory implementations at 3355958", () => {
    const digest = fn => createHash("sha256").update(fn.toString()).digest("hex");
    assert.equal(digest(check), "ab906f7d041d25a82009e763b032b62e5899ff0e1faf7e56d2d1e6a7d128ebd5");
    assert.equal(digest(uuid), "aef766f16878903eff77e53cbcdd4e32cea5ecc374092fb094822893e3461c19");
    const source = readFileSync(new URL("../src/shared/validation/references.js", import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(?:import|require)\b/);
});

test("assertions preserve truthiness and caller-supplied errors, including omitted arguments", () => {
    for (const args of assertions) {
        if (args[0]) assert.equal(check(...args), undefined);
        else assert.throws(() => check(...args), {
            constructor: Error, statusCode: args[1], message: args[2] ?? ""
        });
    }
});

test("UUID validation preserves mixed case normalization, format boundaries and exact errors", () => {
    for (const input of references.slice(0, 4)) assert.equal(uuid(input), input.toLowerCase());
    const error = { constructor: Error, statusCode: 400, message: "Invalid inventory reference" };
    assert.throws(() => uuid(), error);
    for (const input of references.slice(4)) assert.throws(() => uuid(input), error);
});

test("all five domains expose the same validators and Purchase still uses Inventory receipt", () => {
    for (const domain of [inventory, purchase, payments, transfers, returns]) {
        assert.equal(domain.check, check);
        assert.equal(domain.uuid, uuid);
    }
    const read = path => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
    for (const path of ["modules/inventory/serialized-stock/domain/inventory-unit.js", "modules/procurement/purchase/domain/purchase.js",
        "modules/procurement/vendor-ledger/domain/vendor-payment.js", "modules/inventory/stock-transfer/domain/stock-transfer.js"]) {
        const source = read(path);
        assert.match(source, /from ["']\.\.\/\.\.\/\.\.\/\.\.\/shared\/validation\/references\.js["']/);
        assert.doesNotMatch(source, /function\s+(check|uuid)\b/);
    }
    assert.match(read("modules/procurement/purchase/domain/purchase.js"), /import \{ receipt \} from "\.\.\/\.\.\/\.\.\/inventory\/serialized-stock\/domain\/inventory-unit\.js"/);
    assert.equal(typeof inventory.receipt, "function");
});
