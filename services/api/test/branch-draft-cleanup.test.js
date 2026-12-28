import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import SoftDeleteBranch from "../src/modules/organization-management/branch/application/usecases/branches/SoftDeleteBranch.js";
import { SaleDraftService } from "../src/modules/sales/sale-draft/application/SaleDraftService.js";
import { PostgresSaleDraftRepository } from "../src/modules/sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js";

const owner = { id: randomUUID(), tenantId: randomUUID(), role: "OWNER", accountType: "tenant_owner" };
const branch = randomUUID();
const service = new SaleDraftService({
    repository: (actor, client) => new PostgresSaleDraftRepository(actor, client)
});

test("branch deletion delegates cleanup with the locked branch and the same transaction", async () => {
    const client = {};
    const steps = [];
    const clear = async () => false;
    const operation = new SoftDeleteBranch({
        authorizationService: { async authorizeWrite(actor, permission, tx) {
            assert.equal(actor, owner);
            assert.equal(permission, "branch:delete");
            assert.equal(tx, client);
            steps.push("authorize");
        } },
        unitOfWork: { execute: callback => callback(client) },
        lockTenantForUpdate: async (tenantId, tx) => {
            assert.equal(tenantId, owner.tenantId);
            assert.equal(tx, client);
            assert.deepEqual(steps, []);
            return { status: "active" };
        },
        branchRepository: {
            lockBranch: async () => ({ id: branch }),
            hasPendingPurchases: clear, hasObligations: clear, hasOpenStockTransfers: clear, hasPhysicalStock: clear,
            softDelete: async () => { steps.push("delete"); return { id: branch }; }
        },
        corrections: { withdrawBranchCorrections: async () => steps.push("withdraw") },
        discardBranchDrafts: async (actor, id, transaction) => {
            assert.equal(actor, owner);
            assert.equal(id, branch);
            assert.equal(transaction, client);
            steps.push("cleanup");
            return 3;
        },
        audit: { log: async (event, transaction) => {
            assert.equal(transaction, client);
            assert.equal(event.metadata.discardedDrafts, 3);
            steps.push("audit");
        } },
        ownerRecipientIds: async (tenantId, tx) => {
            assert.equal(tenantId, owner.tenantId);
            assert.equal(tx, client);
            assert.deepEqual(steps, ["authorize", "withdraw", "cleanup", "delete", "audit"]);
            return [];
        }
    });
    await operation.execute(branch, owner);
    assert.deepEqual(steps, ["authorize", "withdraw", "cleanup", "delete", "audit"]);
});

test("draft cleanup rejects missing, pooled, idle and failed transaction contexts", async () => {
    const query = () => assert.fail("Unexpected delete");
    for (const client of [undefined, {}, { query }, ...["I", "E"].map(status => ({ query, getTransactionStatus: () => status }))]) {
        await assert.rejects(service.discardBranchDrafts(owner, branch, client), /transaction/);
    }
});

test("draft cleanup requires an owner, tenant and explicit branch and returns only the scoped count", async () => {
    const client = {
        getTransactionStatus: () => "T",
        query: async (sql, params) => {
            assert.match(sql, /DELETE FROM sale_drafts WHERE tenant_id=\$1 AND branch_id=\$2/i);
            assert.deepEqual(params, [owner.tenantId, branch]);
            return { rowCount: 2 };
        }
    };
    for (const actor of [{ ...owner, role: "MANAGER" }, { ...owner, tenantId: null }]) {
        await assert.rejects(service.discardBranchDrafts(actor, branch, client), { statusCode: 403 });
    }
    await assert.rejects(service.discardBranchDrafts(owner, undefined, client), { statusCode: 400 });
    assert.equal(await service.discardBranchDrafts(owner, branch, client), 2);
});

test("Branch repository no longer deletes Sales drafts", () => {
    const source = new URL("../src/modules/organization-management/branch/infrastructure/repositories/PostgresBranchRepository.js", import.meta.url);
    assert.doesNotMatch(readFileSync(source, "utf8"), /discardBranchDrafts|DELETE\s+FROM\s+sale_drafts/i);
});
