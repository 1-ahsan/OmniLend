import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("bonus defaults", async t => {
    const dir = mkdtempSync(resolve(".bonus-defaults-"));
    const cluster = dir + "/pg";
    execFileSync("initdb", ["-D", cluster, "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
    execFileSync("pg_ctl", ["-D", cluster, "-l", dir + "/log", "-o",
        `-k '${dir}' -c listen_addresses=''`, "-w", "start"]);
    let server, pool;
    t.after(async () => {
        if (server) server.close();
        await pool?.end();
        execFileSync("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
        rmSync(dir, { recursive: true });
    });

    process.env.DATABASE_URL = "postgresql://postgres@localhost/postgres?host=" + encodeURIComponent(dir);
    process.env.JWT_SECRET = randomUUID();
    const migration = {
        databaseUrl: process.env.DATABASE_URL, dir: resolve("../database/migrations"),
        migrationsTable: "test_migrations", ignorePattern: "016_.*", log: () => {}
    };

    ({ pool } = await import("../src/config/database.js"));
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID(), second = randomUUID();
    const addTenant = (id, client = pool) => client.query(
        "INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')", [id]);
    await runner({ ...migration, direction: "up" });
    await addTenant(tenant);
    await addTenant(other);
    const { organizationPolicyService: policy } = await import("../src/modules/organization-policies/index.js");
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    await pool.query(`INSERT INTO branches(id,tenant_id,branch_name,code)
        VALUES ($1,$3,'First','A'), ($2,$3,'Second','B')`, [branch, second, tenant]);

    async function account(tenantId, accountType, role, branchId) {
        const id = randomUUID();
        const employee = ["MANAGER", "DATA_OPERATOR"].includes(role) ? randomUUID() : null;
        if (employee) await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id)
            SELECT $1,$2,$3,'Staff',$4::varchar,d.id FROM employee_designations d
            WHERE d.tenant_id=$2 AND d.system_code=CASE WHEN $4::varchar='manager'
                THEN 'BRANCH_MANAGER' ELSE 'DATA_OPERATOR' END`, [employee, tenantId, branchId, role === "MANAGER" ? "manager" : "operator"]);
        await pool.query(`INSERT INTO users(id,tenant_id,email,password_hash,account_type,role_id,employee_id)
            SELECT $1,$2,$3,'unused',$4,id,$6 FROM roles WHERE name = $5`,
            [id,tenantId,id + "@example.test",accountType,role,employee]);
        return { id, tenantId, accountType, token_version: 0, purpose: "access" };
    }
    const owner = await account(tenant, "tenant_owner", "OWNER");
    const outsider = await account(other, "tenant_owner", "OWNER");
    const manager = await account(tenant, "tenant_manager", "MANAGER", branch);
    const operator = await account(tenant, "tenant_user", "DATA_OPERATOR", branch);
    async function api(user, path = "", method = "GET", body, status = 200) {
        const response = await fetch(base + path, { method, body: JSON.stringify(body),
            headers: { Authorization: "Bearer " + new TokenService().generateAccessToken(user),
                "Content-Type": "application/json" } });
        const result = await response.json();
        if (status === null) return response.status;
        assert.equal(response.status, status, JSON.stringify(result));
        return result.data;
    }
    const path = "/organization-policies/bonus-policies";
    const designations = "/organization-policies/designations";
    const today = await policy.getTenantBusinessDate(tenant);
    const day = n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
    const system = await policy.resolveSystemDesignation(tenant, "SALES_AGENT");
    const createDesignation = branchId => api(owner, designations, "POST", { name: "Clerk", branchId }, 201);
    const local = await createDesignation(branch);
    const remote = await createDesignation(second);
    const balances = async () => (await pool.query("SELECT id,salary,bonus FROM employees ORDER BY id")).rows;
    const before = await balances();
    const fixed = { name: "Sale reward", bonusType: "SALES", calculationType: "FIXED_AMOUNT",
        fixedAmount: "18.35", minimumQualifyingAmount: "100.00",
        designationIds: [system.id,local.id,remote.id], effectiveFrom: today };
    const percent = { name: "Recovery", bonusType: "RECOVERY", calculationType: "PERCENTAGE",
        percentage: "12.5000", designationIds: [local.id], effectiveFrom: today };
    const post = (data, status = 201) => api(owner, path, "POST", data, status);
    const get = (user, suffix, status = 200) => api(user, path + suffix, "GET", undefined, status);

    const effective = (at = today) => get(owner, "/effective?designationId=" + local.id + "&at=" + at);
    const reset = (row, scheduled, status = 200, actor = owner) =>
        api(actor, path + "/" + row.id + "/reset", "PATCH", { scheduled, reason: "Review" }, status);
    const schedule = (row, n) => api(owner, path + "/" + row.id, "PUT",
        { ...fixed, effectiveFrom: day(n) });
    const empty = { source: "system", configured: false, policies: [] };
    await t.test("default, validation and visibility", async () => {
        assert.deepEqual(await effective(), empty);
        assert.deepEqual(await get(manager, "/effective?designationId=" + local.id), empty);
        await get(manager, "/effective?designationId=" + remote.id, 404);
        await get(operator, "/effective?designationId=" + local.id, 403);
        await get(outsider, "/effective?designationId=" + local.id, 404);
        await get(owner, "/effective", 400);
    });
    const a = await post(fixed);
    const b = await post(percent);
    const next = await schedule(a, 3);
    const last = await schedule(next, 6);
    await t.test("multiple policies and reset with preserved schedule", async () => {
        const result = await effective();
        assert.equal(result.source, "designation");
        assert.equal(result.configured, true);
        assert.deepEqual(result.policies, await get(owner, "/applicable/" + local.id));
        assert.equal(result.policies.length, 2);
        await reset(a, "cancel", 403, manager);
        await reset(a, "cancel", 404, outsider);
        await reset(a, "unknown", 400);
        const change = await reset(a);
        assert.equal(change.effectiveDate, day(1));
        assert.equal(change.changed, true);
        assert.equal((await effective()).policies.length, 2);
        assert.deepEqual((await effective(day(1))).policies.map(p => p.id), [b.id]);
        assert.equal((await effective(day(3))).policies[0].id, next.id);
        assert.equal((await effective(day(6))).policies[0].id, last.id);
        assert.deepEqual(await effective(day(-1)), empty);
    });
    await t.test("concurrent cancellation preserves history and emits one event per change", async () => {
        const results = await Promise.all([reset(a, "cancel"), reset(a, "cancel")]);
        assert.deepEqual(results.map(r => r.changed).sort(), [false,true]);
        assert.deepEqual(results.flatMap(r => r.cancelledPolicyIds), [last.id,next.id]);
        assert.deepEqual((await effective(day(7))).policies.map(p => p.id), [b.id]);
        const history = await get(owner, "?history=true&policyKey=" + a.policy_key);
        assert.equal(history.items.length, 3);
        assert.equal(history.items.filter(p => p.effective_to === p.effective_from).length, 2);
        assert.equal((await pool.query("SELECT FROM audit_logs WHERE action='bonus-policy.reset' AND metadata->>'reason'='Review'")).rowCount, 3);
        assert.equal((await pool.query("SELECT FROM notifications WHERE recipient_user_id=$1 AND type='bonus-policy.reset'", [owner.id])).rowCount, 3);
        assert.deepEqual(await balances(), before);
    });
    await t.test("notification failure rolls back reset and audit", async () => {
        await pool.query(`CREATE FUNCTION reject_reset() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'rollback'; END $$;
            CREATE TRIGGER reject_reset BEFORE INSERT ON notifications
            FOR EACH ROW EXECUTE FUNCTION reject_reset()`);
        await reset(b, "preserve", 500);
        await pool.query("DROP TRIGGER reject_reset ON notifications");
        assert.equal((await get(owner, "/" + b.id)).effective_to, null);
        assert.equal((await pool.query("SELECT FROM audit_logs WHERE entity_id=$1 AND action='bonus-policy.reset'", [b.id])).rowCount, 0);
        await reset(b);
        assert.deepEqual(await effective(day(1)), empty);
    });
    await t.test("reconfigure and respect immutable discontinuation", async () => {
        const row = await post(fixed);
        await api(owner, path + "/" + row.id + "/discontinue", "PATCH", { effectiveTo: day(4) });
        await reset(row, "cancel", 409);
        assert.equal((await effective(day(2))).policies[0].id, row.id);
        assert.deepEqual(await effective(day(4)), empty);
    });
});
