import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";
import AuditLogService from "../src/shared/audit-logging/AuditLogService.js";
import CreateAuditLog from "../src/shared/audit-logging/application/usecases/CreateAuditLog.js";
import AuditRepository from "../src/shared/audit-logging/infrastructure/repositories/PostgresAuditRepository.js";
import { UserService } from "../src/system-foundations/users/UserService.js";
import AccountLifecycle from "../src/system-foundations/users/Application/usecases/AccountLifecycle.js";
import AccountEvents from "../src/system-foundations/users/Application/AccountEvents.js";
import { TenantController } from "../src/modules/organization-management/tenant/presentation/controllers/TenantController.js";
import TenantAudit from "../src/modules/organization-management/tenant/application/TenantAudit.js";
import { PostgresTenantRepository } from "../src/modules/organization-management/tenant/infrastructure/repositories/PostgresTenantRepository.js";
import Delete from "../src/modules/organization-management/tenant/application/usecases/softDeleteTenant.js";
import UserRepository from "../src/system-foundations/users/Infrastructure/Repositories/PostgresUserRepository.js";
import Create from "../src/modules/organization-management/tenant/application/usecases/CreateTenant.js";
import Update from "../src/modules/organization-management/tenant/application/usecases/UpdateTenant.js";
import Activate from "../src/modules/organization-management/tenant/application/usecases/ActivateTenant.js";
import Suspend from "../src/modules/organization-management/tenant/application/usecases/SuspendTenant.js";
import Payment from "../src/modules/organization-management/tenant/application/usecases/UpdateTenantPayment.js";

const actor = { id: randomUUID(), accountType: "platform_admin", tenantId: null, token: "private-token" };
const id = randomUUID();
const owner = randomUUID();
const form = { businessName: "Private Shop", ownerName: "Private Owner", ownerPhone: "03000000000",
    email: "private@example.test", ownerCnic: "00000-0000000-0", headOfficeAddress: "Private City",
    packageType: "basic", subscriptionDue: "2030-01-01", addonModules: ["private-addon"] };
const payment = newDueDate => ({ amount: 51, paymentDate: "2029-12-31", newDueDate });

