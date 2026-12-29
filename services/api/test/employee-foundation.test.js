import { makeDue } from "./transferFixture.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("employee foundation", async t => {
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
    await account(tenant,"tenant_user","DATA_OPERATOR",legacy.operator);
    const snapshots = async () => (await pool.query(`
        SELECT id,tenant_id,employee_id,account_type,role_id,status,token_version FROM users ORDER BY id`)).rows;
    const originalAccounts = await snapshots();
    await runner({ ...migration,direction:"up" });
    const { employeeService } = await import("../src/modules/organization-management/employee/index.js");
    const { userService } = await import("../src/system-foundations/users/index.js");
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function api(actor,path,method="GET",data,status=200) {
        const token = new TokenService().generateAccessToken(actor);
        const response = await fetch(base + path, { method, headers: {
            Authorization: "Bearer " + token, "Content-Type": "application/json"
        }, body: JSON.stringify(data) });
        assert.equal(response.status,status,method + " " + path);
        return (await response.json()).data;
    }
    const branches = async id => (await pool.query(`SELECT *,effective_from::text AS start,effective_to::text AS finish
        FROM employee_branch_history WHERE employee_id=$1 ORDER BY effective_from`,[id])).rows;
    const statuses = async id => (await pool.query(`SELECT * FROM employee_employment_history
        WHERE employee_id=$1 ORDER BY effective_at`,[id])).rows;
    await t.test("baseline maps only unambiguous roles, preserves owner, accounts and balances",async () => {
        assert.deepEqual(await snapshots(),originalAccounts);
        const { rows } = await pool.query(`SELECT e.*,d.system_code FROM employees e
            LEFT JOIN employee_designations d ON d.tenant_id=e.tenant_id AND d.id=e.designation_id`);
        assert.equal(rows.length,6);
        for (const row of rows) {
            assert.equal(row.system_code,({manager:"BRANCH_MANAGER",operator:"DATA_OPERATOR"})[row.role] ?? null);
            assert.equal(row.terminated_at,null);
            const [state] = await statuses(row.id);
            assert.equal(state.previous_status,null);
            assert.equal(state.new_status,row.employment_status);
            assert.equal(state.changed_by,null);
            assert.equal(state.reason,"migration_baseline");
            if (row.id === free) {
                assert.equal((await branches(row.id)).length,0);
                continue;
            }
            assert.equal(row.salary,"300.15");
            assert.equal(row.bonus,"10.25");
            const [assignment] = await branches(row.id);
            assert.equal(assignment.reason,"migration_baseline");
            assert.equal(assignment.branch_id,row.branch_id);
        }
        assert.equal(rows.filter(row=>!row.designation_id && row.role!=="owner").length,2);
    });

    await t.test("scoped lookup, assignment validation, role isolation and history protection",async () => {
        assert.equal((await employeeService.getEmployee(manager,legacy.operator)).id,legacy.operator);
        for (const target of [legacy.manager,legacy.agent,legacy.owner,free]) {
            await assert.rejects(employeeService.getEmployee(manager,target),{statusCode:404});
        }
        const terminated = await employeeService.getEmployee(owner,legacy.other);
        assert.throws(()=>employeeService.validateEmploymentStatus(manager,terminated,"active"));
        employeeService.validateEmploymentStatus(owner,terminated,"active");
        const local = await api(owner,"/organization-policies/designations","POST",{name:"Clerk",branchId:second},201);
        const foreign = await api(outsider,"/organization-policies/designations","POST",{name:"Clerk"},201);
        await assert.rejects(employeeService.validateDesignation(tenant,branch,"other",local.id));
        await assert.rejects(employeeService.validateDesignation(tenant,second,"manager",local.id));
        await employeeService.validateDesignation(tenant,second,"agent",local.id);
        const set = (employee,designation) => pool.query("UPDATE employees SET designation_id=$2 WHERE id=$1",[employee,designation]);
        for (const [employee,designation] of [[legacy.other,local.id],[legacy.agent,foreign.id],[legacy.manager,local.id]]) {
            await assert.rejects(set(employee,designation),{code:"23514"});
        }
        await set(legacy.agent,local.id);
        await assert.rejects(userService.createEmployeeAccount(owner,legacy.agent,"invalid@example.test"), {statusCode:403});
        await api(owner,"/organization-policies/designations/"+local.id+"/deactivate","PATCH",{},409);
        await api(owner,"/employees/"+legacy.agent+"/deactivate","PATCH",{});
        await api(owner,"/organization-policies/designations/"+local.id+"/deactivate","PATCH",{});
        await assert.rejects(employeeService.validateDesignation(tenant,second,"agent",local.id));
        assert.equal((await employeeService.getEmployee(owner,legacy.agent)).designation_id,local.id);
        await assert.rejects(pool.query("DELETE FROM employees WHERE id=$1",[legacy.agent]),{code:"23514"});
        await assert.rejects(pool.query("DELETE FROM employee_employment_history WHERE employee_id=$1",[legacy.agent]),{code:"23514"});
    });

    const create = branchId => api(owner,"/manager","POST",{branchId,name:"New manager",
        email:randomUUID()+"@example.test",salary:"55.05"},201);
    await api(owner,"/organization-policies/salary-policies","POST",
        {designationId:await employeeService.managerDesignation(tenant,branch),minSalary:0,maxSalary:500},201);
    const row = await create(branch);
    const path = "/manager/" + row.id;
    await t.test("creation, deactivation and reactivation retain identity and write one event per transition",async () => {
        assert.ok(row.temporaryPassword && row.designation_id);
        const details = await pool.query(`SELECT e.role,d.system_code,u.account_type,r.name FROM employees e
            JOIN employee_designations d ON d.id=e.designation_id
            JOIN users u ON u.employee_id=e.id JOIN roles r ON r.id=u.role_id WHERE e.id=$1`,[row.id]);
        assert.deepEqual(details.rows[0],{role:"manager",system_code:"BRANCH_MANAGER",account_type:"tenant_manager",name:"MANAGER"});
        assert.equal((await branches(row.id))[0].changed_by,owner.id);
        await api(owner,path+"/deactivate","PATCH",{});
        await api(owner,path+"/reactivate","PATCH",{});
        const history = await statuses(row.id);
        assert.deepEqual(history.map(h=>[h.previous_status,h.new_status]),
            [[null,"active"],["active","inactive"],["inactive","active"]]);
        assert.ok(history.every(h=>h.changed_by===owner.id));
        assert.equal((await branches(row.id)).length,1);
        const counts = await pool.query(`SELECT count(*)::int AS n FROM audit_logs a JOIN users u
            ON u.id=a.entity_id WHERE u.employee_id=$1 AND a.entity_type='user_account'`, [row.id]);
        assert.equal(counts.rows[0].n,3);
    });
    await t.test("history rejects unauthorized, stale and repeated entries", async () => {
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            await assert.rejects(employeeService.recordEmploymentStatus(manager,row,null,"invalid",client),
                { statusCode: 404 });
            await assert.rejects(employeeService.recordEmploymentStatus(owner,row,null,"invalid",client),
                { statusCode: 409 });
            await assert.rejects(employeeService.recordBranchAssignment(owner,{...row,branch_id:second},branch,"invalid",client),
                { statusCode: 409 });
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
    await t.test("concurrent reassignment serializes contiguous periods and rejects overlaps",async () => {
        const { transferProcessor } = await import("../src/modules/organization-management/employee/index.js");
        for (const destinationBranchId of [second,third]) {
            await api(owner,"/employees/"+row.id+"/transfers","POST",{destinationBranchId,reason:"Move"},201);
            await makeDue(pool);
            const results = await Promise.all([transferProcessor.runOnce(),transferProcessor.runOnce()]);
            assert.deepEqual(results.flat().map(x=>x.status),["completed"]);
        }
        const history = await branches(row.id);
        assert.equal(history.length,3);
        assert.equal(history[0].finish,history[1].start);
        assert.equal(history[1].finish,history[2].start);
        assert.equal(history[2].finish,null);
        assert.equal((await employeeService.getEmployee(owner,row.id)).branch_id,history[2].branch_id);
        await assert.rejects(pool.query(`INSERT INTO employee_branch_history
            (tenant_id,employee_id,branch_id,effective_from,effective_to,reason)
            SELECT tenant_id,employee_id,branch_id,effective_from,effective_to,'overlap'
            FROM employee_branch_history WHERE id=$1`,[history[0].id]),{code:"23P01"});
        await api(owner,path,"PUT",{branchId:foreignBranch},400);
        await api(outsider,"/employees/"+row.id+"/transfers","POST",{destinationBranchId:foreignBranch,reason:"Move"},404);
        await api(owner,path,"PUT",{branchId:null},400);
        assert.equal((await branches(row.id)).at(-1).effective_to,null);
        const unassigned = await create(null);
        assert.equal((await branches(unassigned.id)).length,0);
        assert.equal((await statuses(unassigned.id)).length,1);
        await api(owner,"/employees/"+unassigned.id+"/assign-branch","PATCH",{branchId:branch});
        assert.equal((await branches(unassigned.id)).length,1);
    });
    await t.test("late failure rolls back employee, both histories, account, audit and notifications",async () => {
        const snapshot = async () => (await pool.query(`SELECT
            (SELECT count(*) FROM employees) AS employees,
            (SELECT count(*) FROM employee_branch_history) AS branches,
            (SELECT count(*) FROM employee_employment_history) AS states,
            (SELECT count(*) FROM audit_logs) AS audit,
            (SELECT count(*) FROM notifications) AS notices,
            (SELECT token_version FROM users WHERE employee_id=$1) AS version`,[legacy.manager])).rows;
        const before = await snapshot();
        const priorAccounts = await snapshots();
        await pool.query(`CREATE FUNCTION fail_employee() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'rollback test'; END $$;
            CREATE CONSTRAINT TRIGGER fail_employee AFTER INSERT ON notifications
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_employee()`);
        const target = "/manager/"+legacy.manager;
        await api(owner,"/employees/"+legacy.manager+"/transfers","POST",{destinationBranchId:second,reason:"Move"},500);
        await api(owner,target+"/deactivate","PATCH",{},500);
        await api(owner,"/manager","POST",{branchId:branch,name:"Rollback",email:randomUUID()+"@example.test"},500);
        assert.deepEqual(await snapshot(),before);
        assert.deepEqual(await snapshots(),priorAccounts);
        const existing = await employeeService.getEmployee(owner,legacy.manager);
        assert.equal(existing.employment_status,"active");
        assert.equal(existing.branch_id,branch);
        assert.equal((await branches(legacy.manager))[0].effective_to,null);
    });
    await t.test("rollback 025 preserves original employees",async () => {
        await runner({...migration,direction:"down",count:8});
        assert.equal((await pool.query("SELECT to_regclass('employee_branch_history') AS h")).rows[0].h,null);
        assert.equal((await pool.query("SELECT 1 FROM employees WHERE id=$1",[legacy.agent])).rowCount,1);
    });
});
