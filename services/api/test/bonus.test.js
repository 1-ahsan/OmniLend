import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

test("bonus integration", async t => {
    const dir = mkdtempSync(resolve(".bonus-test-"));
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
        migrationsTable: "test_migrations", ignorePattern: "(016|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|076|077)_.*", log: () => {}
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
    const unassigned = await account(tenant, "tenant_manager", "MANAGER", null);
    const admin = await account(null, "platform_admin", "SUPER_ADMIN");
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
    const global = await createDesignation(null);
    const foreign = await policy.resolveSystemDesignation(other, "SALES_AGENT");
    const otherManager = await account(tenant, "tenant_manager", "MANAGER", second);
    const balances = async () => (await pool.query("SELECT id,salary,bonus FROM employees ORDER BY id")).rows;
    const before = await balances();
    const fixed = { name: "Sale reward", bonusType: "SALES", calculationType: "FIXED_AMOUNT",
        fixedAmount: "18.35", minimumQualifyingAmount: "100.00",
        designationIds: [system.id,local.id,remote.id], effectiveFrom: today };
    const percent = { name: "Recovery", bonusType: "RECOVERY", calculationType: "PERCENTAGE",
        percentage: "12.5000", designationIds: [local.id], effectiveFrom: today };
    const post = (data, status = 201) => api(owner, path, "POST", data, status);
    const get = (user, suffix, status = 200) => api(user, path + suffix, "GET", undefined, status);

    await t.test("invalid values, backdating, tenant and database constraints", async () => {
        for (const invalid of [{ fixedAmount: 0 }, { fixedAmount: -1 }, { fixedAmount: "1.111" },
            { percentage: 2 }, { minimumQualifyingAmount: -1 }, { bonusType: "SCRIPT" },
            { designationIds: [] }, { designationIds: [system.id, system.id] }, { tenantId: other },
            { effectiveTo: today }]) await post({ ...fixed, ...invalid }, 400);
        for (const percentage of [0, -1, "100.0001", "0.00001"]) await post({ ...percent, percentage }, 400);
        await post({ ...fixed, effectiveFrom: day(-1) }, 409);
        await post({ ...fixed, designationIds: [foreign.id] }, 404);
        await assert.rejects(pool.query(`INSERT INTO bonus_policies
            (tenant_id,created_by,name,bonus_type,calculation_type,fixed_amount,effective_from)
            VALUES ($1,$2,'Empty','OTHER','FIXED_AMOUNT',1,current_date)`, [tenant,owner.id]), { code: "23514" });
    });

    const a = await post(fixed);
    const b = await post(percent);
    await t.test("individual policies, threshold and half-up cents", async () => {
        const compute = (row, amount) => policy.calculateBonusAmount(row, amount);
        assert.equal(compute(a, "99.99"), "0.00");
        assert.equal(compute(a, "100.00"), "18.35");
        assert.equal(compute(b, "0.04"), "0.01");
        assert.equal(compute(b, "0.03"), "0.00");
        assert.equal(compute(b, "9999999999.99"), "1250000000.00");
        assert.equal((await policy.getApplicableBonusPolicies(tenant, local.id)).length, 2);
        assert.equal((await get(owner, "/applicable/" + local.id)).length, 2);
        assert.equal((await get(owner, "?bonusType=SALES&limit=1")).items[0].id, a.id);
        assert.equal((await get(owner, "?designationId=" + remote.id)).items.length, 1);
    });
    await t.test("tenant and branch visibility, manager notification audience and permissions", async () => {
        assert.deepEqual((await get(manager, "/" + a.id)).designation_ids.sort(), [system.id,local.id].sort());
        assert.deepEqual((await get(unassigned, "/" + a.id)).designation_ids, [system.id]);
        assert.equal((await get(manager, "/applicable/" + system.id))[0].designation_ids.includes(remote.id), false);
        await get(manager, "/applicable/" + remote.id, 404);
        await get(manager, "?designationId=" + remote.id, 404);
        await get(manager, "?history=true", 403);
        await get(otherManager, "/" + b.id, 404);
        await get(outsider, "/" + a.id, 404);
        for (const user of [admin,operator]) await get(user, "", 403);
        await api(manager, path, "POST", fixed, 403);
        await api(manager, path + "/" + a.id, "PUT", fixed, 403);
        await api(manager, path + "/" + b.id + "/discontinue", "PATCH", {}, 403);
        const notices = await pool.query("SELECT recipient_user_id FROM notifications WHERE entity_id=$1", [b.id]);
        assert.deepEqual(notices.rows, [{ recipient_user_id: manager.id }]);
        await api(outsider, path, "POST", { ...fixed, designationIds: [foreign.id] }, 201);
    });
    await t.test("concurrent updates, overlap exclusion and historical associations", async () => {
        const put = () => api(owner, path + "/" + a.id, "PUT",
            { ...percent, designationIds: [global.id], effectiveFrom: day(2) }, null);
        assert.deepEqual((await Promise.all([put(),put()])).sort(), [200,409]);
        const history = await get(owner, "?history=true&policyKey=" + a.policy_key);
        assert.equal(history.items.length, 2);
        const [future, old] = history.items;
        assert.equal(old.effective_to, day(2));
        assert.equal(old.fixed_amount, "18.35");
        assert.deepEqual(old.designation_ids, a.designation_ids);
        assert.deepEqual(future.designation_ids, [global.id]);
        await get(manager, "/" + future.id, 404);
        assert.equal((await get(owner, "/applicable/" + system.id + "?at=" + day(2))).length, 0);
        assert.equal((await get(owner, "/applicable/" + global.id + "?at=" + day(2)))[0].id, future.id);
        await assert.rejects(pool.query(`INSERT INTO bonus_policies
            (tenant_id,policy_key,created_by,name,bonus_type,calculation_type,fixed_amount,effective_from)
            VALUES ($1,$2,$3,'Overlap','SALES','FIXED_AMOUNT',1,$4)`, [tenant,a.policy_key,owner.id,today]),
            { code: "23P01" });
        await assert.rejects(pool.query("UPDATE bonus_policies SET fixed_amount=2 WHERE id=$1",[a.id]), { code: "23514" });
        await assert.rejects(pool.query(`INSERT INTO bonus_policy_designations
            (tenant_id,bonus_policy_id,designation_id) VALUES ($1,$2,$3)`, [tenant,a.id,global.id]),
            { code: "23514" });
        await assert.rejects(pool.query("DELETE FROM bonus_policy_designations WHERE bonus_policy_id=$1",[a.id]),
            { code: "23514" });
    });
    await t.test("inactive designations, discontinuation and exact exclusive boundary", async () => {
        await api(owner, designations + "/" + local.id + "/deactivate", "PATCH", {});
        await post(percent, 409);
        await api(owner, path + "/" + b.id, "PUT", { ...percent, effectiveFrom: day(1) }, 409);
        const stop = path + "/" + b.id + "/discontinue";
        await api(owner, stop, "PATCH", { effectiveTo: today }, 409);
        const row = await api(owner, stop, "PATCH", { effectiveTo: day(1) });
        assert.equal(row.discontinued_by, owner.id);
        assert.equal((await get(owner, "/applicable/" + local.id + "?at=" + day(1))).length, 1);
        assert.equal((await get(owner, "/applicable/" + local.id + "?at=" + today)).length, 2);
        assert.equal((await get(owner, "?active=false")).items.length, 1);
        await api(owner, stop, "PATCH", {}, 409);
    });
    await t.test("finite version can be renewed on its exclusive end date", async () => {
        const data = { ...fixed, designationIds: [foreign.id], effectiveTo: day(5), bonusType: "TARGET_ACHIEVEMENT" };
        const prior = await api(outsider, path, "POST", data, 201);
        const next = await api(outsider, path + "/" + prior.id, "PUT",
            { ...data, effectiveFrom: day(5), effectiveTo: day(10) });
        assert.equal(next.policy_key, prior.policy_key);
        assert.equal(next.effective_from, prior.effective_to);
        assert.equal((await get(outsider, "?policyKey=" + prior.policy_key + "&at=" + day(5))).items[0].id, next.id);
    });
    await t.test("atomic events and employee amounts unchanged", async () => {
        const counts = async () => (await pool.query(`SELECT
            (SELECT count(*)::int FROM bonus_policies WHERE tenant_id=$1) AS policies,
            (SELECT count(*)::int FROM audit_logs WHERE tenant_id=$1 AND entity_type='bonus-policy'
                AND actor_user_id=$2 AND metadata->>'important'='true') AS audits,
            (SELECT count(*)::int FROM notifications WHERE tenant_id=$1 AND entity_type='bonus-policy') AS notices`,
            [tenant,owner.id])).rows[0];
        const snapshot = await counts();
        assert.equal(snapshot.audits, 4);
        assert.ok(snapshot.notices > 0);
        await pool.query(`CREATE FUNCTION reject_bonus() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'rollback test'; END $$;
            CREATE CONSTRAINT TRIGGER reject_bonus AFTER INSERT ON notifications
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_bonus()`);
        await post({ ...fixed, designationIds: [system.id] }, 500);
        assert.deepEqual(await counts(), snapshot);
        assert.deepEqual(await balances(), before);
    });
    await t.test("rollback 023", async () => {
        await runner({ ...migration, direction: "down", count: 11 });
        assert.deepEqual((await pool.query(`SELECT to_regclass('bonus_policies') AS p,
            to_regclass('bonus_policy_designations') AS d`)).rows[0], { p: null, d: null });
    });
});