// Simulate one tenant row, staging writes per client until COMMIT. Only FOR UPDATE queues readers.
function fixture(failure) {
    const state = { row: null, events: [], owner: null };
    const history = [];
    let queue = Promise.resolve();
    const pool = { async connect() {
        let staged, unlock;
        const calls = [];
        history.push(calls);
        return {
            getTransactionStatus: () => staged ? "T" : "I",
            release() { calls.push("release"); },
            async query(sql, values = []) {
                sql = sql.trim().replace(/\s+/g, " ");
                calls.push(sql);
                if (sql === "BEGIN") { staged = structuredClone(state); return; }
                if (sql === "COMMIT" || sql === "ROLLBACK") {
                    if (sql === "COMMIT") Object.assign(state, staged);
                    unlock?.();
                    return;
                }
                if (sql.includes("FOR UPDATE")) {
                    assert.deepEqual(values, [id]);
                    const previous = queue;
                    queue = new Promise(resolve => { unlock = resolve; });
                    await previous;
                    staged = structuredClone(state);
                } else if (sql.startsWith("SELECT")) {
                    assert.match(sql, /SELECT 1 FROM tenants WHERE/);
                    assert.doesNotMatch(sql, /deleted_at/);
                    assert.match(sql, /id IS DISTINCT FROM /);
                    const match = staged.row && staged.row.id !== values[1] && (sql.includes("owner_cnic")
                        ? staged.row.owner_cnic === values[0]
                        : staged.row.email.toLowerCase() === values[0].toLowerCase());
                    return { rowCount: match ? 1 : 0 };
                } else if (sql.startsWith("INSERT INTO tenants")) {
                    const [business_name, owner_name, owner_phone, email, owner_cnic, head_office_address,
                        package_type, status, subscription_due, addons] = values;
                    staged.row = { id, business_name, owner_name, owner_phone, email, owner_cnic,
                        head_office_address, package_type, status, subscription_due, addon_modules: JSON.parse(addons) };
                } else if (sql.startsWith("UPDATE tenants")) {
                    assert.ok(unlock, "update requires a lock on this client");
                    assert.match(sql, /WHERE .*deleted_at IS NULL/);
                    if (sql.includes("SET deleted_at")) {
                        assert.match(sql, /AND status = 'suspended'/);
                        assert.deepEqual(values, [id]);
                        staged.row.deleted_at = "2030-01-03T00:00:00Z";
                        return { rows: [{ id, status: staged.row.status, deletedAt: staged.row.deleted_at }] };
                    } else if (sql.includes("status = 'suspended',")) {
                        Object.assign(staged.row, { status: "suspended", suspended_at: "2030-01-02T00:00:00Z",
                            suspension_reason: values[1] });
                    } else if (sql.includes("status = 'active',")) {
                        Object.assign(staged.row, { status: "active", suspended_at: null, suspension_reason: null });
                    } else {
                        for (const [, column, index] of sql.split(" WHERE ")[0].matchAll(/(\w+) = \$(\d+)/g))
                            staged.row[column] = values[index - 1];
                    }
                } else if (sql.startsWith("UPDATE users")) {
                    assert.ok(staged.row.deleted_at && unlock);
                    assert.match(sql, /^UPDATE users SET token_version = token_version \+ 1, updated_at = clock_timestamp\(\) WHERE tenant_id = \$1$/);
                    const targets = staged.users.filter(user => user.tenantId === values[0]);
                    for (const user of targets) user.version++;
                    if (failure === "sessions") throw new Error("revocation failure");
                    return { rowCount: targets.length };
                } else if (sql.startsWith("INSERT INTO subscription_payments")) {
                    assert.ok(unlock);
                    return { rows: [{ id: randomUUID() }] };
                } else if (sql === "provision") {
                    if (failure === "owner") throw new Error("owner failure");
                    staged.owner = owner;
                } else if (sql.startsWith("INSERT INTO audit_logs")) {
                    const [tenantId, userId, branchId, action, entityType, entityId, oldValues, newValues, metadata] = values;
                    if (failure === action) throw new Error("audit failure");
                    staged.events.push({ tenantId, userId, branchId, action, entityType, entityId, oldValues, newValues, metadata });
                    return { rows: [{ id: randomUUID() }] };
                } else assert.fail(sql);
                return { rows: staged.row ? [{ ...staged.row }] : [] };
            }
        };
    } };
    const repository = new PostgresTenantRepository(pool);
    const unit = new PostgresUnitOfWork(pool);
    const service = new AuditLogService(new CreateAuditLog(new AuditRepository(pool)));
    const audit = new TenantAudit(service);
    const accounts = new AccountLifecycle({
        async setTemporary(tenantId, userId, hash, hours, client) {
            assert.equal(tenantId, id);
            assert.equal(userId, owner);
            assert.equal(typeof client.query, "function");
            return "expiry";
        }
    }, { async execute(data, client) {
        assert.equal(data.password, "private-password");
        await client.query("provision");
        return { id: owner };
    } }, null, { generate: () => "private-password" }, new AccountEvents(null, service));
    const users = new UserService({ lifecycle: accounts, repository: new UserRepository(pool) });
    const guard = action => ({ async authorizePlatformWrite(original, permission, client) {
        assert.equal(original, actor);
        assert.equal(permission, "tenant:" + action);
        assert.equal(client.getTransactionStatus(), "T");
    } });
    const grants = new Map([[Update,"update"], [Suspend,"suspend"], [Activate,"activate"], [Payment,"payment"]]);
    const mutate = (Operation, ...args) => new Operation(repository, unit, audit, guard(grants.get(Operation)))
        .execute(id, ...args, actor);
    const remove = () => new Delete(repository, unit, users, audit, guard("delete")).execute(id, actor);
    const register = () => new Create(repository, unit, users, audit, guard("create")).execute(form, actor);
    return { state, history, mutate, remove, register };
}

