import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { authenticationContext, dueOperatorContext } from "../src/system-foundations/authentication/infrastructure/authenticationContext.js";
import { pool } from "../src/config/database.js";
import { PostgresAuthRepository } from "../src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js";
import { PostgresManagerRepository } from "../src/modules/organization-management/manager/infrastructure/repositories/PostgresManagerRepository.js";
import PostgresEmployeeRepository from "../src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js";
import { PostgresInventoryRepository } from "../src/modules/inventory/serialized-stock/infrastructure/postgres-inventory-repository.js";
import { PostgresPersonRepository } from "../src/modules/identity/person/infrastructure/PostgresPersonRepository.js";
import { PostgresPurchaseRepository } from "../src/modules/procurement/purchase/infrastructure/postgres-purchase-repository.js";
import { PostgresPurchaseReturnRepository } from "../src/modules/procurement/purchase-return/infrastructure/postgres-purchase-return-repository.js";
import { PostgresStockTransferRepository } from "../src/modules/inventory/stock-transfer/infrastructure/postgres-stock-transfer-repository.js";
import { createPostgresVendorRepository } from "../src/modules/procurement/vendor/infrastructure/postgres-vendor-repository.js";
import { PostgresVendorPaymentRepository } from "../src/modules/procurement/vendor-ledger/infrastructure/postgres-vendor-payment-repository.js";

async function captureQueries(t) {
    const calls = [];
    const record = source => async (sql, params) => {
        calls.push({ source, sql, params });
        const rows = /^SELECT (1 |id FROM employees)/.test(sql) ? [{}] : [];
        return { rows, rowCount: rows.length };
    };
    t.mock.method(pool, "query", record("pool"));
    const client = { query: record("transaction") };
    const actor = {
        id: "user", tenantId: "tenant", employeeId: "employee", branchId: "branch",
        role: "MANAGER", accountType: "tenant_manager", token_version: 7, permission: "employee:view"
    };
    const auth = new PostgresAuthRepository();
    await auth.findByEmail("user@example.test");
    await auth.selfProfile(actor);
    await auth.session(actor);
    await auth.session(actor, client, true);
    const managers = new PostgresManagerRepository(pool);
    await managers.findAllByTenantId(actor.tenantId);
    for (const lock of [false, true]) {
        for (const detail of [false, true]) {
            await managers.findById(actor.employeeId, actor.tenantId, client, lock, detail);
        }
    }
    await new PostgresEmployeeRepository(pool).find(actor, "target", client);
    const inventory = new PostgresInventoryRepository(pool);
    await inventory.allowed(actor, client);
    await inventory.canReceive(actor, { branch: actor.branchId, purchase: "purchase" }, client);
    await new PostgresPersonRepository(pool).allowed(actor, "person:view", client);
    await createPostgresVendorRepository(pool).allowed(actor, "vendor:view", client);
    const purchase = new PostgresPurchaseRepository(client, actor);
    await purchase.authorize("approve");
    await purchase.recipients(actor.branchId);
    await new PostgresPurchaseReturnRepository(client, actor).recipients("managers", actor);
    const payments = new PostgresVendorPaymentRepository(client, actor);
    await payments.authorize("vendor_payment:approve");
    await payments.recipients("managers", actor);
    const transfers = new PostgresStockTransferRepository(client, actor);
    await transfers.authorize("approve");
    await transfers.recipients({ sourceBranchId: actor.branchId, destinationBranchId: "destination" });
    return calls;
}

const digest = value => createHash("sha256").update(value).digest("hex");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("authentication eligibility is the original standalone SQL fragment", () => {
    assert.equal(Buffer.byteLength(authenticationContext), 1474);
    assert.equal(digest(authenticationContext), "48f12cd54c07a2bf7b4edceaa5a999b11ec629808df58c67016ea2473cbaa32d");
    const source = read("../src/system-foundations/authentication/infrastructure/authenticationContext.js");
    assert.doesNotMatch(source, /\bimport\b/);
    assert.equal(dueOperatorContext, authenticationContext.replace("NOT EXISTS (SELECT FROM employee_transfers",
        "EXISTS (SELECT FROM employee_transfers") + " AND r.name='DATA_OPERATOR' AND u.account_type='tenant_user'");
});

test("all seventeen eligibility sites import the dependency-free authentication component", () => {
    const sites = [
        ["../src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js", 3],
        ["../src/modules/organization-management/manager/infrastructure/repositories/PostgresManagerRepository.js", 1],
        ["../src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js", 1],
        ["../src/modules/inventory/serialized-stock/infrastructure/postgres-inventory-repository.js", 3],
        ["../src/modules/identity/person/infrastructure/PostgresPersonRepository.js", 1],
        ["../src/modules/procurement/purchase/infrastructure/postgres-purchase-repository.js", 2],
        ["../src/modules/procurement/purchase-return/infrastructure/postgres-purchase-return-repository.js", 1],
        ["../src/modules/inventory/stock-transfer/infrastructure/postgres-stock-transfer-repository.js", 2],
        ["../src/modules/procurement/vendor/infrastructure/postgres-vendor-repository.js", 1],
        ["../src/modules/procurement/vendor-ledger/infrastructure/postgres-vendor-payment-repository.js", 2],
    ];
    for (const [path, count] of sites) {
        const source = read(path);
        const internal = path.endsWith("/PostgresAuthRepository.js");
        if (!internal) assert.doesNotMatch(source, /PostgresAuthRepository/, path);
        assert.match(source, /from ["'][^"']+\/authenticationContext\.js["']/, path);
        const placeholder = internal ? "${context}" : "${authenticationContext}";
        assert.equal(source.split(placeholder).length - 1, count, path);
    }
});

test("login, session, employee projections, branch authorization and audiences preserve SQL and client routing", async t => {
    const calls = await captureQueries(t);
    assert.equal(calls.length, 22);
    assert.equal(calls[3].source, "transaction");
    assert.match(calls[3].sql, /FOR UPDATE OF u/);
    assert.deepEqual(calls[3].params, ["user", "tenant", "tenant_manager", 7]);
    // Snapshot of complete statements, parameter arrays and client choices captured at 7a928ca.
    assert.equal(digest(JSON.stringify(calls)), "b9f7d698dae665aeed6764804b3fc28e7973fd6515b77067faf99d763ac22619");
});
