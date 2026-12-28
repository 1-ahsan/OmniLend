import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import Service from "../src/modules/product-installment/application/services/InstallmentPlanService.js";
import Repository from "../src/modules/product-installment/infrastructure/repositories/PostgresInstallmentPlanRepository.js";
import Approve from "../src/modules/product-installment/application/usecases/installment-plan/ApproveInstallmentPlan.js";
import Reject from "../src/modules/product-installment/application/usecases/installment-plan/RejectInstallmentPlan.js";
import Create from "../src/modules/product-installment/application/usecases/installment-plan/CreateInstallmentPlan.js";
import Update from "../src/modules/product-installment/application/usecases/installment-plan/UpdateInstallmentPlan.js";
import Delete from "../src/modules/product-installment/application/usecases/installment-plan/DeleteInstallmentPlan.js";

const terms = { name: "Example", baseAmount: "1200.00", monthlyInstallment: "100.00", noOfInstallments: 12 };

function fixture() {
    const user = { id: randomUUID(), tenantId: randomUUID(), branchId: randomUUID(), role: "manager" };
    const row = { id: randomUUID(), tenant_id: user.tenantId, product_id: randomUUID(),
        created_branch_id: user.branchId, approval_status: "pending", name: terms.name,
        monthly_installment: terms.monthlyInstallment, base_amount: terms.baseAmount,
        no_of_installments: 12, revision_time: "123456.123456" };
    const audits = [];
    const client = { async query(sql, args) {
        assert.ok(args.includes(user.tenantId));
        if (sql.includes("FOR UPDATE")) this.onLock?.();
        if (sql.includes("UPDATE installment_plans")) {
            assert.equal(row.approval_status, "pending");
            row.approval_status = args[2];
            row.approved_by_user_id = args[3];
        }
        return { rows: [{ ...row }] };
    }};
    const repository = new Repository();
    repository.create = async (productId, actor, data) => ({ ...data, id: randomUUID(), productId, approvalStatus: "pending" });
    const service = new Service({
        repository, unitOfWork: { execute: fn => fn(client) },
        authorizationService: { async authorizeWrite(original, permission, tx) {
            assert.equal(original, user);
            assert.equal(tx, client);
            assert.match(permission, /^installment-plan:/);
        } },
        productRepository: { findByIdForUpdate: async id => ({ id, isActive: true }) },
        auditLogService: { log(event, db) { assert.equal(db, client); audits.push(event); } },
        operations: { approve: new Approve(), reject: new Reject(), create: new Create(), update: new Update(), delete: new Delete() }
    });
    const read = () => repository.find(row.id, user.tenantId, client);
    const run = (action, body) => service.execute(action, { user, id: action === "create" ? row.product_id : row.id, body });
    return { row, actor: user, user, audits, client, read, run, service };
}

test("edit between lookup and lock invalidates either decision even at the same timestamp", async () => {
    for (const [key, value] of Object.entries({ name: "New", base_amount: "1250.00",
        monthly_installment: "110.00", no_of_installments: 13, revision_time: "123456.123457" })) {
        const { read, run, row, audits, client } = fixture();
        const { revision } = await read();
        client.onLock = () => { row[key] = value; };
        for (const action of ["approve", "reject"]) {
            await assert.rejects(run(action, { expectedRevision: revision, rejectionReason: "Change" }), { statusCode: 409 });
        }
        assert.equal(row.approval_status, "pending");
        assert.equal(audits.length, 0);
    }
});

test("review is mandatory and authorization precedes revision errors", async () => {
    const { run, actor, audits } = fixture();
    for (const expectedRevision of [undefined, null, 1, "bad", ["a".repeat(64)]]) {
        await assert.rejects(run("approve", { expectedRevision }), { statusCode: 400 });
    }
    actor.role = "data_operator";
    await assert.rejects(run("approve"), { statusCode: 403 });
    actor.branchId = randomUUID();
    await assert.rejects(run("approve"), { statusCode: 404 });
    assert.equal(audits.length, 0);
});

test("approval uses caller transaction, audits once and refuses replay", async () => {
    const { read, service, client, user, audits } = fixture();
    const { revision, id } = await read();
    const body = { expectedRevision: revision };
    service.unitOfWork.execute = () => assert.fail("nested transaction");
    const approve = () => service.executeInTransaction("approve", { user, id, body }, client);
    const approved = await approve();
    assert.equal(approved.approvedByUserId, user.id);
    assert.equal(approved.approvalStatus, "approved");
    assert.equal(audits[0].oldValues.revision, revision);
    await assert.rejects(approve(), { statusCode: 409 });
    assert.equal(audits.length, 1);
});

test("creation remains pending even with approval permission", async () => {
    const { run, actor, audits } = fixture();
    for (actor.role of ["manager", "owner", "data_operator"]) {
        assert.equal((await run("create", terms)).approvalStatus, "pending");
    }
    assert.deepEqual(audits.map(a => a.action), Array(3).fill("installment_plan_created"));
});

test("approved and used originals survive edits and deletion attempts", async () => {
    for (const status of ["approved", "pending"]) {
        const { run, row, service, read } = fixture();
        row.approval_status = status;
        service.repository.used = async () => status === "pending";
        const original = await read();
        const copy = await run("update", { ...terms, monthlyInstallment: "125.00" });
        assert.equal(copy.copiedFrom, original.id);
        assert.notEqual(copy.id, original.id);
        assert.equal(copy.approvalStatus, "pending");
        await assert.rejects(run("delete"), { statusCode: 409 });
        assert.deepEqual(await read(), original);
    }
});