test("registration, profile, lifecycle and due date use one client per mutation and safe projections", async () => {
    const { register, state, mutate, history } = fixture();
    assert.equal((await register()).temporaryPassword, "private-password");
    await mutate(Update, { email: "new@example.test", ownerCnic: "11111-1111111-1", packageType: "premium" });
    await mutate(Suspend, "private-reason");
    await mutate(Activate);
    await mutate(Payment, payment("2030-04-01"));
    const [created, account, profile, suspended, activated, due] = state.events;
    assert.deepEqual(state.events.map(event => event.action), ["tenant.created", "account.created",
        "tenant.updated", "tenant.suspended", "tenant.activated", "tenant.subscription_payment_recorded"]);
    for (const event of state.events) {
        assert.equal(event.userId, actor.id);
        assert.equal(event.tenantId, id);
        assert.equal(event.branchId, null);
        assert.equal(event.entityId, event === account ? owner : id);
        assert.equal(event.entityType, event === account ? "user_account" : "tenant");
        assert.equal(event.metadata.important, true);
    }
    assert.equal(created.oldValues, null);
    assert.deepEqual(created.newValues, { status: "active", packageType: "BASIC", addonCount: 1,
        subscriptionDue: form.subscriptionDue });
    assert.equal(account.newValues.role, "OWNER");
    assert.deepEqual(profile.metadata.changedFields, ["email", "ownerCnic", "packageType"]);
    assert.deepEqual(profile.oldValues, { packageType: "BASIC" });
    assert.deepEqual(profile.newValues, { packageType: "PREMIUM" });
    assert.equal(suspended.oldValues.status, "active");
    assert.equal(suspended.newValues.reasonProvided, true);
    assert.equal(suspended.newValues.status, "suspended");
    assert.deepEqual(activated.oldValues, suspended.newValues);
    assert.equal(activated.newValues.suspendedAt, null);
    assert.deepEqual(due.oldValues, { subscriptionDue: "2030-01-01" });
    assert.deepEqual(due.newValues, { subscriptionDue: "2030-04-01" });
    await mutate(Update, { ownerName: "Another Owner" });
    assert.deepEqual(state.events.at(-1).metadata, { important: false, changedFields: ["ownerName"] });
    const serialized = JSON.stringify(state.events);
    for (const secret of ["private", "Another Owner", form.ownerCnic, form.ownerPhone, "11111-1111111-1",
        "example.test", "temporaryPassword", "passwordHash", "token_version"])
        assert.ok(!serialized.toLowerCase().includes(secret.toLowerCase()));
    assert.equal(history.length, 6);
    for (const calls of history) {
        assert.equal(calls[0], "BEGIN");
        if (calls !== history[0]) assert.match(calls[1], /FOR UPDATE/);
        assert.deepEqual(calls.slice(-2), ["COMMIT", "release"]);
    }
});

for (const failure of ["tenant.created", "owner", "account.created"]) {
    test("registration rolls back on " + failure + " failure", async () => {
        const { register, state, history } = fixture(failure);
        await assert.rejects(register(), /failure/);
        assert.deepEqual(state, { row: null, owner: null, events: [] });
        assert.deepEqual(history[0].slice(-2), ["ROLLBACK", "release"]);
    });
}

for (const [action, Operation, args] of [
    ["tenant.updated", Update, [{ ownerName: "Changed" }]],
    ["tenant.suspended", Suspend, ["reason"]],
    ["tenant.activated", Activate, []],
    ["tenant.subscription_payment_recorded", Payment, [payment("2030-03-01")]]
]) {
    test(action + " audit failure rolls back the mutation", async () => {
        const { register, mutate, state, history } = fixture(action);
        await register();
        if (Operation === Activate) await mutate(Suspend, "reason");
        const before = structuredClone(state);
        await assert.rejects(mutate(Operation, ...args), /audit failure/);
        assert.deepEqual(state, before);
        assert.deepEqual(history.at(-1).slice(-2), ["ROLLBACK", "release"]);
    });
}

