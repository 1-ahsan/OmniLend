import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("manager capacity defaults", async t => {
    const dir = mkdtempSync(resolve(".limits-test-"));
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
        assert.equal(response.status, status, method+" "+path+" "+(result.message ?? ""));
        return result.data;
    }
    const limits = "/organization-policies/manager-limits";
    const effective = (id,at) => api(owner,limits+"/effective?"+new URLSearchParams({
        ...(id && {branchId:id}), ...(at && {at})
    }));
    const create = (maxActiveManagers,branchId,status=201) =>
        api(owner,limits,"POST",{maxActiveManagers,branchId},status);
    const reset = (id,scheduled,code=200) =>
        api(owner,limits+"/"+id+"/reset","PATCH",{scheduled,reason:"Inherit"},code);
    const hire = (branchId,status=201) => api(owner,"/manager","POST",
        {name:"New manager",email:randomUUID()+"@example.test",branchId,salary:"12.00"},status);
    const action = (id,kind,status=200) => api(owner,"/manager/"+id+"/"+kind,"PATCH",{},status);
    const assign = (id,status) => api(owner,"/employees/"+id+"/assign-branch","PATCH",{branchId:second},status);
    const count = async () => (await pool.query(`SELECT FROM employees WHERE tenant_id=$1
        AND branch_id=$2 AND role='manager' AND employment_status='active'`,[tenant,second])).rowCount;
    const role = await policy.resolveSystemDesignation(tenant,"BRANCH_MANAGER");
    const active = await hire(second);
    const standby = await hire(null);
    await t.test("unrestricted default, owner scope and manager visibility", async()=>{
        for (const id of [undefined,branch,second]) {
            const result = await effective(id);
            assert.equal(result.source,"system");
            assert.equal(result.configured,false);
            assert.equal(result.policy.max_active_managers,null);
            assert.equal(result.policy.id,null);
        }
        assert.equal((await api(owner,limits)).items.length,0);
        assert.equal((await api(manager,limits+"/effective")).source,"system");
        await api(manager,limits+"/effective?branchId="+second,"GET",undefined,403);
        await api(outsider,limits+"/effective?branchId="+second,"GET",undefined,404);
        await api(manager,limits+"/effective?at=2020-01-01","GET",undefined,400);
        await api(owner,limits+"/effective?branchId=invalid","GET",undefined,400);
        await action(active.id,"deactivate");
        await action(active.id,"reactivate");
    });

    const global = await create(1);
    const local = await create(2,second);
    await t.test("branch precedence, inherited conflicts and capacity enforcement",async()=>{
        assert.equal((await effective(second)).source,"branch");
        assert.equal((await effective(branch)).source,"tenant");
        assert.equal((await effective(second,"2000-01-01")).source,"system");
        await api(manager,limits+"/"+local.id+"/reset","PATCH",{},403);
        await api(outsider,limits+"/"+local.id+"/reset","PATCH",{},404);
        await reset(local.id,"bad",400);
        await assign(standby.id,200);
        await hire(second,409);
        await reset(local.id,"preserve",409);
        assert.equal(await count(),2);
        assert.equal((await effective(second)).policy.id,local.id);
        await action(standby.id,"deactivate");
        const results = await Promise.all([reset(local.id,undefined,null),action(standby.id,"reactivate",null)]);
        assert.deepEqual(results.sort(),[200,409]);
        if (await count()===2) {
            assert.equal((await effective(second)).policy.id,local.id);
            await action(standby.id,"deactivate");
            await reset(local.id);
        }
        assert.equal((await reset(local.id)).changed,false);
        assert.equal((await effective(second)).policy.id,global.id);
        await action(standby.id,"reactivate",409);
        const path = "/employees/"+standby.id;
        await api(owner,path+"/terminate","PATCH",{reason:"Exit"});
        const rehire = {branchId:second,designationId:role.id,salary:15,reason:"Return"};
        await api(owner,path+"/rehire","PATCH",rehire,409);
        const override = await create(2,branch);
        assert.equal((await reset(global.id)).source,"system");
        assert.equal((await effective(branch)).policy.id,override.id);
        await api(owner,path+"/rehire","PATCH",rehire);
        await action(standby.id,"deactivate");
        await reset(override.id);
    });

    await t.test("scheduled rows are preserved or explicitly cancelled without erasing history",async()=>{
        const first = await create(3,second);
        await pool.query("UPDATE manager_limit_policies SET effective_to='2090-01-01' WHERE id=$1",[first.id]);
        const {rows:[future]} = await pool.query(`INSERT INTO manager_limit_policies
            (tenant_id,branch_id,max_active_managers,created_by,effective_from)
            VALUES ($1,$2,4,$3,'2090-01-01') RETURNING id`,[tenant,second,owner.id]);
        assert.equal((await effective(second)).policy.id,first.id);
        await reset(future.id,undefined,409);
        await reset(first.id,"preserve");
        assert.equal((await effective(second)).source,"system");
        assert.equal((await effective(second,"2091-01-01")).policy.id,future.id);
        const next = await create(2,second);
        const cleared = await reset(next.id,"cancel");
        assert.deepEqual(cleared.cancelledPolicyIds,[future.id]);
        assert.equal((await effective(second,"2091-01-01")).source,"system");
        const history = await api(owner,limits+"?history=true&branchId="+second);
        assert.ok(history.items.find(x=>x.id===future.id).cancelled_at);
        await reset(next.id,"preserve",409);
        assert.equal((await reset(next.id,"cancel")).changed,false);
        for (const table of ["audit_logs","notifications"]) {
            const field = table==="audit_logs" ? "action" : "type";
            const rows = await pool.query(`SELECT FROM ${table} WHERE tenant_id=$1 AND entity_id=$2
                AND ${field}='manager-limit.reset' AND metadata->>'important'='true'
                AND ${table==="audit_logs"?"actor_user_id":"recipient_user_id"}=$3`,[tenant,next.id,owner.id]);
            assert.equal(rows.rowCount,1);
        }
    });

    await t.test("reset races against creation and initial assignment",async()=>{
        const cap = await create(1);
        const candidate = await hire(null);
        for (const [perform,success] of [[()=>hire(second,null),201],[()=>assign(candidate.id,null),200]]) {
            const override = await create(2,second);
            const [status,operation] = await Promise.all([reset(override.id,undefined,null),perform()]);
            assert.deepEqual([status,operation],status===200 ? [200,409] : [409,success]);
            assert.ok(await count() <= (await effective(second)).policy.max_active_managers);
            if (operation===success) {
                const {rows:[row]} = await pool.query(`SELECT id FROM employees WHERE tenant_id=$1 AND branch_id=$2
                    AND role='manager' AND employment_status='active' AND id<>$3`,[tenant,second,active.id]);
                await action(row.id,"deactivate");
                await reset(override.id);
            }
        }
        await reset(cap.id);
    });

    await t.test("transfer worker rechecks destination capacity",async()=>{
        const source = await hire(branch);
        const path = "/employees/"+source.id+"/transfers";
        const schedule = {destinationBranchId:second,reason:"Move"};
        await api(owner,path,"POST",schedule,201);
        const cap = await create(1,second);
        const {makeDue} = await import("./transferFixture.js");
        const {transferProcessor} = await import("../src/modules/organization-management/employee/index.js");
        await makeDue(pool);
        assert.equal((await transferProcessor.runOnce())[0].status,"failed");
        await api(owner,path,"POST",schedule,409);
        await reset(cap.id);
        await api(owner,path,"POST",schedule,201);
        await makeDue(pool);
        assert.equal((await transferProcessor.runOnce())[0].status,"completed");
        assert.equal(await count(),2);
    });

    await t.test("failed notification rolls back manager limit and audit",async()=>{
        const policy = await create(3);
        await pool.query("ALTER TABLE notifications ADD CONSTRAINT reject_limit CHECK (type <> 'manager-limit.reset') NOT VALID");
        await reset(policy.id,"cancel",500);
        assert.equal((await effective(second)).policy.id,policy.id);
        assert.equal((await pool.query("SELECT FROM audit_logs WHERE action='manager-limit.reset' AND entity_id=$1",[policy.id])).rowCount,0);
    });
});
