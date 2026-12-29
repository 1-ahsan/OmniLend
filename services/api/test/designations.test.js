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

test("designation integration", async t => {
    const dir = mkdtempSync(resolve(".designation-test-"));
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
        migrationsTable: "test_migrations", ignorePattern: "(016|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
    };
    await runner({ ...migration, direction: "up", ignorePattern: "(016|018|019|020|021|022|023|024|025|026|027|028|029|030|031|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
    ({ pool } = await import("../src/config/database.js"));
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID(), second = randomUUID();
    const addTenant = (id, client = pool) => client.query(
        "INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')", [id]);
    await addTenant(tenant);
    await runner({ ...migration, direction: "up" });
    await addTenant(other);
    const { organizationPolicyService: policy } = await import("../src/modules/organization-policies/index.js");
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/organization-policies/designations`;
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
    const create = (user, name, branchId, status = 201) => api(user, "", "POST", { name, branchId }, status);
    await t.test("existing and new tenant seeds and rollback", async () => {
        for (const user of [owner, outsider]) {
            const { items } = await api(user);
            assert.equal(items.length, 6);
            assert.deepEqual(items.filter(row => row.is_login_eligible).map(row => row.system_code),
                ["BRANCH_MANAGER","DATA_OPERATOR"]);
        }
        const third = randomUUID();
        await assert.rejects(new PostgresUnitOfWork(pool).execute(async client => {
            await addTenant(third, client);
            assert.equal((await policy.getApplicableDesignations(third, null, client)).length, 6);
            throw new Error("cancel");
        }), /cancel/);
        assert.equal((await policy.getApplicableDesignations(third, null)).length, 0);
    });
    const global = await create(owner, "Clerk");
    const privateRow = await create(owner, "Clerk", second);
    const local = await create(manager, "Clerk");
    await t.test("scope, actor, permissions and protected fields", async () => {
        assert.equal(local.branch_id, branch);
        assert.equal(local.is_login_eligible, false);
        assert.equal(global.branch_id, null);
        assert.equal((await api(manager, "?scope=custom")).items.length, 2);
        assert.equal((await api(unassigned, "?scope=branch")).items.length, 0);
        await create(unassigned, "Invalid", undefined, 403);
        await create(manager, "Invalid", second, 400);
        await create(outsider, "Invalid", branch, 404);
        for (const user of [operator, admin]) await api(user, "", "GET", undefined, 403);
        for (const user of [manager, outsider]) {
            await api(user, "/" + privateRow.id, "GET", undefined, 404);
            await api(user, "/" + privateRow.id, "PUT", { name: "Changed" }, 404);
        }
        await api(manager, "/" + global.id, "PUT", { name: "Changed" }, 403);
        for (const key of ["isLoginEligible", "isSystem", "tenantId", "actorUserId", "is_active"]) {
            await api(owner, "", "POST", { name: "Invalid", [key]: true }, 400);
        }
        const system = await policy.resolveSystemDesignation(tenant, "SALES_AGENT");
        await api(owner, "/" + system.id, "PUT", { name: "Changed" }, 403);
        await api(owner, "/" + system.id + "/deactivate", "PATCH", {}, 403);
        await create(owner, "Branch_MANAGER", branch, 400);
        await assert.rejects(pool.query("UPDATE employee_designations SET is_login_eligible=true WHERE id=$1",
            [local.id]), { code: "23514" });
    });
    await t.test("normalization and simultaneous duplicate creation", async () => {
        await create(owner, " cLERK ", undefined, 409);
        const results = await Promise.all(["Office Assistant", " office   ASSISTANT "].map(
            name => create(manager, name, undefined, null)));
        assert.deepEqual(results.sort(), [201,409]);
    });
    await t.test("lifecycle, scope validation, filters and atomic events", async () => {
        const path = "/" + local.id;
        await api(manager, path, "PUT", { name: "Supervisor" });
        await api(manager, path + "/deactivate", "PATCH");
        await assert.rejects(policy.validateDesignation(tenant, branch, local.id));
        assert.equal((await api(manager, "?active=false&search=super&limit=1")).items[0].id, local.id);
        await api(manager, path + "/reactivate", "PATCH");
        await assert.rejects(policy.validateDesignation(tenant, second, local.id));
        assert.equal((await policy.validateDesignation(tenant, branch, local.id)).name, "Supervisor");
        assert.equal((await pool.query("SELECT id FROM audit_logs WHERE entity_id=$1 AND actor_user_id=$2 AND branch_id=$3",
            [local.id, manager.id, branch])).rowCount, 4);
        assert.equal((await pool.query("SELECT id FROM notifications WHERE entity_id=$1 AND recipient_user_id=$2",
            [local.id, owner.id])).rowCount, 4);
    });
    await t.test("failure after notification insert rolls back all three writes", async () => {
        await pool.query(`CREATE FUNCTION reject_notice() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'simulated failure'; END $$;
            CREATE CONSTRAINT TRIGGER reject_notice AFTER INSERT ON notifications
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_notice()`);
        const counts = async () => (await pool.query(`SELECT (SELECT count(*) FROM employee_designations) AS d,
            (SELECT count(*) FROM notifications) AS n, (SELECT count(*) FROM audit_logs) AS a`)).rows;
        const before = await counts();
        await create(manager, "Rollback", undefined, 500);
        assert.deepEqual(await counts(), before);
    });
    await t.test("rollback migration 018 only", async () => {
        await runner({ ...migration, direction: "down", count: 15 });
        assert.equal((await pool.query("SELECT to_regclass('employee_designations') AS d")).rows[0].d, null);
    });
});
