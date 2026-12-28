import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import Create from "../src/modules/organization-management/tenant/application/usecases/CreateTenant.js";
import Update from "../src/modules/organization-management/tenant/application/usecases/UpdateTenant.js";
import Search from "../src/modules/organization-management/tenant/application/usecases/SearchTenantById.js";
import Email from "../src/modules/organization-management/tenant/application/usecases/SearchTenantByEmail.js";
import Cnic from "../src/modules/organization-management/tenant/application/usecases/SearchTenantByCnic.js";
import List from "../src/modules/organization-management/tenant/application/usecases/GetAllTenant.js";
import Suspend from "../src/modules/organization-management/tenant/application/usecases/SuspendTenant.js";
import Activate from "../src/modules/organization-management/tenant/application/usecases/ActivateTenant.js";
import Payment from "../src/modules/organization-management/tenant/application/usecases/UpdateTenantPayment.js";
import { TenantController } from "../src/modules/organization-management/tenant/presentation/controllers/TenantController.js";
import { PostgresTenantRepository } from "../src/modules/organization-management/tenant/infrastructure/repositories/PostgresTenantRepository.js";

const id = randomUUID();
const form = { businessName: "Shop", ownerName: "Owner", ownerPhone: "03000000000",
    email: "test@example.test", ownerCnic: "00000-0000000-0", headOfficeAddress: "City",
    packageType: "BASIC", subscriptionDue: "2030-01-01" };
const row = { ...form, id, status: "active" };
const repo = {
    isEmailReserved: async () => false, isCnicReserved: async () => false,
    findById: async () => row, findByEmail: async () => null, findByCnic: async () => null,
    create: async value => ({ ...value, id }), update: async (_, value) => value
};
const unitOfWork = { execute: fn => fn({}) };
const audit = { record: async () => {} };
const authorization = { authorizePlatformWrite: async () => true };
function mutation(Operation, repository) {
    return new Operation({ ...repository, lockForMutation: repository.findById }, unitOfWork, audit, authorization);
}
function create(data, repository = repo) {
    return new Create(repository, unitOfWork, { createUser: async () => ({}) }, audit, authorization)
        .execute(data, { accountType: "platform_admin" });
}
const fails = (operation, statusCode) => assert.rejects(operation, { statusCode });

test("creation always persists active and normalizes all configured packages", async () => {
    assert.equal((await create(form)).status, "active");
    for (const packageType of ["basic", "Standard", "PREMIUM", " enterprise "]) {
        const value = await create({ ...form, packageType, status: "ACTIVE" });
        assert.equal(value.status, "active");
        assert.equal(value.packageType, packageType.trim().toUpperCase());
    }
    for (const status of ["trial", "suspended", "inactive", "cancelled", "", false, null])
        await fails(create({ ...form, status }), 400);
});

test("malformed payloads, invalid dates, unknown packages and fields fail validation", async () => {
    for (const data of [null, [], 1, {}, "body"]) {
        await fails(create(data), 400);
        await fails(mutation(Update, repo).execute(id, data), 400);
    }
    for (const key of Object.keys(form)) await fails(create({ ...form, [key]: {} }), 400);
    for (const bad of [{ addonModules: [1] }, { packageType: "constructor" }, { packageType: "gold" },
        { subscriptionDue: "2030-02-30" }, { ownerPhone: 3000000000 }, { deletedAt: "now" }])
        await fails(create({ ...form, ...bad }), 400);
});

test("profile-only updates support full admin form echoes and partial profiles", async () => {
    const update = mutation(Update, repo);
    const { subscriptionDue, ...profile } = form;
    assert.deepEqual(await update.execute(id, { ...form, addonModules: [] }), { ...profile, addonModules: [] });
    assert.deepEqual(await update.execute(id, { packageType: "enterprise" }), { packageType: "ENTERPRISE" });
    const due = new Date(2030, 0, 1);
    const legacy = mutation(Update, { ...repo, findById: async () => ({ subscriptionDue: due }) });
    assert.deepEqual(await legacy.execute(id, { ...form, subscriptionDue: due.toISOString().slice(0, 10) }), profile);
    for (const fields of [{ status: "active" }, { suspendedAt: null }, { subscriptionDue: "2031-01-01" },
        { amount: 10 }, { id }, { ownerName: false }, { addonModules: [null] }])
        await fails(update.execute(id, { ...form, ...fields }), 400);
    await fails(update.execute(id, { subscriptionDue }), 400);
});

