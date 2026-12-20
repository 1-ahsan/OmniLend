import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/security/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("branch management", async t => {
    const dir = mkdtempSync(resolve(".branch-test-"));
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
    await runner({ ...migration, direction: "up", ignorePattern: "(016|025|026|027|028|029|030)_.*" });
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
    for (const role of ["manager","operator"]) {
        legacy[role] = randomUUID();
        await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,salary,bonus,employment_status)
            VALUES ($1,$2,$3,'Legacy',$4,300.15,10.25,$5)`,
            [legacy[role],tenant,role === "operator" ? second : branch,role,"active"]);
    }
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


    await runner({ ...migration,direction:"up" });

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

        return (await response.json()).data;
    }

    const path = "/branch/" + third;
    const row = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
    const create = code => api(owner, "/branch", "POST", { code, branchName: code, tenantId: other }, null);
    await pool.query("UPDATE tenants SET package_type='premium' WHERE id=$1", [tenant]);

    await t.test("authentication, permissions and tenant scope", async () => {
        for (const [method, url, permission] of [
            ["POST","/branch","create"], ["GET","/branch","view"], ["GET","/branch/overview","view"],
            ["GET",path,"view"], ["PUT",path,"update"], ["PATCH",path+"/inactive","update"], ["DELETE",path,"delete"]
        ]) {
            assert.equal((await fetch(base + url, {method})).status, 401);
            await api(manager,url,method,undefined,403);
            const grant = await row(`DELETE FROM role_permissions rp USING roles r, permissions p
                WHERE rp.role_id=r.id AND r.name='OWNER' AND rp.permission_id=p.id AND p.code=$1
                RETURNING rp.*`, ["branch:"+permission]);
            await api(owner,url,method,undefined,403);
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",
                [grant.role_id,grant.permission_id]);
            if (url.startsWith(path)) await api(outsider,url,method,undefined,404);
        }
        assert.equal((await api(owner,"/branch")).length,3);
        assert.equal((await api(owner,"/branch/overview")).totalBranches,3);
        await api(owner,"/branch/"+randomUUID(),"GET",undefined,404);
        await api(owner,"/branch/invalid","GET",undefined,400);
    });

    await t.test("assignment triggers, transitions, audit and rollback", async () => {
        for (const id of [branch,second]) {
            await api(owner,"/branch/"+id+"/inactive","PATCH",undefined,409);
            await api(owner,"/branch/"+id,"DELETE",undefined,409);
        }
        await api(owner,path+"/invalid","PATCH",undefined,400);
        await api(owner,path+"/inactive","PATCH",{reason:" "},400);
        await api(owner,path,"DELETE",{reason:"x".repeat(501)},400);
        await api(owner,path,"PUT",{branchName:"New",tenantId:other});
        await Promise.all([1,2].map(()=>api(owner,path+"/inactive","PATCH",{reason:"  Closed "})));
        const logs = await pool.query("SELECT * FROM audit_logs WHERE entity_id=$1 AND action='branch.deactivated'",[third]);
        assert.equal(logs.rowCount,1);
        const [log] = logs.rows;
        assert.equal(log.actor_user_id,owner.id);
        assert.equal(log.metadata.reason,"Closed");
        assert.equal(log.old_values.status,"active");
        assert.equal(log.new_values.status,"inactive");
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_test CHECK (action <> 'branch.activated') NOT VALID");
        await api(owner,path+"/active","PATCH",undefined,500);
        assert.equal((await api(owner,path)).status,"inactive");
        await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_test");
        await api(owner,path+"/active","PATCH");
    });

    await t.test("unresolved installments block deletion but allow deactivation and settlement",async t =>{
        const customer=randomUUID(), sale=randomUUID();
        await pool.query("INSERT INTO customers(id,tenant_id,name) VALUES ($1,$2,'Buyer')",[customer,tenant]);
        await pool.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,operator_id,status,total_amount)
            VALUES ($1,$2,$3,$4,$5,'approved',10)`,[sale,tenant,third,customer,legacy.operator]);
        await pool.query(`INSERT INTO sale_installments(tenant_id,sale_id,installment_no,due_date,amount)
            VALUES ($1,$2,1,current_date,10)`,[tenant,sale]);
        await api(owner,path+"/inactive","PATCH");
        await api(owner,path,"DELETE",undefined,409);
        await pool.query(`INSERT INTO payments(tenant_id,sale_id,received_by,amount,payment_method)
            VALUES ($1,$2,$3,10,'cash')`,[tenant,sale,legacy.operator]);
        await api(owner,path,"DELETE",undefined,409);
        await pool.query("UPDATE sale_installments SET status='paid' WHERE sale_id=$1",[sale]);
        const vendor=randomUUID(), purchase=randomUUID();
        await pool.query("INSERT INTO vendors(id,tenant_id,name) VALUES ($1,$2,'Supplier')",[vendor,tenant]);
        await pool.query(`INSERT INTO purchases(id,tenant_id,branch_id,vendor_id,operator_id,status,total_amount)
            VALUES ($1,$2,$3,$4,$5,'received',15)`,[purchase,tenant,third,vendor,legacy.operator]);
        await api(owner,path,"DELETE",undefined,409);
        await t.test("only the purchase vendor's payment clears the deletion block", async () => {
            const otherVendor = randomUUID();
            await pool.query("INSERT INTO vendors(id,tenant_id,name) VALUES ($1,$2,'Other supplier')",
                [otherVendor, tenant]);
            const pay = vendorId => pool.query(`INSERT INTO vendor_payments
                (tenant_id,vendor_id,purchase_id,branch_id,received_by,amount,payment_method)
                VALUES ($1,$2,$3,$4,$5,15,'cash')`, [tenant, vendorId, purchase, third, legacy.operator]);
            await pay(otherVendor);
            await api(owner,path,"DELETE",undefined,409);
            assert.equal((await api(owner,path)).status, "inactive");
            await pay(vendor);
        });
        const results=await Promise.all([1,2].map(()=>api(owner,path,"DELETE",{reason:"Settled"},null)));
        assert.deepEqual(results.sort(),[200,404]);
        await api(owner,path,"GET",undefined,404);
        assert.equal((await api(owner,"/branch")).length,2);
        assert.ok(await row(`SELECT FROM notifications WHERE entity_id=$1 AND recipient_user_id=$2
            AND type='branch.deleted' AND metadata->>'important'='true'`,[third,owner.id]));
        assert.ok(await row("SELECT FROM payments WHERE sale_id=$1",[sale]));
        assert.ok(await row("SELECT FROM audit_logs WHERE entity_id=$1 AND action='branch.deleted' AND metadata->>'important'='true'",[third]));
    });

    await t.test("concurrent codes and last slot, including inactive capacity",async()=>{
        assert.deepEqual((await Promise.all([create("X"),create("X")])).sort(),[201,409]);
        const x=await row("SELECT id FROM branches WHERE tenant_id=$1 AND code='X'",[tenant]);
        assert.ok(await row("SELECT FROM audit_logs WHERE entity_id=$1 AND action='branch.created' AND tenant_id=$2",[x.id,tenant]));
        await api(owner,"/branch/"+x.id+"/inactive","PATCH");
        await pool.query("UPDATE tenants SET package_type='standard' WHERE id=$1",[tenant]);
        assert.equal(await create("C"),409);
        assert.equal(await create("Y"),403);
        await api(owner,"/branch/"+x.id+"/active","PATCH");
        await api(owner,"/branch/"+x.id,"DELETE");
        assert.deepEqual((await Promise.all([create("Y"),create("Z")])).sort(),[201,403]);
    });

    await t.test("employee assignment and deletion serialize on the same tenant", async () => {
        const target = await row("SELECT id FROM branches WHERE tenant_id=$1 AND code IN ('Y','Z')",[tenant]);
        const designation = await api(owner,"/organization-policies/designations","POST",{name:"Clerk"},201);
        await api(owner,"/organization-policies/salary-policies","POST",{minSalary:"10.01",maxSalary:"50.05"},201);
        const employee = {branchId:target.id, name:"Clerk", salary:"10.01",
            designationId:designation.id, cnic:"1234567890123"};
        const [assigned,deleted] = await Promise.all([
            api(owner,"/employees","POST",employee,null),
            api(owner,"/branch/"+target.id,"DELETE",undefined,null)
        ]);
        assert.deepEqual([assigned,deleted],assigned===201 ? [201,409] : [404,200]);
        assert.equal(await row(`SELECT FROM employees e JOIN branches b
            ON b.id=e.branch_id AND b.tenant_id=e.tenant_id
            WHERE b.id=$1 AND b.deleted_at IS NOT NULL AND e.employment_status='active'`,[target.id]),undefined);
    });
});
