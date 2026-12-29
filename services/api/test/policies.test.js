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

test("policy integration", async t => {
    const dir = mkdtempSync(resolve(".policy-test-"));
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

    process.env.NODE_ENV = "test";
    process.env.DATABASE_URL = "postgresql://postgres@localhost/postgres?host=" + encodeURIComponent(dir);
    process.env.JWT_SECRET = randomUUID();
    const migration = {
        databaseUrl: process.env.DATABASE_URL, dir: resolve("../database/migrations"),
        migrationsTable: "test_migrations", ignorePattern: "(032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
    };
    await runner({ ...migration, direction: "up" });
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
    const salaries = "/organization-policies/salary-policies";
    const limits = "/organization-policies/manager-limits";
    const designations = "/organization-policies/designations";
    const post = (path, body, status = 201) => api(owner, path, "POST", body, status);
    const update = (path, body, status = 200) => api(owner, path, "PUT", body, status);
    const assign = (employee, branchId, status) => api(owner,"/employees/"+employee+"/assign-branch","PATCH",{branchId},status);
    const employee = async user => (await pool.query("SELECT employee_id FROM users WHERE id=$1", [user.id])).rows[0].employee_id;
    const managerId = await employee(manager);
    const managerRole = await policy.resolveSystemDesignation(tenant, "BRANCH_MANAGER");
    const custom = await post(designations, { name: "Clerk" });
    const restricted = await post(designations, { name: "Clerk", branchId: second });
    const range = { minSalary: "10.01", maxSalary: "20.15" };
    const limit = maxActiveManagers => ({ maxActiveManagers });
    const managerData = () => ({ branchId: second, salary: "15.00", name: "Test",
        password: randomUUID(), email: randomUUID() + "@example.test" });

    await t.test("unconfigured salaries use the system default", async () => {
        await pool.query("UPDATE employees SET salary=2 WHERE id=$1",[managerId]);
        await update("/manager/" + managerId, { salary: "2.00" },400);
        assert.equal((await policy.validateSalary(tenant, managerRole.id, 0)).source,"system");
        assert.equal((await policy.validateSalary(tenant, custom.id, 10)).id,null);
        await api(outsider, salaries, "POST", range, 201);
    });
    await t.test("salary validation, fallback, system requirement and authorization", async () => {
        for (const minSalary of ["-1", "30", "1.001"]) await post(salaries, { ...range, minSalary }, 400);
        await post(salaries, { ...range, tenantId: other }, 400);
        const fallback = await post(salaries, range);
        assert.equal((await policy.getDefaultSalaryPolicy(tenant)).id, fallback.id);
        assert.equal((await policy.getApplicableSalaryPolicy(tenant, custom.id)).id, fallback.id);
        assert.equal((await policy.getApplicableSalaryPolicy(tenant, managerRole.id)).id, fallback.id);
        await post("/manager", {...managerData(),salary:1}, 422);
        for (const amount of ["10.00", "20.16"]) await assert.rejects(policy.validateSalary(tenant, custom.id, amount));
        for (const amount of ["10.01", "20.15"]) await policy.validateSalary(tenant, custom.id, amount);
        await post(salaries, range, 409);
        await api(manager, salaries, "POST", range, 403);
        for (const user of [admin, operator]) {
            await api(user, salaries, "GET", undefined, 403);
            await api(user, limits, "GET", undefined, 403);
        }
        const hidden = await post(salaries, { ...range, designationId: restricted.id });
        for (const user of [manager, outsider]) {
            await api(user, salaries + "/" + hidden.id, "GET", undefined, 404);
            await api(user, salaries + "/applicable/" + restricted.id, "GET", undefined, 404);
        }
        assert.equal((await api(manager, salaries)).items.length, 1);
        await api(outsider, salaries, "POST", { ...range, designationId: custom.id }, 404);
    });
    await t.test("specific, historical, future and conflicting salary versions", async () => {
        const first = await post(salaries, { ...range, designationId: custom.id, effectiveFrom: "2020-01-01" });
        const current = await update(salaries + "/" + first.id, { ...range, minSalary: 11, effectiveFrom: "2021-01-01" });
        const future = await update(salaries + "/" + current.id, { ...range, minSalary: 12, effectiveFrom: "2099-01-01" });
        const path = salaries + "/applicable/" + custom.id;
        assert.equal((await api(owner, path + "?at=2020-12-31")).id, first.id);
        assert.equal((await api(manager, path)).id, current.id);
        assert.equal((await api(owner, path + "?at=2099-01-01")).id, future.id);
        await api(manager, salaries + "/" + future.id, "GET", undefined, 404);
        assert.equal((await api(owner, salaries + "?history=true&designationId=" + custom.id)).items.length, 3);
        await post(salaries, { ...range, designationId: custom.id }, 409);
        await update(salaries + "/" + current.id, range, 409);
    });
    await t.test("manager salary preserved and flagged, changes constrained", async () => {
        await post(salaries, { ...range, designationId: managerRole.id });
        const updated = await update("/manager/" + managerId, { name: "Updated" });
        assert.equal(updated.name, "Updated");
        assert.ok(!("salary" in updated));
        const row = await api(owner, "/manager/" + managerId);
        assert.equal(row.salary, "2.00");
        assert.equal(await policy.salaryViolation(tenant, managerRole.id, row.salary), "below_minimum");
        const flags = await policy.listManagerSalaryViolations(tenant);
        assert.ok(flags.some(flag => flag.employeeId === managerId && flag.violation === "below_minimum"));
        assert.deepEqual(await policy.listManagerSalaryViolations(other), []);
        await api(owner,"/employees/"+managerId+"/salary","PATCH",{salary:"20.16",reason:"Review"},422);
        await api(owner,"/employees/"+managerId+"/salary","PATCH",{salary:"10.01",reason:"Review"});
        await post("/manager", { ...managerData(), salary: 0 }, 422);
    });
    const cap = await post(limits, limit(1));
    const override = await post(limits, { ...limit(2), branchId: second });
    const removal = limits + "/" + override.id + "/override";
    await t.test("branch overrides, active counts, creation and activation", async () => {
        await post(limits, limit(0), 400);
        await post(limits, { ...limit(1), effectiveFrom: "2099-01-01" }, 400);
        assert.equal((await api(manager, limits + "/applicable/" + branch)).id, cap.id);
        await api(manager, limits + "/applicable/" + second, "GET", undefined, 403);
        await api(unassigned, limits, "GET", undefined, 403);
        await api(outsider, limits + "/applicable/" + branch, "GET", undefined, 404);
        assert.equal((await policy.getApplicableManagerLimit(tenant, second)).max_active_managers, 2);
        const localOverride = await post(limits, { ...limit(3), branchId: branch });
        const visible = await api(manager, limits);
        assert.deepEqual(visible.items.map(row => row.id), [localOverride.id]);
        await api(owner, limits + "/" + localOverride.id + "/override", "DELETE");
        const a = await post("/manager", managerData());
        const b = await post("/manager", managerData());
        await post("/manager", managerData(), 409);
        await update(limits + "/" + override.id, limit(1), 409);
        await api(owner, removal, "DELETE", undefined, 409);
        await api(owner, "/manager/" + a.id + "/deactivate", "PATCH", {});
        assert.equal((await api(owner, removal, "DELETE")).id, cap.id);
        await api(owner, "/manager/" + a.id + "/reactivate", "PATCH", {}, 409);
        await api(owner, "/manager/" + b.id + "/deactivate", "PATCH", {});
    });
    await t.test("competing assignments and tenant-wide reduction serialize", async () => {
        const first = await employee(unassigned);
        const next = await employee(await account(tenant, "tenant_manager", "MANAGER", null));
        const results = await Promise.all([first,next].map(e => assign(e, second, null)));
        assert.deepEqual([...results].sort(), [200,409]);
        const raised = await update(limits + "/" + cap.id, limit(2));
        const loser = results[0] === 409 ? first : next;
        const race = await Promise.all([assign(loser, second, null), update(limits + "/" + raised.id, limit(1), null)]);
        assert.deepEqual(race.sort(), [200,409]);
        const current = await policy.getApplicableManagerLimit(tenant, second);
        const active = await pool.query("SELECT id FROM employees WHERE branch_id=$1 AND employment_status='active' AND role='manager'", [second]);
        assert.equal(active.rowCount, current.max_active_managers);
        assert.ok((await api(owner, limits + "?history=true")).items.length >= 3);
    });
    await t.test("audit, notifications and atomic rollback", async () => {
        const counts = async () => (await pool.query(`SELECT
            (SELECT count(*)::int FROM salary_policies) AS policies,
            (SELECT count(*)::int FROM audit_logs WHERE metadata->>'important'='true' AND actor_user_id=$1) AS audits,
            (SELECT count(*)::int FROM notifications WHERE recipient_user_id=$2) AS notices`, [owner.id,manager.id])).rows[0];
        const before = await counts();
        assert.ok(before.audits > 0 && before.notices > 0);
        await pool.query(`CREATE FUNCTION fail_notice() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'rollback test'; END $$;
            CREATE CONSTRAINT TRIGGER fail_notice AFTER INSERT ON notifications
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_notice()`);
        const prior = await policy.getDefaultSalaryPolicy(tenant);
        await update(salaries + "/" + prior.id, range, 500);
        assert.deepEqual(await counts(), before);
        assert.equal((await policy.getDefaultSalaryPolicy(tenant)).id, prior.id);
    });
    await t.test("upgrade a database with 031 already applied before 028–030", async () => {
        await runner({ ...migration, direction: "down", count: 4 });
        const legacy = { ...migration, ignorePattern: "(028|029|030|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" };
        await runner({ ...legacy, direction: "up" });
        await assert.rejects(runner({ ...migration, direction: "up" }),
            /Not run migration 028_salary_defaults is preceding already run migration 031_restore_owner_branch_create/);

        // 031 has a no-op down. Remove only its runner entry before replaying in order.
        await runner({ ...legacy, direction: "down", count: 1 });
        const grants = await pool.query(`SELECT 1 FROM role_permissions rp
            JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id
            WHERE r.name='OWNER' AND p.code='branch:create'`);
        assert.equal(grants.rowCount, 1);
        await runner({ ...migration, direction: "up" });
        assert.deepEqual(await runner({ ...migration, direction: "up" }), []);
        const history = await pool.query("SELECT name FROM test_migrations ORDER BY run_on, id");
        assert.deepEqual(history.rows.slice(-4).map(row => row.name), [
            "028_salary_defaults", "029_manager_limit_defaults", "030_attendance_defaults",
            "031_restore_owner_branch_create"
        ]);
    });
    await t.test("028 backfills only linked history and restores immutable records", async () => {
        await runner({ ...migration, direction:"down", count:4 });
        await pool.query(`INSERT INTO employee_salary_history(tenant_id,employee_id,new_salary,reason)
            VALUES ($1,$2,2,'migration_baseline')`,[tenant,managerId]);
        await pool.query(`WITH inserted AS (
            INSERT INTO attendance_policies(tenant_id,created_by,timezone,office_start,office_end,grace_minutes,effective_from)
            VALUES ($1,$2,'Asia/Karachi','09:00','17:00',10,current_date) RETURNING tenant_id,id
        ) INSERT INTO attendance_policy_working_days(tenant_id,attendance_policy_id,day_of_week)
          SELECT tenant_id,id,1 FROM inserted`, [tenant,owner.id]);
        const snapshot = async () => (await pool.query(`SELECT
            (SELECT jsonb_agg(to_jsonb(p)-ARRAY['reset_mode','cancelled_at','original_effective_to'] ORDER BY id)
             FROM salary_policies p) salaries,
            (SELECT jsonb_agg(to_jsonb(p)-ARRAY['reset_mode','cancelled_at','original_effective_to'] ORDER BY id)
             FROM manager_limit_policies p) limits,
            (SELECT jsonb_agg(to_jsonb(p)-ARRAY['reset_mode','cancelled_at','original_effective_to'] ORDER BY id)
             FROM attendance_policies p) attendance,
            (SELECT jsonb_agg(to_jsonb(h)-'policy_source' ORDER BY id) FROM employee_salary_history h) history`)).rows[0];
        const before = await snapshot();
        for (const records of Object.values(before)) assert.ok(records.length);
        await runner({ ...migration, direction:"up" });
        assert.deepEqual(await snapshot(), before);
        const {rows} = await pool.query(`SELECT h.policy_source,h.salary_policy_id,p.designation_id
            FROM employee_salary_history h LEFT JOIN salary_policies p
            ON p.tenant_id=h.tenant_id AND p.id=h.salary_policy_id`);
        assert.ok(rows.some(h=>h.salary_policy_id));
        assert.ok(rows.some(h=>!h.salary_policy_id));
        for (const h of rows) assert.equal(h.policy_source,
            h.salary_policy_id ? (h.designation_id ? "designation" : "tenant") : null);
        await assert.rejects(pool.query("UPDATE employee_salary_history SET reason='rewrite'"),{code:"23514"});
    });
    await t.test("upgraded schema rejects foreign salary references and overlapping ranges", async () => {
        await assert.rejects(pool.query(`INSERT INTO employee_salary_history
            (tenant_id,employee_id,new_salary,reason,salary_policy_id,policy_source)
            SELECT $1,$2,2,'migration_baseline',id,'tenant' FROM salary_policies WHERE tenant_id=$3 LIMIT 1`,
            [tenant, managerId, other]), { code: "23503" });
        await assert.rejects(pool.query(`INSERT INTO salary_policies
            (tenant_id,created_by,designation_id,effective_from,min_salary,max_salary,effective_to)
            SELECT tenant_id,created_by,designation_id,effective_from,min_salary,max_salary,effective_to
            FROM salary_policies LIMIT 1`), { code: "23P01" });
    });
    await t.test("028–030 refuse to discard reset history", async () => {
        for (const [migrationName, table] of [
            ["028_salary_defaults", "salary_policies"],
            ["029_manager_limit_defaults", "manager_limit_policies"],
            ["030_attendance_defaults", "attendance_policies"]
        ]) {
            const { down } = await import("../../database/migrations/" + migrationName + ".js");
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                const result = await client.query(`UPDATE ${table} SET reset_mode='preserve',
                    effective_to=effective_from + interval '1 day' WHERE effective_to IS NULL`);
                assert.ok(result.rowCount);
                await assert.rejects(down({ sql: statement => client.query(statement) }), /Cannot (roll back|discard)/);
            } finally {
                await client.query("ROLLBACK");
                client.release();
            }
        }
    });
    await t.test("both policy migrations roll back", async () => {
        await runner({ ...migration, direction: "down", count: 13 });
        const result = await pool.query("SELECT to_regclass('salary_policies') AS salary, to_regclass('manager_limit_policies') AS limits");
        assert.deepEqual(result.rows[0], { salary: null, limits: null });
    });
});