test("competing writes validate and audit against the last committed row", async () => {
    const { register, state, mutate } = fixture();
    await register();
    await Promise.all(["standard", "enterprise"].map(packageType => mutate(Update, { packageType })));
    assert.deepEqual(state.events.at(-1).oldValues, { packageType: "STANDARD" });
    assert.equal(state.row.package_type, "ENTERPRISE");
    for (const [first, second] of [
        [() => mutate(Suspend, "first"), () => mutate(Suspend, "second")],
        [() => mutate(Activate), () => mutate(Activate)],
        [() => mutate(Payment, payment("2030-05-01")), () => mutate(Payment, payment("2030-03-01"))]
    ]) {
        const count = state.events.length;
        const [winner, stale] = await Promise.allSettled([first(), second()]);
        assert.equal(winner.status, "fulfilled");
        assert.equal(stale.reason.statusCode, 409);
        assert.equal(state.events.length, count + 1);
    }
    assert.equal(state.row.subscription_due, "2030-05-01");
});

test("controller forwards the authenticated actor for every audited operation", async () => {
    for (const [handler, dependency] of Object.entries({
        create: "createTenant", update: "updateTenant", suspend: "suspendTenant",
        activate: "activateTenant", payment: "updatePayment", delete: "deleteTenant"
    })) {
        let args;
        const controller = new TenantController({ [dependency]: { execute(...values) { args = values; } } });
        const response = { set() {}, status() { return this; }, json() {} };
        await controller[handler]({ user: actor, params: { id }, get: () => undefined, body: { userId: owner, reason: "review" } },
            response, assert.fail);
        assert.equal(args.at(handler === "payment" ? -2 : -1), actor);
    }
});

test("unrecognized legacy package text is excluded from audit values", async () => {
    const { register, state, mutate } = fixture();
    await register();
    state.row.package_type = "private@example.test";
    await mutate(Update, { packageType: "standard" });
    const event = state.events.at(-1);
    assert.deepEqual(event.oldValues, { packageType: null });
    assert.deepEqual(event.newValues, { packageType: "STANDARD" });
});

async function suspendedFixture(failure) {
    const f = fixture(failure);
    await f.register();
    await f.mutate(Suspend, "preserve this reason");
    f.state.users = ["tenant_owner", "tenant_manager", "tenant_user", "tenant_owner", "platform_admin"]
        .map((role, index) => ({
            role, id: randomUUID(), tenantId: index < 3 ? id : index === 3 ? randomUUID() : null,
            version: index, status: index === 1 ? "locked" : "active", passwordHash: "unchanged"
        }));
    f.state.obligations = [{ id: randomUUID(), outstanding: 500 }];
    return f;
}

test("only a suspended tenant may be deleted, even when financial obligations remain", async () => {
    const { remove, state, register } = fixture();
    await assert.rejects(remove(), { statusCode: 404 });
    await register();
    for (const status of ["active", "trial", "cancelled"]) {
        state.row.status = status;
        await assert.rejects(remove(), { statusCode: 409 });
    }
    assert.equal(state.events.length, 2);
    const f = await suspendedFixture();
    const before = structuredClone(f.state);
    await f.remove();
    const { deleted_at, ...preserved } = f.state.row;
    assert.ok(deleted_at);
    assert.deepEqual(preserved, before.row);
    assert.deepEqual(f.state.obligations, before.obligations);
    assert.deepEqual(f.state.users, before.users.map(user => ({
        ...user, version: user.version + Number(user.tenantId === id)
    })));
    assert.deepEqual(f.state.events.slice(0, -1), before.events);
    assert.deepEqual(f.state.events.at(-1), {
        action: "tenant.deleted", userId: actor.id, tenantId: id, branchId: null, entityId: id, entityType: "tenant",
        oldValues: { status: "suspended", deletedAt: null },
        newValues: { status: "suspended", deletedAt: deleted_at },
        metadata: { important: true, revokedAccountCount: 3 }
    });
    await assert.rejects(f.remove(), { statusCode: 404 });
});

