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

test("calendar integration", async t => {
    const dir = mkdtempSync(resolve(".calendar-test-"));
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
    await runner({ ...migration, direction: "up", ignorePattern: "(016|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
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
    const attendance = "/organization-policies/attendance-policies";
    const holidays = "/organization-policies/holidays";
    const salaries = "/organization-policies/salary-policies";
    const today = await policy.getTenantBusinessDate(tenant);
    const body = { effectiveFrom: today, workingDays: [1,2,3,4,5], officeStart: "09:00",
        officeEnd: "17:00", graceMinutes: 15 };
    const next = { ...body, effectiveFrom: "2090-01-01", timezone: "America/New_York",
        officeStart: "08:30", workingDays: [1,2,3,4,5,6,7] };
    const post = (path, data, status = 201) => api(owner, path, "POST", data, status);
    const pay = { minSalary: "12.50", maxSalary: "35.00" };
    await t.test("missing policy, timezone fallback, invalid inputs and missing weekdays", async () => {
        assert.equal(await policy.getTenantTimezone(tenant), "Asia/Karachi");
        assert.equal((await api(owner, attendance + "/current")).source,"system");
        assert.equal((await policy.getBusinessDaySchedule(tenant,today)).schedule_enforced,false);
        for (const invalid of [{ officeEnd: "08:00" }, { officeStart: "24:00" }, { graceMinutes: -1 },
            { graceMinutes: 480 }, { graceMinutes: 1.5 }, { workingDays: [1,1] }, { workingDays: [] },
            { workingDays: [0] }, { timezone: "Invalid/Zone" }, { tenantId: other }, { effectiveFrom: "2026-02-30" }]) {
            await post(attendance, { ...body, ...invalid }, 400);
        }
        await post(attendance, { ...body, effectiveFrom: "2000-01-01" }, 409);
        await assert.rejects(pool.query(`INSERT INTO attendance_policies
            (tenant_id,created_by,office_start,office_end,grace_minutes,effective_from)
            VALUES ($1,$2,'09:00','17:00',0,current_date)`, [tenant, owner.id]), { code: "23514" });
    });
    const salary = await post(salaries, { ...pay, effectiveFrom: "2020-01-01" });
    const current = await post(attendance, body);
    await t.test("concurrent publication, boundaries, historical and operational reads", async () => {
        const put = () => api(owner, attendance + "/" + current.id, "PUT", next, null);
        assert.deepEqual((await Promise.all([put(), put()])).sort(), [200,409]);
        await post(attendance, next, 409);
        const history = await api(owner, attendance + "?history=true");
        assert.equal(history.items.length, 2);
        assert.equal(history.items[1].effective_to, next.effectiveFrom);
        assert.deepEqual(history.items[1].working_days, body.workingDays);
        assert.equal((await policy.getAttendancePolicy(tenant, "2089-12-31")).id, current.id);
        assert.equal((await policy.getAttendancePolicy(tenant, "2090-01-01")).timezone, next.timezone);
        assert.equal((await api(owner, attendance + "?at=2090-01-01")).items[0].id, history.items[0].id);
        await api(owner, attendance + "/" + current.id, "PUT", body, 409);
        for (const user of [operator, manager]) {
            assert.equal((await api(user, attendance + "/current")).id, current.id);
            assert.equal((await api(user, attendance)).items.length, 1);
            await api(user, attendance + "?history=true", "GET", undefined, 403);
            await api(user, attendance + "/" + history.items[0].id, "GET", undefined, 404);
            await api(user, attendance, "POST", body, 403);
            await api(user, holidays, "POST", {}, 403);
        }
        await api(admin, attendance, "GET", undefined, 403);
        await api(outsider, attendance + "/" + current.id, "GET", undefined, 404);
        await api(outsider, attendance + "/" + current.id, "PUT", next, 404);
    });
    await t.test("local midnight, timezone transition, DST and exact grace boundary", async () => {
        for (const [moment, expected] of [
            ["2089-06-01T18:59:59Z","2089-06-01"], ["2089-06-01T19:00:00Z","2089-06-02"],
            ["2090-01-01T04:59:59Z","2089-12-31"], ["2090-01-01T05:00:00Z","2090-01-01"],
            ["2090-07-01T03:59:59Z","2090-06-30"], ["2090-07-01T04:00:00Z","2090-07-01"]
        ]) assert.equal(await policy.getTenantBusinessDate(tenant, moment), expected);
        const winter = await policy.getBusinessDaySchedule(tenant, "2090-01-05");
        assert.equal(winter.opening.toISOString(), "2090-01-05T13:30:00.000Z");
        const summer = await policy.getBusinessDaySchedule(tenant, "2090-07-01");
        assert.equal(summer.opening.toISOString(), "2090-07-01T12:30:00.000Z");
        assert.equal(summer.closing.toISOString(), "2090-07-01T21:00:00.000Z");
        assert.equal(await policy.calculateArrivalStatus(tenant, summer.cutoff), "present");
        assert.equal(await policy.calculateArrivalStatus(tenant, new Date(+summer.cutoff + 1)), "late");
        assert.equal(await policy.isWorkingDay(tenant, "2030-01-06"), false);
    });
    await t.test("date-only salary writes and reads preserve historical instants", async () => {
        assert.equal(salary.effective_from, "2019-12-31T19:00:00.000Z");
        const newer = await api(owner, salaries + "/" + salary.id, "PUT", { ...pay, effectiveFrom: "2090-07-01" });
        assert.equal(newer.effective_from, "2090-07-01T04:00:00.000Z");
        assert.equal((await policy.getDefaultSalaryPolicy(tenant, "2020-01-01")).id, salary.id);
        assert.equal((await policy.getDefaultSalaryPolicy(tenant, "2090-07-01")).id, newer.id);
    });
    await t.test("holiday precedence, range filters, isolation, cancellation races and history", async () => {
        const holiday = { holidayDate: "2090-07-01", name: "Founding day" };
        await post(holidays, { ...holiday, holidayDate: "2000-01-01" }, 409);
        const create = () => post(holidays, holiday, null);
        assert.deepEqual((await Promise.all([create(),create()])).sort(), [201,409]);
        const rows = await api(operator, holidays + "?from=2090-07-01&to=2090-07-01");
        assert.equal(rows.items.length, 1);
        const path = holidays + "/" + rows.items[0].id;
        await api(manager, path);
        await api(outsider, path, "GET", undefined, 404);
        await api(operator, path + "/cancel", "PATCH", {}, 403);
        assert.equal(await policy.isWorkingDay(tenant, holiday.holidayDate), false);
        await assert.rejects(policy.calculateArrivalStatus(tenant, "2090-07-01T13:00:00Z"), { statusCode: 409 });
        const cancel = () => api(owner, path + "/cancel", "PATCH", { cancellationReason: "Changed date" }, null);
        assert.deepEqual((await Promise.all([cancel(),cancel()])).sort(), [200,409]);
        assert.equal(await policy.isWorkingDay(tenant, holiday.holidayDate), true);
        assert.ok((await api(owner, path)).cancelled_at);
        await api(manager, path, "GET", undefined, 404);
        await post(holidays, holiday);
        assert.equal((await api(owner, holidays + "?includeCancelled=true")).items.length, 2);
        await api(outsider, holidays, "POST", holiday, 201);
    });
    await t.test("authorized notifications, audit and failure at commit", async () => {
        const counts = async () => (await pool.query(`SELECT
            (SELECT count(*)::int FROM audit_logs WHERE tenant_id=$1 AND metadata->>'important'='true'
                AND entity_type IN ('holiday','attendance-policy')) AS audits,
            (SELECT count(*)::int FROM notifications WHERE tenant_id=$1 AND recipient_user_id=$2) AS notices,
            (SELECT count(*)::int FROM organization_holidays WHERE tenant_id=$1) AS holidays`,
            [tenant,operator.id])).rows[0];
        const before = await counts();
        assert.deepEqual(before, { audits: 5, notices: 5, holidays: 2 });
        await pool.query(`CREATE FUNCTION reject_calendar() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'rollback test'; END $$;
            CREATE CONSTRAINT TRIGGER reject_calendar AFTER INSERT ON notifications
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION reject_calendar()`);
        await post(holidays, { name: "Rollback", holidayDate: "2090-12-01" }, 500);
        assert.deepEqual(await counts(), before);
    });
    await t.test("rollback 022 and 021", async () => {
        await runner({ ...migration, direction: "down", count: 12 });
        const tables = await pool.query(`SELECT to_regclass('attendance_policies') AS a,
            to_regclass('attendance_policy_working_days') AS w,to_regclass('organization_holidays') AS h`);
        assert.deepEqual(tables.rows[0], { a: null, w: null, h: null });
    });
});
