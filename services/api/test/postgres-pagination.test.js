import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
import { readPage } from "../src/config/readPage.js";
import { PostgresVendorLedgerRepository } from "../src/modules/procurement/vendor-ledger/infrastructure/postgres-vendor-ledger-repository.js";
import { PostgresVendorPaymentRepository } from "../src/modules/procurement/vendor-ledger/infrastructure/postgres-vendor-payment-repository.js";
import { PostgresPurchaseReturnRepository } from "../src/modules/procurement/purchase-return/infrastructure/postgres-purchase-return-repository.js";

async function capturePages() {
    const calls = [];
    const client = {
        async query(sql, params) {
            if (this !== client) throw new Error("Unexpected client");
            calls.push({ sql, params });
            return { rows: [{ total_count: 3, id: "entry", amount: "9007199254740993.01" }] };
        }
    };
    const actor = { tenantId: "tenant", branchId: "branch", role: "DATA_OPERATOR", id: "operator" };
    const filters = {
        vendorId: "vendor", branchId: "branch", purchaseId: "purchase", productId: "product",
        status: "approved", q: "serial", from: "2026-01-01", to: "2026-01-31", entryType: "purchase_received"
    };
    const page = { page: 2, limit: 2, offset: 2 };
    const ledger = new PostgresVendorLedgerRepository(client, actor);
    const payments = new PostgresVendorPaymentRepository(client, actor);
    const returns = new PostgresPurchaseReturnRepository(client, actor);
    const results = [];
    for (const operation of ["ledger", "advances", "outstanding-purchases"]) {
        results.push(await ledger.list(operation, filters, page));
    }
    results.push(await payments.list(filters, null, null, page));
    for (const history of ["corrections", "allocations"]) {
        results.push(await payments.list(filters, "payment", history, page));
    }
    results.push(await returns.list(filters, page), await returns.eligible(filters, page),
        await returns.history("return", page));
    return { calls, results };
}

test("all nine pagination variants preserve SQL, bindings, client routing and results", async () => {
    const snapshot = await capturePages();
    assert.equal(snapshot.calls.length, 9);
    assert.equal(snapshot.results.length, 9);
    // Captured from the three repositories before moving readPage at e3975cf.
    assert.equal(createHash("sha256").update(JSON.stringify(snapshot)).digest("hex"),
        "151a03d47a4ad1834b8cfcc8245c816158ae611238efbd520738228e33fff7d3");
});

test("PostgreSQL pages preserve filtering, order, numeric strings and counts beyond the last page", async t => {
    const dir = mkdtempSync(resolve(".page-test-"));
    const cluster = dir + "/pg";
    execFileSync("initdb", ["-D", cluster, "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
    execFileSync("pg_ctl", ["-D", cluster, "-l", dir + "/log", "-o",
        `-k '${dir}' -c listen_addresses=''`, "-w", "start"]);
    const pool = new pg.Pool({ host: dir, user: "postgres", database: "postgres", port: 5432 });
    t.after(async () => {
        await pool.end();
        execFileSync("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
        rmSync(dir, { recursive: true });
    });
    const repo = new PostgresVendorLedgerRepository(pool, { tenantId: "tenant" });
    const query = `SELECT id, 9007199254740993.01::numeric AS amount
        FROM generate_series(1,6) id WHERE $1::text='tenant' AND id > $2 ORDER BY id DESC`;
    for (const [page, min, ids, total] of [
        [1, 1, [6, 5], 5], [2, 1, [4, 3], 5], [3, 1, [2], 5], [4, 1, [], 5], [1, 6, [], 0]
    ]) {
        const result = await readPage(repo, { page, limit: 2, offset: (page - 1) * 2 }, query, [min]);
        assert.deepEqual(result, {
            data: ids.map(id => ({ id, amount: "9007199254740993.01" })),
            pagination: { page, limit: 2, total, totalPages: total ? 3 : 0 }
        });
    }
});

test("pagination forwards the original database error without retrying", async t => {
    const failure = new Error("query failed");
    const rows = t.mock.fn(async () => { throw failure; });
    await assert.rejects(readPage({ rows }, { page: 1, limit: 10, offset: 0 }, "SELECT $1 AS id", []),
        error => error === failure);
    assert.equal(rows.mock.callCount(), 1);
});

test("readPage has a single dependency-free implementation and four direct consumers", () => {
    const root = new URL("../src/", import.meta.url);
    const definitions = [];
    const consumers = [];
    for (const file of readdirSync(root, { recursive: true }).filter(name => name.endsWith(".js"))) {
        const source = readFileSync(new URL(file, root), "utf8");
        if (/function\s+readPage\b/.test(source)) {
            definitions.push(file);
            assert.doesNotMatch(source, /\bimport\b/);
        } else if (/\breadPage\(/.test(source)) {
            const specifier = source.match(/import\s*\{\s*readPage\s*\}\s*from\s*["']([^"']+)["']/)?.[1];
            assert.ok(specifier, file);
            assert.equal(new URL(specifier, new URL(file, root)).href, new URL("config/readPage.js", root).href);
            consumers.push(file);
        }
    }
    assert.deepEqual(definitions, ["config/readPage.js"]);
    assert.equal(consumers.length, 4);
});
