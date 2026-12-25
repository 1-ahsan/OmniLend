import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { id, keys, date, pagination } from "../src/shared/validation/workforceInputs.js";
import * as designation from "../src/modules/organization-policies/application/validators/DesignationValidator.js";
import * as calendar from "../src/modules/organization-policies/application/validators/CalendarValidator.js";

const error = (message = "Invalid designation input") => ({ constructor: Error, statusCode: 400, message });

test("workforce validators preserve 0653f07 implementations and policy exports", () => {
    assert.equal(designation.id, id);
    assert.equal(designation.keys, keys);
    assert.equal(calendar.date, date);
    assert.equal(calendar.pagination, pagination);
    assert.deepEqual([id, keys, date, pagination].map(fn => createHash("sha256").update(fn.toString()).digest("hex")), [
        "26210e6441569b99f6a748806dfa9ae016c1b94615040d17033325b64c82a43f",
        "3313bf2872949e69b68a729ea4866b067b8274760a781e16f7d5633161c097a5",
        "8efc39c6fb0c4ea4208944e279c301b2027d1bc80c8d66c08efda51318065cb5",
        "2ae1b6507361e80f42347f8f206d50baf1942cdfb4c3aefd0646f31efa7e8ab8"
    ]);
    const source = readFileSync(new URL("../src/shared/validation/workforceInputs.js", import.meta.url), "utf8");
    assert.deepEqual(source.match(/^import .*$/gm), ['import { check as assertInput } from "./references.js";']);
});

test("workforce identifiers normalize case and preserve the original input error", () => {
    const value = "AbCdEf01-1234-FFFF-0000-1234567890Ab";
    assert.equal(id(value), value.toLowerCase());
    for (const input of [value + " ", value.slice(1), value.replace("-", ""), "", null, undefined, 23, {}, [value]]) {
        assert.throws(() => id(input), error());
    }
});

test("workforce field lists validate own enumerable keys without requiring optional fields", () => {
    for (const input of [{}, { name: null }, Object.create({ extra: true }), Object.create(null)]) {
        assert.equal(keys(input, ["name"]), undefined);
    }
    for (const input of [{ extra: true }, [], null, undefined, false]) {
        assert.throws(() => keys(input, ["name"]), error());
    }
    assert.throws(() => keys({ name: "x" }), TypeError);
});

test("workforce dates support early years and enforce exact leap and calendar boundaries", () => {
    for (const value of ["0001-01-01", "0999-12-31", "9999-12-31", "2000-02-29", "2024-02-29"]) {
        assert.equal(date(value), value);
    }
    for (const value of ["0000-01-01", "10000-01-01", "1900-02-29", "2023-02-29", "2024-04-31",
        "2024-1-01", "2024-01-01T00:00:00Z", null, undefined, 1, {}]) {
        assert.throws(() => date(value), error("Expected a valid YYYY-MM-DD date"));
    }
});

test("workforce pagination preserves defaults, allowed filters and inputs for repository offsets", () => {
    assert.deepEqual(pagination({}), { page: 1, limit: 20 });
    assert.deepEqual(pagination({ page: "2", search: "x" }, ["search"]), { page: 2, limit: 20 });
    const page = pagination({ page: "99999999", limit: "100" });
    assert.deepEqual(page, { page: 99999999, limit: 100 });
    assert.equal((page.page - 1) * page.limit, 9999999800);
    for (const input of [{ page: "100000000" }, { page: 1 }, { page: "01" }, { page: "-1" },
        { limit: "0" }, { limit: "101" }, { limit: null }]) {
        assert.throws(() => pagination(input), error("Invalid pagination"));
    }
    for (const input of [{ extra: true }, null, undefined]) assert.throws(() => pagination(input), error());
});
