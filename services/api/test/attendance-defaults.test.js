import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("attendance defaults", async t => {
    const dir = mkdtempSync(resolve(".attendance-test-"));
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
    await runner({ ...migration, direction: "up", ignorePattern: "016_.*" });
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
    const tomorrow = new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
    const effective = day => api(owner,attendance+"/effective"+(day?"?at="+day:""));
    const reset = (version,scheduled="preserve",status=200) =>
        api(owner,attendance+"/"+version.id+"/reset","PATCH",{scheduled,reason:"Restore defaults"},status);
    const org = "/organization-policies/";

    await t.test("unconfigured schedules stay open without classification and respect explicit holidays",async()=>{
        const result = await effective();
        assert.deepEqual(result.policy,{id:null,source:"system",configured:false,timezone:"Asia/Karachi",
            office_start:null,office_end:null,working_days:null,grace_minutes:null,schedule_enforced:false});
        assert.equal((await api(owner,attendance)).items.length,0);
        assert.equal(await policy.getWorkingDays(tenant,today),null);
        assert.equal(await policy.isWorkingDay(tenant,today),true);
        assert.equal(await policy.calculateArrivalStatus(tenant,new Date()),null);
        assert.equal(await policy.isHoliday(tenant,tomorrow),false);
        await post(holidays,{holidayDate:tomorrow,name:"Local holiday"});
        assert.equal(await policy.isWorkingDay(tenant,tomorrow),false);
        await assert.rejects(policy.getAttendancePolicy(randomUUID(),today),{statusCode:404});
        await api(owner,attendance+"/effective?at=2026-02-30","GET",undefined,400);
    });

    const current = await post(attendance,body);
    const later = await api(owner,attendance+"/"+current.id,"PUT",next);
    await t.test("effective permissions and reset rollback",async()=>{
        for (const actor of [operator,manager]) {
            const data = await api(actor,attendance+"/effective");
            assert.equal(data.policy.schedule_enforced,true);
            assert.ok(!("created_by" in data.policy));
            await api(actor,attendance+"/effective?at="+today,"GET",undefined,400);
            await api(actor,attendance+"/"+current.id+"/reset","PATCH",{},403);
        }
        await api(outsider,attendance+"/"+current.id+"/reset","PATCH",{},404);
        await reset(later,"cancel",409);
        await reset(current,"unknown",400);
        await pool.query("ALTER TABLE notifications ADD CONSTRAINT reject_calendar_reset CHECK(type<>'attendance-policy.reset') NOT VALID");
        try { await reset(current,"cancel",500); }
        finally { await pool.query("ALTER TABLE notifications DROP CONSTRAINT reject_calendar_reset"); }
        assert.equal((await effective(tomorrow)).policy.id,current.id);
        assert.equal((await effective(next.effectiveFrom)).policy.id,later.id);
        assert.equal((await pool.query("SELECT FROM audit_logs WHERE action='attendance-policy.reset'")).rowCount,0);
    });

    await t.test("concurrent resets preserve current day, future schedule and independent holidays",async()=>{
        const [a,b] = await Promise.all([reset(current),reset(current)]);
        assert.notEqual(a.changed,b.changed);
        assert.equal(a.effectiveAt,tomorrow);
        assert.equal(a.source,"system");
        assert.equal((await effective()).policy.id,current.id);
        assert.equal((await effective(today)).policy.id,current.id);
        assert.equal((await effective(tomorrow)).source,"system");
        assert.equal(await policy.isHoliday(tenant,tomorrow),true);
        assert.equal((await effective("2090-07-01")).policy.id,later.id);
        await reset(current,"cancel",409);
        for (const [table,field,user] of [["audit_logs","action","actor_user_id"],["notifications","type","recipient_user_id"]]) {
            assert.equal((await pool.query(`SELECT FROM ${table} WHERE tenant_id=$1 AND ${user}=$2
                AND ${field}='attendance-policy.reset' AND metadata->>'important'='true'`,[tenant,owner.id])).rowCount,1);
        }
        const gap = await post(attendance,{...body,effectiveFrom:tomorrow});
        assert.equal(gap.effective_to,next.effectiveFrom);
        assert.equal((await effective(next.effectiveFrom)).policy.id,later.id);
    });

    await t.test("expired timezone ends at incoming midnight, with real DST transitions",async()=>{
        const zone = "America/New_York";
        await pool.query(`WITH added AS (
          INSERT INTO attendance_policies(tenant_id,created_by,timezone,office_start,office_end,grace_minutes,effective_from,effective_to)
          VALUES ($1,$2,$3,'09:00','17:00',0,'2020-01-01','2025-01-01') RETURNING id,tenant_id)
          INSERT INTO attendance_policy_working_days(tenant_id,attendance_policy_id,day_of_week)
          SELECT tenant_id,id,1 FROM added`,[other,outsider.id,zone]);
        for (const [instant,expected] of [
            ["2024-03-10T06:59:59Z","2024-03-10"],["2024-03-10T07:00:00Z","2024-03-10"],
            ["2024-11-03T05:59:59Z","2024-11-03"],["2024-11-03T06:00:00Z","2024-11-03"],
            ["2024-12-31T18:59:59Z","2024-12-31"],["2024-12-31T19:00:00Z","2025-01-01"]
        ]) assert.equal(await policy.getTenantBusinessDate(other,instant),expected);
        assert.equal(await policy.getTenantTimezone(other,"2024-12-31"),zone);
        assert.equal(await policy.getTenantTimezone(other,"2025-01-01"),"Asia/Karachi");
    });

    await t.test("publishing, reset and transfer scheduling serialize without rewriting stored instants",async()=>{
        const publish = data=>api(outsider,attendance,"POST",data,201);
        const first = await publish(body);
        const future = await api(outsider,attendance+"/"+first.id,"PUT",{...next,effectiveFrom:tomorrow});
        const custom = await api(outsider,org+"designations","POST",{name:"Assistant"},201);
        const {rows:[destination]} = await pool.query(`INSERT INTO branches(tenant_id,branch_name,code)
            VALUES ($1,'Destination','DST') RETURNING id`,[other]);
        const {rows:[source]} = await pool.query(`INSERT INTO branches(tenant_id,branch_name,code)
            VALUES ($1,'Source','SRC') RETURNING id`,[other]);
        const hire = () => api(outsider,"/employees","POST",
            {name:"Staff",branchId:source.id,designationId:custom.id,salary:12},201);
        const move = row=>api(outsider,"/employees/"+row.id+"/transfers","POST",
            {destinationBranchId:destination.id,reason:"Rotation"},201);
        const pending = await move(await hire());
        const pay = await api(outsider,salaries,"POST",{minSalary:0,maxSalary:50,effectiveFrom:tomorrow},201);
        assert.equal(pay.effective_from,pending.effective_at);
        const bonuses = org+"bonus-policies";
        const bonus = await api(outsider,bonuses,"POST",{name:"Configured",bonusType:"OTHER",
            designationIds:[custom.id],calculationType:"FIXED_AMOUNT",fixedAmount:10,effectiveFrom:tomorrow},201);
        const candidate = await hire();
        const [cleared,updated,concurrent] = await Promise.all([
            api(outsider,attendance+"/"+first.id+"/reset","PATCH",{scheduled:"cancel"}),
            api(outsider,attendance+"/"+future.id,"PUT",{...next,effectiveFrom:"2095-01-01"},null),
            move(candidate)
        ]);
        assert.ok([200,409].includes(updated));
        assert.equal(cleared.cancelledPolicyIds.length,updated===200 ? 2 : 1);
        assert.equal(cleared.source,"system");
        assert.equal((await policy.getAttendancePolicy(other,today)).id,first.id);
        assert.equal(await policy.getTenantTimezone(other,tomorrow),"Asia/Karachi");
        const midnight = await policy.localMidnight(other,tomorrow);
        assert.ok([pending.effective_at,midnight.toISOString()].includes(concurrent.effective_at));
        assert.equal(await policy.getTenantBusinessDate(other,midnight),tomorrow);
        assert.equal((await pool.query("SELECT effective_at FROM employee_transfers WHERE id=$1",[pending.id])).rows[0]
            .effective_at.toISOString(),pending.effective_at);
        assert.equal((await pool.query("SELECT effective_from FROM salary_policies WHERE id=$1",[pay.id])).rows[0]
            .effective_from.toISOString(),pay.effective_from);
        const applicable = await api(outsider,bonuses+"/applicable/"+custom.id+"?at="+tomorrow);
        assert.ok(applicable.some(row=>row.id===bonus.id));
        assert.equal((await api(outsider,bonuses+"/applicable/"+custom.id+"?at="+today)).length,0);
        const {makeDue} = await import("./transferFixture.js");
        const {transferProcessor} = await import("../src/modules/organization-management/employee/index.js");
        await makeDue(pool);
        assert.deepEqual((await transferProcessor.runOnce()).map(r=>r.status),["completed","completed"]);
    });
});
