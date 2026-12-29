import { makeDue } from "./transferFixture.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("employee operations", async t => {
    const dir = mkdtempSync(resolve(".employee-test-"));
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
    await runner({ ...migration, direction: "up", ignorePattern: "(016|025|026|027|028|029|030|031|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
    ({ pool } = await import("../src/config/database.js"));
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID(), second = randomUUID();
    const addTenant = (id, client = pool) => client.query(
        "INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')", [id]);
    await addTenant(tenant);
    await addTenant(other);
    const third = randomUUID(), foreignBranch = randomUUID();
    await pool.query(`INSERT INTO branches(id,tenant_id,branch_name,code)
        VALUES ($1,$5,'A','A'),($2,$5,'B','B'),($3,$5,'C','C'),($4,$6,'X','X')`,
        [branch,second,third,foreignBranch,tenant,other]);

    const legacy = {};
    for (const role of ["manager","operator","agent","other","owner"]) {
        legacy[role] = randomUUID();
        await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,salary,bonus,employment_status)
            VALUES ($1,$2,$3,'Legacy',$4,300.15,10.25,$5)`,
            [legacy[role],tenant,role === "agent" ? second : branch,role,role === "other" ? "terminated" : "active"]);
    }
    const free = randomUUID();
    await pool.query("INSERT INTO employees(id,tenant_id,name,role) VALUES ($1,$2,'Unassigned','manager')",[free,other]);
    async function account(tenantId,accountType,role,employeeId = null) {
        const id = randomUUID();
        await pool.query(`INSERT INTO users(id,tenant_id,employee_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,$4,'unused',$5,id FROM roles WHERE name=$6`,
            [id,tenantId,employeeId,id+"@example.test",accountType,role]);
        return { id, tenantId, accountType, token_version: 0, purpose: "access" };
    }
    const owner = await account(tenant,"tenant_owner","OWNER");
    const outsider = await account(other,"tenant_owner","OWNER");
    const manager = await account(tenant,"tenant_manager","MANAGER",legacy.manager);
    const operator = await account(tenant,"tenant_user","DATA_OPERATOR",legacy.operator);

    await runner({ ...migration,direction:"up" });
    const { transferProcessor } = await import("../src/modules/organization-management/employee/index.js");
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function api(actor,path,method="GET",data,status=200) {
        const token = new TokenService().generateAccessToken(actor);
        const response = await fetch(base + path, { method, headers: {
            Authorization: "Bearer " + token, "Content-Type": "application/json"
        }, body: JSON.stringify(data) });
        if (status===null) return response.status;
        assert.equal(response.status,status,method + " " + path+" "+response.status);
        if (status<300 && path.startsWith("/employees")) assert.equal(response.headers.get("cache-control"),"no-store");
        return (await response.json()).data;
    }

    const post = (path,data,status=201,user=owner)=>api(user,path,"POST",data,status);
    const patch = (path,data,status=200,user=owner)=>api(user,path,"PATCH",data,status);
    const org="/organization-policies/";
    const staff="/employees";
    const systems=Object.fromEntries((await pool.query("SELECT system_code,id FROM employee_designations WHERE tenant_id=$1",[tenant])).rows.map(d=>[d.system_code,d.id]));
    const custom=await post(org+"designations",{name:"Clerk"});
    const local=await post(org+"designations",{name:"Cashier",branchId:branch});
    const data={branchId:branch,name:"Clerk",salary:"10.01",designationId:custom.id,cnic:"1234567890123"};
    const email=randomUUID()+"@example.test";
    const range={minSalary:"10.01",maxSalary:"50.05"};
    const operatorData={...data,cnic:"1111111111111",email,designationId:systems.DATA_OPERATOR};
    const linked=async id=>(await pool.query("SELECT id,status,token_version,role_id,account_type FROM users WHERE employee_id=$1",[id])).rows;
    await post(staff,{...data,salary:"-1"},400);
    await post(org+"salary-policies",range);
    await post(staff,{...operatorData,salary:"1"},422,manager);
    const policy=await post(org+"salary-policies",{...range,designationId:systems.DATA_OPERATOR});
    await post(org+"salary-policies",{...range,designationId:systems.BRANCH_MANAGER});
    const clerk=await post(staff,data);
    const op=await post(staff,operatorData,201,manager);
    const path=staff+"/"+op.id;
    const [user]=await linked(op.id);
    await t.test("account provisioning, isolation, CNIC uniqueness and generic update rejection",async()=>{
        assert.deepEqual(await linked(clerk.id),[]);
        await assert.rejects(pool.query("UPDATE branches SET status='inactive' WHERE id=$1",[branch]),{code:"23514"});
        assert.ok(op.mustChangePassword && op.temporaryPassword);
        assert.equal(user.account_type,"tenant_user");
        await post(staff,data,409);
        await post(staff,{...data,branchId:second},403,manager);
        await post(staff,{...data,designationId:systems.BRANCH_MANAGER},403,manager);
        await api(manager,staff+"/"+legacy.manager,"GET",undefined,404);
        await api(operator,staff,"GET",undefined,403);
        await api(outsider,path,"GET",undefined,404);
        for (const key of ["tenantId","role","employmentStatus","designationId","branchId","salary","bonus"])
            await api(manager,path,"PUT",{[key]:branch},400);
        assert.equal((await api(manager,path,"PUT",{name:"Updated"})).name,"Updated");
        assert.ok((await patch(path+"/reset-password",{},200,manager)).temporaryPassword);
        assert.equal((await api(manager,staff+"?search=Updated&limit=1")).items[0].id,op.id);
    });
    await t.test("exact salary policy, concurrent salary history and legacy remediation",async()=>{
        for (const [salary,status] of [["10.001",400],["50.06",422],["10.00",422]])
            await patch(path+"/salary",{salary,reason:"Review"},status,manager);
        await patch(path+"/salary",{salary:"20.01"},400);
        await Promise.all(["30.25","50.05"].map(salary=>patch(path+"/salary",{salary,reason:"Review"},200,manager)));
        const history=await api(manager,path+"/salary-history");
        assert.equal(history.length,3);
        assert.equal(history[0].previous_salary,history[1].new_salary);
        assert.ok(history.every(h=>h.salary_policy_id===policy.id));
        const unresolved=await api(owner,staff+"?unresolved=true");
        assert.equal(unresolved.items.length,2);
        const legacyPath=staff+"/"+legacy.agent;
        await patch(legacyPath+"/resolve-designation",{designationId:custom.id},403,manager);
        const fixed=await patch(legacyPath+"/resolve-designation",{designationId:custom.id});
        assert.equal(fixed.salary,"300.15");
        assert.equal(fixed.bonus,"10.25");
        assert.equal(fixed.salary_violation,"above_maximum");
        assert.equal((await api(owner,legacyPath+"/salary-history"))[0].reason,"migration_baseline");
        assert.ok((await api(owner,staff+"?salaryViolation=true&branchId="+second)).items.some(x=>x.id===legacy.agent));
    });
    await t.test("confirmed demotion, account reuse, manager promotion and capacity",async()=>{
        const change=path+"/designation";
        await patch(change,{designationId:custom.id},400,manager);
        await patch(change,{designationId:custom.id,confirmAccountChange:true},200,manager);
        const [disabled]=await linked(op.id);
        assert.equal(disabled.status,"inactive");
        assert.equal(disabled.role_id,null);
        assert.ok(disabled.token_version>user.token_version);
        const promote={designationId:systems.BRANCH_MANAGER,confirmAccountChange:true};
        await patch(change,promote,403,manager);
        const cap=await post(org+"manager-limits",{maxActiveManagers:1});
        await patch(change,promote,409);
        await api(owner,org+"manager-limits/"+cap.id,"PUT",{maxActiveManagers:2});
        assert.ok((await patch(change,promote)).temporaryPassword);
        assert.equal((await linked(op.id))[0].account_type,"tenant_manager");
        await api(manager,path,"GET",undefined,404);
        const restored=await patch(change,{designationId:systems.DATA_OPERATOR,confirmAccountChange:true,salary:"15.05",reason:"New duties"});
        assert.ok(restored.temporaryPassword);
        assert.deepEqual((await linked(op.id)).map(x=>x.id),[user.id]);
        assert.equal((await api(owner,path+"/designation-history")).length,4);
    });
    await t.test("terminated legacy employee gains first login only upon rehire",async()=>{
        const target=staff+"/"+legacy.other;
        await patch(target+"/resolve-designation",{designationId:systems.DATA_OPERATOR,
            confirmAccountChange:true,email:randomUUID()+"@example.test"});
        assert.deepEqual(await linked(legacy.other),[]);
        const hired=await patch(target+"/rehire",{designationId:systems.DATA_OPERATOR,branchId:branch,salary:20,reason:"Return"});
        assert.ok(hired.temporaryPassword);
    });
    const transfers=path+"/transfers";
    const move={destinationBranchId:third,reason:"Rotation"};
    await t.test("lifecycle, termination cancellation, owner-only rehire and new credentials",async()=>{
        await post(transfers,move);
        await patch(path+"/deactivate",{},200,manager);
        await patch(path+"/reactivate",{},200,manager);
        await patch(path+"/deactivate",{},200,manager);
        await patch(path+"/terminate",{},400,manager);
        await patch(path+"/terminate",{reason:"Left"},200,manager);
        assert.equal((await api(owner,transfers))[0].status,"cancelled");
        assert.equal((await linked(op.id))[0].status,"inactive");
        await patch(path+"/reactivate",{},409);
        const rehire={designationId:systems.DATA_OPERATOR,branchId:branch,salary:"15.05"};
        await patch(path+"/rehire",rehire,403,manager);
        const hired=await patch(path+"/rehire",rehire);
        assert.ok(hired.temporaryPassword && hired.id===op.id);
        assert.equal((await linked(op.id))[0].id,user.id);
        assert.equal((await api(owner,path+"/history"))[1].reason,"Left");
    });
    await t.test("next Karachi midnight, cancellation, competing schedules and failed execution",async()=>{
        await post(transfers,move,403,manager);
        await post(transfers,{...move,destinationBranchId:foreignBranch},404);
        const scheduled=await post(transfers,move);
        const day=await pool.query(`SELECT ($1::timestamptz AT TIME ZONE 'Asia/Karachi') =
            (now() AT TIME ZONE 'Asia/Karachi')::date+1 AS valid`,[scheduled.effective_at]);
        assert.ok(day.rows[0].valid);
        assert.equal((await api(owner,path)).branch_id,branch);
        assert.deepEqual(await transferProcessor.runOnce(),[]);
        await patch(transfers+"/"+scheduled.id+"/cancel",{});
        assert.deepEqual((await Promise.all([1,2].map(()=>post(transfers,move,null)))).sort(),[201,409]);
        await makeDue(pool);
        await pool.query("UPDATE branches SET status='inactive' WHERE id=$1",[third]);
        const [failed]=await transferProcessor.runOnce();
        assert.equal(failed.status,"failed");
        assert.ok(failed.failure_reason);
        assert.equal((await api(owner,path)).branch_id,branch);
        await pool.query("UPDATE branches SET status='active' WHERE id=$1",[third]);
    });
    await t.test("branch designation replacement, audit rollback, restart and concurrent claims",async()=>{
        const localRow=await post(staff,{...data,cnic:"9999999999999",designationId:local.id});
        const target=staff+"/"+localRow.id;
        await post(target+"/transfers",move,404);
        await post(target+"/transfers",{...move,destinationDesignationId:custom.id});
        await makeDue(pool);
        await pool.query(`CREATE FUNCTION fail_event() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'audit failure'; END $$;
            CREATE TRIGGER fail_event BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION fail_event()`);
        assert.equal((await transferProcessor.runOnce())[0].status,"retry");
        assert.equal((await api(owner,target)).branch_id,branch);
        assert.equal((await api(owner,target+"/branch-history")).length,1);
        await pool.query("DROP TRIGGER fail_event ON audit_logs");
        const results=await Promise.all([transferProcessor.runOnce(),transferProcessor.runOnce()]);
        assert.deepEqual(results.flat().map(x=>x.status),["completed"]);
        assert.equal((await api(owner,target)).designation_id,custom.id);
        assert.equal((await api(owner,target+"/branch-history")).length,2);
        await api(manager,target,"GET",undefined,404);
        await assert.rejects(pool.query("DELETE FROM employee_transfers WHERE status='completed'"),{code:"23514"});
        await assert.rejects(pool.query("DELETE FROM employee_salary_history"),{code:"23514"});
    });
    await t.test("standalone worker recovers overdue transfers using the incoming timezone",async()=>{
        const tomorrow=(await pool.query("SELECT ((now() AT TIME ZONE 'Asia/Karachi')::date+1)::text AS day")).rows[0].day;
        await post(org+"attendance-policies",{effectiveFrom:tomorrow,timezone:"America/New_York",
            officeStart:"08:00",officeEnd:"16:00",graceMinutes:0,workingDays:[1,2,3,4,5]});
        const scheduled=await post(transfers,move);
        const local=await pool.query("SELECT ($1::timestamptz AT TIME ZONE 'America/New_York')=$2::date AS midnight",
            [scheduled.effective_at,tomorrow]);
        assert.ok(local.rows[0].midnight);
        await makeDue(pool);
        const child=spawn(process.execPath,["src/modules/organization-management/employee/worker.js"],{stdio:"ignore"});
        const exit=once(child,"exit");
        try {
            for (let i=0;i<100 && child.exitCode===null;i++) {
                const latest=(await api(owner,transfers)).find(x=>x.id===scheduled.id);
                if (latest.status!=="pending") break;
                await new Promise(resolve=>setTimeout(resolve,100));
            }
            const completed=(await api(owner,transfers)).find(x=>x.id===scheduled.id);
            assert.equal(completed.status,"completed");
            assert.equal((await api(owner,path+"/branch-history"))[0].effective_from,completed.effective_at);
            assert.equal((await api(owner,path)).branch_id,third);
        } finally {
            child.kill("SIGTERM");
            await exit;
        }
    });
    await runner({...migration,direction:"down",count:6});
    assert.equal((await pool.query("SELECT to_regclass('employee_transfers') AS table_name")).rows[0].table_name,null);
});