test("duplicate email and CNIC conflict on create and update", async () => {
    for (const method of ["isEmailReserved", "isCnicReserved"]) {
        const duplicate = { ...repo, [method]: async () => true };
        await fails(create(form, duplicate), 409);
        await fails(mutation(Update, duplicate).execute(id, { email: "other@example.test", ownerCnic: "11111-1111111-1" }), 409);
    }
    await fails(mutation(Update, { ...repo, update: async () => null }).execute(id, form), 404);
});

test("async searches distinguish missing records from an empty list", async () => {
    const missing = { ...repo, findById: async () => null };
    for (const Operation of [Search, Update, Suspend, Activate, Payment])
        await fails(mutation(Operation, missing).execute(id, "reason"), 404);
    await fails(new Email(repo).execute(form.email), 404);
    await fails(new Cnic(repo).execute(form.ownerCnic), 404);
    await fails(new Search(repo).execute("bad-id"), 400);
    assert.deepEqual(await new List({ findAll: async () => [] }).execute(), []);
});

test("internal email handler gets the wired dependency and preserves response shape", async () => {
    const base = new URL("../src/modules/organization-management/tenant/", import.meta.url);
    assert.match(readFileSync(new URL("index.js", base), "utf8"), /searchByEmail:\s*searchTenantByEmail/);
    const controller = new TenantController({ searchByEmail: new Email({ findByEmail: async () => row }) });
    const res = { status(code) { assert.equal(code, 200); return this; }, json: value => value };
    const result = await controller.searchByEmail({ query: { email: form.email } }, res, assert.fail);
    assert.equal(result.success, true);
    assert.equal(result.data, row);
});

test("suspension metadata maps to camel case with null defaults", async () => {
    const timestamp = new Date();
    for (const suspended of [true, false]) {
        const record = suspended ? { suspension_reason: "review", suspended_at: timestamp } : {};
        const repository = new PostgresTenantRepository({ query: async () => ({ rows: [{ ...record, package_type: "basic" }] }) });
        const tenant = await repository.findById(id);
        assert.equal(tenant.packageType, "BASIC");
        assert.equal(tenant.suspensionReason, suspended ? "review" : null);
        assert.equal(tenant.suspendedAt, suspended ? timestamp : null);
    }
});

test("invalid lifecycle inputs and rejected transitions have client errors", async () => {
    await fails(mutation(Suspend, repo).execute(id, {}), 400);
    await fails(mutation(Activate, repo).execute(id), 409);
    const suspended = { ...repo, findById: async () => ({ status: "suspended" }) };
    await fails(mutation(Suspend, suspended).execute(id, "reason"), 409);
    await fails(mutation(Suspend, { ...repo, suspend: async () => null }).execute(id, "reason"), 409);
    await fails(mutation(Activate, { ...suspended, activate: async () => null }).execute(id), 409);
});

test("payment dates and amounts are type checked and stale dates conflict", async () => {
    const payment = mutation(Payment, { findById: async () => ({ subscriptionDue: new Date(2030, 0, 1) }),
        updatePayment: async (_, data) => data, insertPayment: async () => randomUUID() });
    const data = { amount: 10, paymentDate: "2030-01-01", newDueDate: "2030-02-01" };
    for (const bad of [null, { ...data, amount: "10.001" }, { ...data, paymentDate: [] }, { ...data, newDueDate: "bad" }])
        await fails(payment.execute(id, bad), 400);
    await fails(payment.execute(id, { ...data, newDueDate: data.paymentDate }), 409);
    assert.equal(await payment.execute(id, data, { id: randomUUID() }), data);
});

test("controller forwards unexpected failures to the central sanitized 500 handler", async () => {
    const failure = new Error("internal failure");
    const controller = new TenantController({ getTenantById: new Search({ findById: async () => { throw failure; } }) });
    let error;
    await controller.getById({ params: { id } }, {}, value => { error = value; });
    assert.equal(error, failure);
    assert.equal(error.statusCode, undefined);
});