test("deleted identifiers remain reserved, including differently cased emails", async () => {
    const { remove, state, register } = await suspendedFixture();
    await remove();
    state.row.email = form.email.toUpperCase();
    await assert.rejects(register(), { statusCode: 409, message: /email/ });
    state.row.email = "different@example.test";
    await assert.rejects(register(), { statusCode: 409, message: /CNIC/ });
});

test("operational lookups filter deleted tenants and reservation checks exclude only self", async () => {
    const calls = [];
    const db = { async query(sql, values) {
        calls.push({ sql, values });
        return { rows: [], rowCount: 0 };
    } };
    const repo = new PostgresTenantRepository(db);
    assert.equal(await repo.findById(id), null);
    assert.equal(await repo.findByEmail(form.email), null);
    assert.equal(await repo.findByCnic(form.ownerCnic), null);
    assert.deepEqual(await repo.findAll(), []);
    for (const { sql } of calls) assert.match(sql, /deleted_at IS NULL/);
    await repo.isEmailReserved(form.email, db, id);
    await repo.isCnicReserved(form.ownerCnic, db, id);
    assert.match(calls[4].sql, /lower\(trim\(email\)\)/);
    for (const { sql, values } of calls.slice(4)) {
        assert.doesNotMatch(sql, /deleted_at/);
        assert.equal(values[1], id);
    }
});

for (const failure of ["sessions", "tenant.deleted"]) {
    test("deletion fully rolls back on " + failure + " failure", async () => {
        const { remove, state, history } = await suspendedFixture(failure);
        const before = structuredClone(state);
        await assert.rejects(remove(), /failure/);
        assert.deepEqual(state, before);
        assert.deepEqual(history.at(-1).slice(-2), ["ROLLBACK", "release"]);
    });
}

test("deletion serializes with competing activation, deletion, profile and payment writes", async () => {
    const { remove, mutate, state } = await suspendedFixture();
    const results = await Promise.allSettled([remove(), remove(), mutate(Activate),
        mutate(Update, { packageType: "premium" }), mutate(Payment, payment("2031-01-01"))]);
    assert.equal(results[0].status, "fulfilled");
    for (const result of results.slice(1)) assert.equal(result.reason.statusCode, 404);
    assert.equal(state.events.filter(e => e.action === "tenant.deleted").length, 1);
    const other = await suspendedFixture();
    const [activated, rejected] = await Promise.allSettled([other.mutate(Activate), other.remove()]);
    assert.equal(activated.status, "fulfilled");
    assert.equal(rejected.reason.statusCode, 409);
    assert.equal(other.state.row.deleted_at, undefined);
});

test("tenant revocation requires an authorized actor and active transaction", async () => {
    const service = new UserService({});
    await assert.rejects(service.invalidateTenantSessions({ ...actor, accountType: "tenant_owner" }, id, {}),
        { statusCode: 403 });
    await assert.rejects(service.invalidateTenantSessions(actor, id, {}), /active transaction/);
});

test("DELETE preserves bodyless request and existing response", async () => {
    const controller = new TenantController({ deleteTenant: { execute: async (...args) => {
        assert.deepEqual(args, [id, actor]);
    } } });
    const response = { status(code) { assert.equal(code, 200); return this; }, json(body) { return body; } };
    assert.deepEqual(await controller.delete({ params: { id }, user: actor }, response, assert.fail),
        { success: true, message: "Tenant deleted successfully" });
});
