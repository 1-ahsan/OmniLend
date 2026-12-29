import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("vendor management", async t => {
    const dir = mkdtempSync(resolve(".vendor-test-"));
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
    const operator = await account(tenant,"tenant_user","DATA_OPERATOR",legacy.operator);
    await runner({ ...migration, direction: "up", ignorePattern: "(016|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
    const row = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
    const old = await row("INSERT INTO vendors(tenant_id,name) VALUES ($1,'Legacy') RETURNING *",[tenant]);
    const purchase = await row(`INSERT INTO purchases(tenant_id,branch_id,vendor_id,operator_id,total_amount)
        VALUES ($1,$2,$3,$4,150) RETURNING *`,[tenant,second,old.id,legacy.operator]);
    const payment = await row(`INSERT INTO vendor_payments(tenant_id,branch_id,vendor_id,received_by,purchase_id,amount,payment_method)
        VALUES ($1,$2,$3,$4,$5,25,'cash') RETURNING *`,[tenant,second,old.id,legacy.operator,purchase.id]);
    await runner({ ...migration, direction: "up" });

    await t.test("upgrade, rollback and replay preserve history", async () => {
        await runner({ ...migration, direction: "down", count: 1 });
        assert.deepEqual(await row("SELECT * FROM vendors"), old);
        await runner({ ...migration, direction: "up" });
        assert.deepEqual(await row("SELECT * FROM purchases"), purchase);
        assert.deepEqual(await row("SELECT * FROM vendor_payments"), payment);
        const vendor = await row("SELECT * FROM vendors");
        assert.equal(vendor.vendor_code, "VND-000001");
        for (const key of ["contact","contact_person","location","created_by"]) assert.equal(vendor[key], null);
        await assert.rejects(pool.query("UPDATE vendors SET vendor_code='changed'"), { code: "23514" });
        await assert.rejects(pool.query("INSERT INTO vendors(tenant_id,name) VALUES ($1,'Bad')",[tenant]),
            { code: "23514" });
    });

    const { default: app } = await import("../src/app.js");
    const { vendorService } = await import("../src/modules/procurement/vendor/vendor.module.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/vendors`;
    async function api(actor, path = "", method = "GET", data, status = 200) {
        const response = await fetch(base + path, { method, headers: {
            Authorization: "Bearer " + (actor ? new TokenService().generateAccessToken(actor) : "invalid"),
            "Content-Type": "application/json"
        }, body: JSON.stringify(data) });
        const result = await response.json();
        assert.equal(response.status, status, method + " " + path + " " + JSON.stringify(result));
        return result;
    }
    const input = { name: "  Supplier  ", contactPerson: "Ali", phone: "0300-1234567",
        address: "Main Road", email: "A@EXAMPLE.TEST", cnicNtn: "12345-1234567-1" };
    const path = "/" + old.id;
    await t.test("role permissions, isolation and validation", async () => {
        await api(null,"","GET",undefined,401);
        for (const [url,method] of [["","POST"],[path,"PUT"],[path+"/deactivate","PATCH"],[path+"/reactivate","PATCH"]])
            await api(operator,url,method,input,403);
        await api(outsider,path,"GET",undefined,404);
        await api(outsider,path,"PUT",input,404);
        await api(outsider,path+"/deactivate","PATCH",{},404);
        assert.equal((await api(outsider)).pagination.total,0);
        for (const bad of [{ name:" " },{ phone:"12" },{ email:"bad" },{ contactPerson:null },
            { address:"" },{ cnicNtn:"abc" },{ balance:1 },{ tenantId:other }])
            await api(owner,"","POST",{ ...input,...bad },400);
        for (const field of ["id","vendorCode","tenantId","createdBy","isActive","updatedAt","createdAt","openingBalance"])
            await api(manager,path,"PUT",{ [field]:true },400);
        for (const url of ["/bad","?page=0","?limit=101","?status=bad"]) await api(owner,url,"GET",undefined,400);
        const updated = await api(manager,path,"PUT",{ notes:"legacy" });
        assert.equal(updated.data.contactPerson,null);
    });

    const created = await api(manager,"","POST",input,201);
    const id = created.data.id, url = "/" + id;
    const actor = { ...owner, role:"OWNER", branchId:null, employeeId:null,
        mustChangePassword:false, exp:Math.floor(Date.now()/1000)+600 };
    await t.test("tenant-wide access, partial updates, lifecycle and audit", async () => {
        assert.equal(created.data.vendorCode,"VND-000002");
        assert.equal(created.data.createdBy,manager.id);
        assert.equal(created.data.phone,"03001234567");
        assert.equal(created.data.email,"a@example.test");
        assert.equal((await api(operator,url)).data.name,"Supplier");
        const updated = await api(owner,url,"PUT",{ city:" Lahore ", email:null });
        assert.equal(updated.data.email,null);
        assert.equal(updated.data.phone,created.data.phone);
        assert.equal(updated.data.city,"Lahore");
        await api(manager,url+"/deactivate","PATCH");
        await api(owner,url+"/deactivate","PATCH",{},409);
        assert.equal((await api(operator,url)).data.isActive,false);
        assert.equal((await api(operator,"?status=inactive&q=Ali")).pagination.total,1);
        assert.equal((await api(owner,"?status=active&q=Supplier")).pagination.total,0);
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            await client.query("SELECT FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,branch]);
            await assert.rejects(vendorService.forNewPurchase(actor,id,client),{ statusCode:409 });
            await vendorService.create(actor,{ ...input,name:"Cancelled" },client);
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
        assert.equal((await api(owner,"?q=Cancelled")).pagination.total,0);
        await api(owner,url+"/reactivate","PATCH");
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE tenant_id=$1 AND entity_id=$2 ORDER BY created_at",
            [tenant,id])).rows;
        assert.deepEqual(logs.map(log => log.action),["vendor.created","vendor.updated","vendor.deactivated","vendor.reactivated"]);
        assert.equal(logs[0].actor_user_id,manager.id);
        assert.equal(logs[0].branch_id,branch);
        assert.equal(logs[1].old_values.city,null);
        assert.equal(logs[1].new_values.city,"Lahore");
    });

    await t.test("concurrent codes and stable pagination", async () => {
        const results = await Promise.all(Array.from({ length:12 },(_,i) => api(i%2 ? manager : owner,"","POST",input,201)));
        assert.deepEqual(results.map(r => r.data.vendorCode).sort(),
            results.map((_,i) => "VND-" + String(i+3).padStart(6,"0")));
        assert.equal((await api(outsider,"","POST",input,201)).data.vendorCode,"VND-000001");
        const first = await api(operator,"?q=0300123&limit=7");
        const next = await api(operator,"?q=0300123&limit=7&page=2");
        assert.equal(first.pagination.total,13);
        assert.equal(first.data.length,7);
        assert.equal(new Set([...first.data,...next.data].map(v => v.id)).size,13);
        assert.equal((await api(owner,"?q=VND-000002")).data[0].id,id);
    });

    await t.test("audit failure rolls back profile and counter", async () => {
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_vendor CHECK (entity_type <> 'vendor') NOT VALID");
        await api(owner,url,"PUT",{ name:"Lost" },500);
        await api(owner,"","POST",input,500);
        assert.equal((await api(owner,url)).data.name,"Supplier");
        await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_vendor");
        assert.equal((await api(manager,"","POST",input,201)).data.vendorCode,"VND-000015");
        await pool.query(`DELETE FROM role_permissions WHERE permission_id IN
            (SELECT id FROM permissions WHERE code='vendor:create')`);
        await api(owner,"","POST",input,403);
        await assert.rejects(vendorService.create(actor,input),{ statusCode:403 });
    });
});
