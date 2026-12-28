import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ProcessTransfers } from "../src/modules/organization-management/employee/application/usecases/Transfers.js";
import Transfers from "../src/modules/organization-management/employee/infrastructure/repositories/PostgresTransferRepository.js";
import Policies from "../src/modules/organization-policies/application/services/OrganizationPolicyService.js";
import PolicyRepository from "../src/modules/organization-policies/infrastructure/repositories/PostgresPolicyRepository.js";
import Products from "../src/modules/product-installment/infrastructure/repositories/PostgresProductRepository.js";
import Create from "../src/modules/product-installment/application/usecases/product/CreateProduct.js";
import Update from "../src/modules/product-installment/application/usecases/product/UpdateProduct.js";
import Delete from "../src/modules/product-installment/application/usecases/product/DeleteProduct.js";
import Plans from "../src/modules/product-installment/application/services/InstallmentPlanService.js";

const tenantId = randomUUID(), userId = randomUUID(), productId = randomUUID();
const user = { tenantId, id: userId, role: "OWNER" };
const policies = new Policies(null, new PolicyRepository());
const productRepository = new Products();
const input = { actor: user, productId, productData: { name: "Example" } };

function eligibility(sql) {
    assert.match(sql, /deleted_at IS NULL/);
    assert.match(sql, /status IN \('active','trial'\)/);
}

function clientFor(lock, eligible) {
    return { async query(sql, params) {
        assert.match(sql, /FROM tenants WHERE id\s*=\s*\$1/);
        assert.deepEqual(params, [tenantId]);
        eligibility(sql);
        assert.match(sql, lock);
        return { rowCount: eligible ? 1 : 0 };
    } };
}

test("worker filters polling and skips a tenant suspended or deleted between poll and claim", async () => {
    const key = { tenant_id: tenantId, id: randomUUID() };
    const transfers = new Transfers({ async query(sql) {
        assert.match(sql, /JOIN tenants t ON t.id=x.tenant_id/);
        eligibility(sql);
        assert.match(sql, /x.status='pending'/);
        return { rows: [key] };
    } });
    const client = clientFor(/FOR UPDATE/, false);
    let queries = 0;
    const worker = new ProcessTransfers({ transfers, policies, uow: {
        execute: fn => fn({ query(...args) { queries++; return client.query(...args); } })
    } });
    assert.deepEqual(await worker.runOnce(), []);
    assert.equal(queries, 1);
});

test("eligible transfer locks tenant before claiming and propagates database errors", async () => {
    const key = { tenant_id: tenantId, id: randomUUID() };
    const client = clientFor(/FOR UPDATE/, true);
    const order = [];
    const worker = new ProcessTransfers({ policies, transfers: new Transfers() });
    await worker.process(key, { async query(sql, params) {
        if (sql.includes("SKIP LOCKED")) {
            order.push("claim");
            assert.deepEqual(params, [tenantId, key.id]);
            return { rows: [] };
        }
        order.push("tenant");
        return client.query(sql, params);
    } });
    assert.deepEqual(order, ["tenant", "claim"]);
    await assert.rejects(worker.process(key, { query: async () => { throw new Error("database failure"); } }),
        /database failure/);
});

test("policy lock rejects unavailable tenants and retains the eligible path", async () => {
    await assert.rejects(policies.lockTenant(tenantId, clientFor(/FOR UPDATE/, false)), { statusCode: 403 });
    await policies.lockTenant(tenantId, clientFor(/FOR UPDATE/, true));
});

function denied(client, expected) {
    return { async authorizeWrite(actor, permission, tx) {
        assert.equal(actor, user);
        assert.equal(permission, expected);
        assert.equal(tx, client);
        throw Object.assign(new Error("Invalid session"), { statusCode: 401 });
    } };
}

for (const [Operation, action] of [[Create,"create"], [Update,"update"], [Delete,"delete"]]) {
    test(Operation.name + " rechecks eligibility before any product write or lock", async () => {
        const client = clientFor(/FOR SHARE/, false);
        const op = new Operation({ authorizationService: denied(client, "product:" + action),
            unitOfWork: { execute: fn => fn(client) } });
        await assert.rejects(op.execute(input), { statusCode: 401 });
        if (Operation === Create) await assert.rejects(op.execute({ ...input, client }), { statusCode: 401 });
    });
}

test("all installment writes reject ineligible tenants before locking actor or records", async () => {
    const client = {};
    for (const action of ["create", "update", "delete", "approve", "reject"]) {
        const service = new Plans({ authorizationService: denied(client, "installment-plan:" + action),
            unitOfWork: { execute: fn => fn(client) } });
        await assert.rejects(service.execute(action, { user, id: productId }), { statusCode: 401 });
    }
});

test("eligible plan update locks tenant, actor, product and plan in order on one client", async () => {
    const plan = { id: randomUUID(), productId };
    const order = [];
    const client = clientFor(/FOR SHARE/, true);
    const query = client.query;
    client.query = async (sql, params) => {
        if (sql.includes("FROM products")) {
            assert.match(sql, /FOR UPDATE/);
            order.push("product");
            return { rows: [{ id: productId, is_active: true }] };
        }
        order.push("tenant");
        return query(sql, params);
    };
    const service = new Plans({ productRepository, unitOfWork: { execute: fn => fn(client) },
        authorizationService: {
            async authorizeWrite(actor, permission, tx) {
                assert.equal(actor, user);
                assert.equal(tx, client);
                await productRepository.lockEligibleTenant(actor.tenantId, tx);
                order.push("actor");
            }
        },
        repository: {
            async find(id, tenant, tx, lock) {
                assert.equal(tx, client);
                if (lock) { order.push("plan"); throw new Error("stop after lock"); }
                return plan;
            }
        } });
    await assert.rejects(service.execute("update", { user, id: plan.id }), /stop after lock/);
    assert.deepEqual(order, ["tenant", "actor", "product", "plan"]);
});
