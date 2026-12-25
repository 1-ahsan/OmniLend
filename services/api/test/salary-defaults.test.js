import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("salary defaults", async t => {
    const dir = mkdtempSync(resolve(".salary-test-"));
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
        const employee = role === "MANAGER" ? randomUUID() : null;
        const id = randomUUID();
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
    const designations = "/organization-policies/designations";
    const post = (path, body, status = 201) => api(owner, path, "POST", body, status);
    const update = (path, body, status = 200) => api(owner, path, "PUT", body, status);
    const managerRole = await policy.resolveSystemDesignation(tenant, "BRANCH_MANAGER");
    const custom = await post(designations, { name: "Clerk" });
    const restricted = await post(designations, { name: "Clerk", branchId: second });
    const range = { minSalary: "10.01", maxSalary: "20.15" };
    const effective = (id,at) => api(owner,salaries+"/effective?designationId="+id+(at?"&at="+at:""));
    const reset = (id,body={},status=200) => api(owner,salaries+"/"+id+"/reset","PATCH",body,status);
    const staff = "/employees";
    const opRole = await policy.resolveSystemDesignation(tenant,"DATA_OPERATOR");
    const create = (designationId,name) => post(staff,{branchId:branch,designationId,name,salary:30,
        ...(designationId===opRole.id && {email:randomUUID()+"@example.test"})});
    const clerk = await create(custom.id,"Clerk");
    const op = await create(opRole.id,"Operator");
    const mgr = await post("/manager",{name:"Manager",branchId:second,email:randomUUID()+"@example.test",salary:30});
    const path = staff+"/"+clerk.id;
    const patch = (url,data={},status=200) => api(owner,url,"PATCH",data,status);
    const salary = (amount,status) => patch(path+"/salary",{salary:amount,reason:"Review"},status);
    const history = () => api(owner,path+"/salary-history");
    const amount = async () => (await api(owner,path)).salary;

    await t.test("system default covers all designations, history and employee transitions",async()=>{
        assert.equal((await api(owner,salaries)).items.length,0);
        await assert.rejects(pool.query(`INSERT INTO salary_policies(tenant_id,created_by,min_salary,max_salary)
            VALUES ($1,$2,20,10)`,[tenant,owner.id]),{code:"23514"});
        for (const id of [custom.id,managerRole.id,opRole.id]) {
            const result = await effective(id);
            assert.equal(result.source,"system");
            assert.equal(result.policy.max_salary,null);
            assert.equal(result.policy.min_salary,"0.00");
            assert.equal(result.policy.id,null);
            assert.equal(result.configured,false);
        }
        assert.equal((await api(owner,staff+"?salaryViolation=true")).items.length,0);
        assert.deepEqual(await policy.listManagerSalaryViolations(tenant),[]);
        await salary("1.001",400);
        await salary("10000000000",400);
        await salary("9999999999.99");
        await salary(0);
        assert.ok((await history()).every(h=>h.policy_source==="system" && h.salary_policy_id===null));
        await assert.rejects(pool.query(`INSERT INTO employee_salary_history
            (tenant_id,employee_id,changed_by,new_salary,reason,policy_source)
            VALUES ($1,$2,$3,1,'Invalid','tenant')`,[tenant,clerk.id,owner.id]),{code:"23514"});
        await patch("/manager/"+mgr.id+"/deactivate");
        await patch("/manager/"+mgr.id+"/reactivate");
        await patch(staff+"/"+op.id+"/terminate",{reason:"Exit"});
        await patch(staff+"/"+op.id+"/rehire",{designationId:opRole.id,branchId:branch,salary:32,reason:"Return"});
        const next = await post(designations,{name:"Senior clerk"});
        for (const designationId of [next.id,custom.id]) await patch(path+"/designation",{designationId});
        await post(path+"/transfers",{destinationBranchId:second,reason:"Move"});
        const {makeDue} = await import("./transferFixture.js");
        await makeDue(pool);
        const {transferProcessor} = await import("../src/modules/organization-management/employee/index.js");
        assert.equal((await transferProcessor.runOnce())[0].status,"completed");
        assert.equal((await api(owner,path)).branch_id,second);
    });

    const fallback = await post(salaries,range);
    await t.test("tenant range reaches system and custom designations without changing pay",async()=>{
        for (const id of [custom.id,managerRole.id,opRole.id]) {
            assert.equal((await effective(id)).policy.id,fallback.id);
            assert.equal((await effective(id)).source,"tenant");
        }
        assert.equal(await amount(),"0.00");
        assert.equal((await api(owner,staff+"/"+op.id)).salary_violation,"above_maximum");
        assert.ok((await api(owner,staff+"?salaryViolation=true")).items.some(e=>e.id===op.id));
        await salary(30,422);
        await salary(11);
        assert.equal((await history())[0].policy_source,"tenant");
        await api(manager,salaries+"/effective?designationId="+restricted.id,"GET",undefined,404);
        await api(outsider,salaries+"/effective?designationId="+custom.id,"GET",undefined,404);
        await api(manager,salaries+"/effective?at=2030-01-01","GET",undefined,400);
        await api(manager,salaries+"/"+fallback.id+"/reset","PATCH",{},403);
        await api(outsider,salaries+"/"+fallback.id+"/reset","PATCH",{},404);
        await reset(fallback.id,{scheduled:"invalid"},400);
    });

    await t.test("reset preserves schedules, reconfiguration fills the gap, cancellation keeps history",async()=>{
        const base = {designationId:custom.id,minSalary:25,maxSalary:40};
        const first = await post(salaries,{...base,effectiveFrom:"2020-01-01"});
        await salary(30);
        assert.equal((await history())[0].policy_source,"designation");
        const future = await update(salaries+"/"+first.id,{...range,effectiveFrom:"2090-01-01"});
        const later = await update(salaries+"/"+future.id,{...range,effectiveFrom:"2091-01-01"});
        await reset(future.id,{},409);
        const cleared = await reset(first.id);
        assert.equal(cleared.policy.id,fallback.id);
        assert.equal((await reset(first.id)).changed,false);
        await reset(first.id,{scheduled:"cancel"},409);
        assert.equal((await effective(custom.id,"2021-01-01")).policy.id,first.id);
        assert.equal((await effective(custom.id,"2090-01-01")).policy.id,future.id);
        const replacement = await post(salaries,base);
        assert.equal((await effective(custom.id)).policy.id,replacement.id);
        const result = await reset(replacement.id,{scheduled:"cancel",reason:"Reset"});
        assert.deepEqual(result.cancelledPolicyIds.sort(),[future.id,later.id].sort());
        assert.equal((await effective(custom.id,"2091-02-01")).policy.id,fallback.id);
        const versions = await api(owner,salaries+"?history=true&designationId="+custom.id);
        assert.equal(versions.items.filter(v=>v.cancelled_at).length,2);
        assert.equal(await amount(),"30.00");
        assert.equal((await reset(fallback.id)).source,"system");
        assert.equal((await api(owner,path)).salary_violation,null);
        assert.equal((await pool.query(`SELECT FROM audit_logs WHERE action='salary-policy.reset'
            AND metadata->>'important'='true' AND tenant_id=$1`,[tenant])).rowCount,3);
        assert.equal((await pool.query(`SELECT FROM notifications WHERE type='salary-policy.reset'
            AND recipient_user_id=$1`,[owner.id])).rowCount,3);
    });

    await t.test("competing configuration, resets and raises serialize",async()=>{
        const configure = () => api(owner,salaries,"POST",range,null);
        assert.deepEqual((await Promise.all([configure(),configure()])).sort(),[201,409]);
        const active = (await api(owner,salaries+"/effective")).policy;
        const [a,b,result] = await Promise.all([reset(active.id),reset(active.id),salary(42,null)]);
        assert.notEqual(a.changed,b.changed);
        assert.ok([200,422].includes(result));
        if (result===200) assert.equal((await history())[0].policy_source,"system");
        const [configured,changed] = await Promise.all([configure(),salary(44,null)]);
        assert.equal(configured,201);
        assert.ok([200,422].includes(changed));
        if (changed===200) assert.equal((await history())[0].policy_source,"system");
    });

    await t.test("a failed notification rolls back reset and scheduled cancellation",async()=>{
        const prior = await policy.getDefaultSalaryPolicy(tenant);
        const future = await update(salaries+"/"+prior.id,{...range,effectiveFrom:"2099-01-01"});
        await pool.query("ALTER TABLE notifications ADD CONSTRAINT reject_reset CHECK (type <> 'salary-policy.reset') NOT VALID");
        await reset(prior.id,{scheduled:"cancel"},500);
        assert.equal((await policy.getDefaultSalaryPolicy(tenant)).id,prior.id);
        assert.equal((await policy.getDefaultSalaryPolicy(tenant,"2099-01-01")).id,future.id);
        assert.equal((await pool.query("SELECT FROM audit_logs WHERE entity_id=$1 AND action='salary-policy.reset'",[prior.id])).rowCount,0);
    });
});
