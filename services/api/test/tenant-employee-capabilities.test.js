import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lockTenantForUpdate } from "../src/modules/organization-management/tenant/index.js";
import { ownerRecipientIds } from "../src/modules/organization-management/employee/index.js";
import { PostgresTenantRepository } from "../src/modules/organization-management/tenant/infrastructure/repositories/PostgresTenantRepository.js";
import PostgresEmployeeRepository from "../src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js";
import { vendorService } from "../src/modules/procurement/vendor/vendor.module.js";
import "../src/modules/organization-management/index.js";

test("tenant and owner capabilities reject missing, pooled, idle and failed clients before querying", async t => {
    const query = t.mock.fn();
    for (const capability of [lockTenantForUpdate, ownerRecipientIds]) {
        for (const client of [undefined, null, {}, { query }, { getTransactionStatus: () => "T" },
            ...["I", "E", null].map(status => ({ query, getTransactionStatus: () => status }))]) {
            await assert.rejects(capability("tenant", client), /active transaction/);
        }
    }
    assert.equal(query.mock.callCount(), 0);
});

test("tenant lock and owner IDs preserve the original single query, client, bindings and results", async () => {
    const tenant = { id: "tenant", status: "active", package_type: "example" };
    const owners = [{ id: "first" }, { id: "second" }];
    const tenants = new PostgresTenantRepository();
    const employees = new PostgresEmployeeRepository();
    for (const [capability, original, rows, expected, params] of [
        [lockTenantForUpdate, c => tenants.findByIdForUpdate(tenant.id, c), [tenant], tenant, [tenant.id]],
        [lockTenantForUpdate, c => tenants.findByIdForUpdate(tenant.id, c), [], null, [tenant.id]],
        [ownerRecipientIds, c => employees.recipients(tenant.id, [], c), owners, ["first", "second"], [tenant.id, []]],
        [ownerRecipientIds, c => employees.recipients(tenant.id, [], c), [], [], [tenant.id, []]]
    ]) {
        const calls = [];
        const client = {
            getTransactionStatus: () => "T",
            async query(sql, values) {
                assert.equal(this, client);
                calls.push({ sql, values });
                return { rows };
            }
        };
        assert.deepEqual(await original(client), expected);
        assert.deepEqual(await capability(tenant.id, client), expected);
        assert.equal(calls.length, 2);
        assert.deepEqual(calls[1], calls[0]);
        assert.deepEqual(calls[1].values, params);
        if (capability === lockTenantForUpdate) assert.match(calls[1].sql, /FOR UPDATE/);
    }
});

test("tenant and owner capabilities propagate the original database failure", async () => {
    const failure = new Error("transaction failed");
    const client = { getTransactionStatus: () => "T", query: async () => { throw failure; } };
    for (const capability of [lockTenantForUpdate, ownerRecipientIds]) {
        await assert.rejects(capability("tenant", client), error => error === failure);
    }
});

test("Branch and Vendor import restricted capabilities without foreign repository construction", () => {
    assert.equal(vendorService.lockTenantForUpdate, lockTenantForUpdate);
    assert.equal("tenants" in vendorService, false);
    for (const path of ["modules/organization-management/index.js", "modules/procurement/vendor/vendor.module.js"]) {
        const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
        assert.doesNotMatch(source, /Postgres(?:Tenant|Employee)Repository|(?:tenant|employee)\/infrastructure/);
        assert.match(source, /import \{ lockTenantForUpdate \} from/);
        if (path === "modules/organization-management/index.js") assert.match(source, /import \{ employeeOperations, ownerRecipientIds \} from/);
    }
});
