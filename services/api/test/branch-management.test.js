import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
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
        migrationsTable: "test_migrations", ignorePattern: "(016|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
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


    await runner({ ...migration, direction: "up", ignorePattern: "(016|031|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });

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

        const body = await response.json();
        return status === 400 ? body.message : body.data;
    }

    const path = "/branch/" + third;
    const row = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
    const valid = {
        branchName: "Sector 7", code: "B-7_A.1", branchPhone: "03001234567",
        branchAddress: "12 Main Road", region: "North"
    };
    const create = code => api(owner, "/branch", "POST", { ...valid, code, tenantId: other }, null);
    await pool.query("UPDATE tenants SET package_type='premium' WHERE id=$1", [tenant]);

    await t.test("031 restores only OWNER branch creation and preserves existing grants", async () => {
        const grants = async () => (await pool.query(
            "SELECT role_id, permission_id FROM role_permissions ORDER BY role_id, permission_id"
        )).rows;
        const admin = await account(null, "platform_admin", "SUPER_ADMIN");
        const operator = await account(tenant, "tenant_user", "DATA_OPERATOR", legacy.operator);
        await pool.query(`INSERT INTO role_permissions (role_id, permission_id)
            SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
            WHERE r.name='SUPER_ADMIN' AND p.code='branch:create' ON CONFLICT DO NOTHING`);
        const original = await grants();
        const removed = await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
            WHERE rp.role_id=r.id AND r.name='OWNER'
              AND rp.permission_id=p.id AND p.code='branch:create'`);
        assert.equal(removed.rowCount, 1);
        assert.equal(await create("DENIED"), 403);
        await runner({ ...migration, direction: "up" });
        assert.deepEqual(await grants(), original);
        await runner({ ...migration, direction: "down", count: 1 });
        assert.deepEqual(await grants(), original);
        await runner({ ...migration, direction: "up" });
        assert.deepEqual(await grants(), original);
        for (const actor of [admin, operator, manager]) {
            await api(actor, "/branch", "POST", { code: "DENIED", branchName: "Denied" }, 403);
        }
    });

    await runner({...migration,direction:"up",ignorePattern:"(016|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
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

    await t.test("required fields and shared create/update validation", async () => {
        const labels = {
            branchName: "Branch name", code: "Branch code", branchPhone: "Branch phone",
            branchAddress: "Branch address", region: "Region", openingDate: "Opening date"
        };
        for (const field of Object.keys(valid)) {
            const missing = { ...valid };
            delete missing[field];
            assert.equal(await api(owner, "/branch", "POST", missing, 400), labels[field] + " is required");
        }
        const invalid = {
            branchName: ["123", "A".repeat(151)],
            code: ["-A", "A..B", "A B", "B/", "A".repeat(31)],
            branchPhone: ["123456789", "1".repeat(16), "0300ABC1234", "12+34567890", "0--123456789"],
            branchAddress: ["123", "A".repeat(501)],
            region: ["123", "A".repeat(101)],
            openingDate: ["1900-02-29", "2023-02-29", "2024-04-31", "2024-13-01", "2024-2-1", "0000-01-01"]
        };
        for (const [field, values] of Object.entries(invalid)) {
            if (field !== "openingDate") values.push(null);
            for (const value of [...values, 42, true, [], {}, "   "]) {
                const change = { [field]: value };
                const message = await api(owner, "/branch", "POST", { ...valid, ...change }, 400);
                assert.ok(message.startsWith(labels[field]), message);
                if (field !== "code") assert.equal(await api(owner, path, "PUT", change, 400), message);
            }
        }
        for (const data of [{}, { tenantId: other }, []]) await api(owner, path, "PUT", data, 400);
        assert.equal(await api(owner, path, "PUT", { code: "Changed", region: "East" }, 400),
            "Branch code cannot be updated");
        assert.equal((await api(owner, path)).code, "C");
    });

    await t.test("partial corrections, trimming, leap dates and explicit clearing", async () => {
        const first = await api(owner, path, "PUT", { branchPhone: " +92 300-1234567 " });
        assert.equal(first.branch_phone, "+92 300-1234567");
        assert.equal(first.branch_address, null);
        const corrected = await api(owner, path, "PUT", {
            branchName: " Sector 7 ", branchAddress: " 12 Main Road ", region: " لاہور ",
            openingDate: " 2000-02-29 "
        });
        assert.equal(corrected.branch_phone, first.branch_phone);
        assert.equal(corrected.branch_name, valid.branchName);
        assert.equal(corrected.branch_address, valid.branchAddress);
        assert.equal(corrected.region, "لاہور");
        assert.ok(corrected.opening_date);
        const changed = await api(owner, path, "PUT", { region: " East " });
        assert.equal(changed.region, "East");
        for (const key of ["branch_name", "branch_address", "branch_phone", "opening_date", "code"]) {
            assert.equal(changed[key], corrected[key]);
        }
        assert.equal((await api(owner, path, "PUT", { openingDate: null })).opening_date, null);
    });

    await t.test("numeric codes, normalized conflicts, optional date and maximum lengths", async () => {
        const created = await api(owner, "/branch", "POST", {
            ...valid, code: " 007 ", branchName: " Sector 7 ", tenantId: other
        }, 201);
        assert.equal(created.tenant_id, tenant);
        assert.equal(created.code, "007");
        assert.equal(created.branch_name, valid.branchName);
        assert.equal(created.opening_date, null);
        assert.equal(await create(" 007 "), 409);
        await api(owner, "/branch/" + created.id, "DELETE");
        const max = await api(owner, "/branch", "POST", {
            branchName: "A".repeat(150), code: valid.code.padEnd(30, "1"),
            branchPhone: "+" + "1-".repeat(14) + "1", branchAddress: "A".repeat(500),
            region: "R".repeat(100), openingDate: "2024-02-29"
        }, 201);
        await api(owner, "/branch/" + max.id, "DELETE");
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

    await t.test("unresolved obligations block deactivation and deletion until settlement",async t =>{
        const customer=randomUUID(), sale=randomUUID();
        await pool.query("INSERT INTO customers(id,tenant_id,name) VALUES ($1,$2,'Buyer')",[customer,tenant]);
        await pool.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,operator_id,status,total_amount)
            VALUES ($1,$2,$3,$4,$5,'approved',10)`,[sale,tenant,third,customer,legacy.operator]);
        await pool.query(`INSERT INTO sale_installments(tenant_id,sale_id,installment_no,due_date,amount)
            VALUES ($1,$2,1,current_date,10)`,[tenant,sale]);
        await api(owner,path+"/inactive","PATCH",undefined,409);
        await api(owner,path,"DELETE",undefined,409);
        await pool.query(`INSERT INTO payments(tenant_id,sale_id,received_by,amount,payment_method)
            VALUES ($1,$2,$3,10,'cash')`,[tenant,sale,legacy.operator]);
        await api(owner,path,"DELETE",undefined,409);
        await pool.query("UPDATE sale_installments SET status='paid' WHERE sale_id=$1",[sale]);
        const vendor=randomUUID(), purchase=randomUUID();
        await pool.query("INSERT INTO vendors(id,tenant_id,name,created_by,contact_person,contact,location) VALUES ($1,$2,'Supplier',$3,'Shop','03001234567','City')",[vendor,tenant,owner.id]);
        await pool.query(`INSERT INTO purchases(id,tenant_id,branch_id,vendor_id,operator_id,status,total_amount)
            VALUES ($1,$2,$3,$4,$5,'received',15)`,[purchase,tenant,third,vendor,legacy.operator]);
        await api(owner,path,"DELETE",undefined,409);
        await t.test("only the purchase vendor's payment clears the deletion block", async () => {
            const otherVendor = randomUUID();
            await pool.query("INSERT INTO vendors(id,tenant_id,name,created_by,contact_person,contact,location) VALUES ($1,$2,'Other supplier',$3,'Shop','03001234568','City')",
                [otherVendor, tenant,owner.id]);
            await pool.query(`INSERT INTO vendor_ledger_entries(tenant_id,branch_id,vendor_id,purchase_id,
                source_version,entry_type,credit,transaction_date,description)
                VALUES($1,$2,$3,$4,1,'purchase_received',15,now(),'Test receipt')`,[tenant,third,vendor,purchase]);
            const pay = vendorId => row(`WITH payment AS (
                INSERT INTO vendor_payments(tenant_id,vendor_id,branch_id,received_by,amount,status,created_by,
                    approved_by,approved_at,submitted_at,idempotency_key,request_hash,reference_number)
                VALUES ($1,$2,$3,$4,15,'approved',$5,$5,now(),now(),$6,'test','PAY-000001') RETURNING id)
                INSERT INTO vendor_ledger_entries(tenant_id,branch_id,vendor_id,vendor_payment_id,
                    source_version,entry_type,debit,transaction_date,description)
                SELECT $1,$3,$2,id,1,'payment_approved',15,now(),'Test payment' FROM payment
                RETURNING vendor_payment_id AS id`,[tenant,vendorId,third,legacy.operator,owner.id,randomUUID()]);
            const allocate = (vendorId,id) => pool.query(`INSERT INTO vendor_payment_allocations
                (tenant_id,vendor_id,branch_id,vendor_payment_id,purchase_id,amount,payment_version)
                VALUES($1,$2,$3,$4,$5,15,1)`,[tenant,vendorId,third,id,purchase]);
            const {id:payment}=await pay(vendor);
            await assert.rejects(allocate(otherVendor,payment),{code:"23503"});
            // Net zero still leaves an open purchase and an unapplied advance.
            await api(owner,path,"DELETE",undefined,409);
            await api(owner,path+"/inactive","PATCH",undefined,409);
            await allocate(vendor,payment);
            await api(owner,path+"/inactive","PATCH");
            assert.equal((await api(owner,path)).status, "inactive");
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
