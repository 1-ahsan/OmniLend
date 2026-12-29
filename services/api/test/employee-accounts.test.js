import { transactionalAuthorization } from "./transactional-authorization.js";
import { managementAuthorization } from "./management-authorization.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { runner } from "node-pg-migrate";
import bcrypt from "bcrypt";

test("employee accounts", async t => {
    const dir = mkdtempSync(resolve(".operator-test-"));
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
    await runner({ ...migration, direction: "up", ignorePattern: "(016|024|025|026|027|028|029|030|031|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
    ({ pool } = await import("../src/config/database.js"));
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID(), second = randomUUID();
    const addTenant = (id, client = pool) => client.query(
        "INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')", [id]);
    await addTenant(tenant);
    const initial = randomUUID();
    const ownerId = randomUUID();
    const hash = await bcrypt.hash(initial, 4);
    async function seed(id, tenantId, kind, role) {
        await pool.query(`INSERT INTO users(id,tenant_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,$4,$5,id FROM roles WHERE name=$6`,
            [id,tenantId,id + "@example.test",hash,kind,role]);
        return id + "@example.test";
    }
    const ownerEmail = await seed(ownerId,tenant,"tenant_owner","OWNER");
    await runner({ ...migration, direction: "up" });
    await addTenant(other);
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    await pool.query(`INSERT INTO branches(id,tenant_id,branch_name,code)
        VALUES ($1,$3,'First','A'), ($2,$3,'Second','B')`, [branch, second, tenant]);


    const secrets = [hash, initial];
    const output = [];
    for (const method of ["log","info","warn","error","debug"]) {
        t.mock.method(console,method,(...args)=>output.push(args));
    }
    async function request(path, token, method = "GET", body, status = 200) {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;
        const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
        const racing = status === null;
        if (!racing) assert.equal(res.status, status, method + " " + path + " returned " + res.status);
        const payload = await res.json();
        if (res.status >= 400) {
            assert.ok(payload.message && !payload.data);
            assert.ok(secrets.every(secret => !JSON.stringify(payload).includes(secret)));
        }
        const { data } = payload;
        if (data?.accessToken || data?.temporaryPassword) {
            assert.equal(res.headers.get("cache-control"), "no-store");
            secrets.push(data.accessToken ?? data.temporaryPassword);
        }
        return racing ? res.status : data;
    }
    const login = (email,password,status) => request("/auth/login", null, "POST", { email,password }, status);
    const session = await login(ownerEmail,initial);
    assert.equal(session.mustChangePassword, false);
    const owner = session.accessToken;
    const outsider = (await login(await seed(randomUUID(),other,"tenant_owner","OWNER"),initial)).accessToken;
    const org = "/organization-policies/";
    const post = (url,body) => request(url,owner,"POST",body,201);
    const designations = (await pool.query("SELECT id,system_code FROM employee_designations WHERE tenant_id=$1",[tenant])).rows;
    const designationId = designations.find(d=>d.system_code==="DATA_OPERATOR").id;
    const clerk = await post(org+"designations",{name:"Clerk"});
    const range = { minSalary:0,maxSalary:100 };
    await post(org+"salary-policies",range);
    for (const d of designations.filter(d=>["DATA_OPERATOR","BRANCH_MANAGER"].includes(d.system_code))) {
        await post(org+"salary-policies",{...range,designationId:d.id});
    }
    const issue = branchId => post("/employees",{branchId,designationId,name:"Operator",salary:20,
        email:randomUUID()+"@example.test"});
    const op = await issue(branch);
    const remote = await issue(second);
    const ordinary = await post("/employees",{branchId:branch,designationId:clerk.id,name:"Clerk",salary:20});
    const manager = await post("/manager",{branchId:branch,name:"Manager",email:randomUUID()+"@example.test",salary:30});
    async function replace(row, password = randomUUID()) {
        const restricted = await login(row.email,row.temporaryPassword);
        assert.ok(restricted.mustChangePassword);
        const session = await request("/auth/replace-password",restricted.accessToken,"POST",{newPassword:password});
        return session.accessToken;
    }
    const managerPassword = randomUUID();
    const assigned = await replace(manager, managerPassword);
    const path = "/employees/"+op.id;
    const reset = (token=owner,status=200) => request(path+"/reset-password",token,"PATCH",{},status);
    const state = async (account,eligible,replace,employment="active") => {
        const data = await request(path,owner);
        assert.deepEqual([data.account_status,data.login_eligible,data.must_change_password,data.employment_status],
            [account,eligible,replace,employment]);
        assert.ok(!/password_hash|temporaryPassword|accessToken|token_version/.test(JSON.stringify(data)));
        assert.ok("salary_violation" in data);
    };
    const change = sql => pool.query("UPDATE users SET "+sql+" WHERE employee_id=$1 AND tenant_id=$2",[op.id,tenant]);
    const current = async () => (await pool.query("SELECT id,token_version,password_hash FROM users WHERE employee_id=$1",[op.id])).rows[0];
    const accountId = (await current()).id;
    const events = async () => {
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE entity_id=$1 AND action='account.password_reset'",[accountId])).rows;
        const notices = (await pool.query("SELECT * FROM notifications WHERE entity_id=$1 AND type='account.password_reset'",[accountId])).rows;
        assert.equal(logs.length,notices.length);
        for (const log of logs) {
            const n = notices.find(n=>n.deduplication_key==="operator-reset-"+log.id);
            assert.ok(n && n.metadata.important && log.metadata.important && n.created_at);
            assert.equal(n.tenant_id,tenant);
            assert.equal(n.recipient_user_id,ownerId);
            assert.equal(n.actor_user_id,log.actor_user_id);
            for (const id of [op.id,branch,log.actor_user_id]) assert.ok(n.message.includes(id));
        }
        return logs;
    };

    await t.test("details respect scope and listing stays unchanged",async()=>{
        await state("active",true,true);
        assert.equal((await request(path,assigned)).account_status,"active");
        const list = await request("/employees",owner);
        assert.ok(list.items.every(e=>!("account_status" in e)));
        const row = await request("/employees/"+ordinary.id,owner);
        assert.deepEqual([row.account_status,row.login_eligible,row.must_change_password],[null,false,null]);
        await request("/employees/"+ordinary.id+"/reset-password",owner,"PATCH",{},409);
        for (const [url,token] of [[path,outsider],["/employees/"+remote.id,assigned],["/employees/"+manager.id,assigned]]) {
            await request(url,token,"GET",undefined,404);
            await request(url+"/reset-password",token,"PATCH",{},404);
        }
        await reset(null,401);
        await request(path+"/reset-password",owner,"PATCH",{password:initial},400);
        for (const code of ["employee:reset-password","operator:reset-password"]) {
            const {rows:[grant]} = await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
                WHERE r.id=rp.role_id AND p.id=rp.permission_id AND r.name='MANAGER' AND p.code=$1 RETURNING rp.*`,[code]);
            try { await reset(assigned,403); }
            finally { await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",[grant.role_id,grant.permission_id]); }
        }
        assert.equal((await events()).length,0);
    });

    await t.test("locked, inactive, deleted, mismatched and missing accounts",async()=>{
        for (const status of ["locked","inactive"]) {
            await change("status='"+status+"'");
            await reset(owner,409);
            await state(status,false,true);
        }
        await change("status='active',deleted_at=now()");
        await state(null,false,null);
        await reset(owner,409);
        await change("deleted_at=NULL,role_id=(SELECT id FROM roles WHERE name='MANAGER')");
        await state(null,false,null);
        await reset(owner,409);
        await change("role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR')");
        const {rows:[missing]} = await pool.query(`INSERT INTO employees(tenant_id,branch_id,designation_id,name,role)
            VALUES ($1,$2,$3,'Missing','operator') RETURNING id`,[tenant,branch,designationId]);
        const url = "/employees/"+missing.id;
        const row = await request(url,owner);
        assert.deepEqual([row.account_status,row.login_eligible,row.must_change_password],[null,false,null]);
        await request(url+"/reset-password",owner,"PATCH",{},409);
        await assert.rejects(pool.query("UPDATE employees SET designation_id=$1 WHERE id=$2",[clerk.id,op.id]),{code:"23514"});
        assert.equal((await events()).length,0);
    });

    await t.test("manager and owner resets revoke sessions, recover expiry and notify once",async()=>{
        const normal = await replace(op);
        await state("active",true,false);
        await reset(normal,403);
        const before = await current();
        const first = await reset(assigned);
        const after = await current();
        assert.ok(first.mustChangePassword && new Date(first.temporaryPasswordExpiresAt)>new Date());
        secrets.push(before.password_hash,after.password_hash);
        assert.ok(after.token_version>before.token_version && await bcrypt.compare(first.temporaryPassword,after.password_hash));
        await request("/notifications",normal,"GET",undefined,401);
        await state("active",true,true);
        await change("temporary_password_expires_at=now()-interval '1 minute'");
        await state("active",false,true);
        await login(op.email,first.temporaryPassword,401);
        const next = await reset();
        assert.ok(first.temporaryPassword!==next.temporaryPassword);
        await state("active",true,true);
        const logs = await events();
        assert.equal(logs.length,2);
        assert.ok(logs.some(e=>e.actor_user_id===ownerId) && logs.some(e=>e.actor_user_id!==ownerId));
        await replace({...next,email:op.email});
    });

    await t.test("notification failure rolls back credential, audit and version",async()=>{
        const before = await current();
        await pool.query(`ALTER TABLE notifications ADD CONSTRAINT fail_reset CHECK (type <> 'account.password_reset') NOT VALID`);
        try { await reset(owner,500); }
        finally { await pool.query("ALTER TABLE notifications DROP CONSTRAINT fail_reset"); }
        const after = await current();
        assert.ok(before.password_hash===after.password_hash && before.token_version===after.token_version);
        assert.equal((await events()).length,2);
    });

    await t.test("reset and deactivation serialize, then reactivate, terminate and rehire",async()=>{
        const patch = (action,body={})=>request(path+"/"+action,owner,"PATCH",body);
        const [result] = await Promise.all([reset(assigned,null),patch("deactivate")]);
        assert.ok([200,409].includes(result));
        assert.equal((await events()).length,result===200 ? 3 : 2);
        await state("inactive",false,result===200,"inactive");
        await reset(owner,409);
        await patch("reactivate");
        await state("active",true,result===200);
        await patch("terminate",{reason:"End"});
        await state("inactive",false,result===200,"terminated");
        await reset(owner,409);
        await patch("rehire",{branchId:branch,designationId,salary:20,reason:"Return"});
        await state("active",true,true);
        const logged = JSON.stringify(output);
        assert.ok(secrets.every(secret=>!logged.includes(secret)));
        for (const table of ["audit_logs","notifications"]) {
            const serialized = JSON.stringify((await pool.query("SELECT * FROM "+table)).rows);
            assert.ok(secrets.every(secret=>!serialized.includes(secret)));
            assert.ok(!serialized.includes((await current()).password_hash));
        }
    });

    const operatorPassword = randomUUID();
    const remoteToken = await replace(remote, operatorPassword);
    for (const [role, employee, route, password, oldToken, peer] of [
        ["operator", remote, "/employees/", operatorPassword, remoteToken, assigned],
        ["manager", manager, "/manager/", managerPassword, assigned, null]
    ]) {
        await t.test(role + " deactivation revokes business access permanently for prior sessions", async () => {
            const target = route + employee.id;
            const changeStatus = action => request(target + "/" + action, owner, "PATCH", {});
            const activePeer = peer ?? (await login(remote.email, operatorPassword)).accessToken;
            const status = async () => (await pool.query(
                "SELECT id,status,token_version FROM users WHERE tenant_id=$1 AND employee_id=$2",
                [tenant, employee.id])).rows[0];
            const before = await status();
            const product = { name: randomUUID(), company: "Test", model: "Lifecycle" };
            const denied = async () => {
                await request("/product", oldToken, "GET", undefined, 401);
                await request("/product", oldToken, "POST", product, 401);
                await request("/auth/me", oldToken, "GET", undefined, 401);
                await request("/inventory", activePeer);
            };
            await request("/product", oldToken);
            await request(target + "/deactivate", outsider, "PATCH", {}, 404);
            await request("/product", oldToken);
            await changeStatus("deactivate");
            const inactive = await status();
            assert.equal(inactive.status, "inactive");
            assert.ok(inactive.token_version > before.token_version);
            await login(employee.email, password, 401);
            await denied();

            await changeStatus("reactivate");
            const restored = await status();
            assert.equal(restored.id, before.id);
            assert.equal(restored.status, "active");
            assert.ok(restored.token_version > inactive.token_version);
            await denied();
            const fresh = (await login(employee.email, password)).accessToken;
            await request("/product", fresh);
            await request("/product", fresh, "POST", product, 201);
            await request("/product", oldToken, "GET", undefined, 401);
            assert.equal((await pool.query("SELECT id FROM products WHERE tenant_id=$1 AND name=$2",
                [tenant, product.name])).rowCount, 1);
            const { rows } = await pool.query(`SELECT action FROM audit_logs
                WHERE tenant_id=$1 AND entity_id=$2 AND actor_user_id=$3
                AND action IN ('account.deactivated','account.reactivated') ORDER BY action`,
                [tenant, before.id, ownerId]);
            assert.deepEqual(rows.map(row => row.action), ["account.deactivated", "account.reactivated"]);
        });
    }

    await managementAuthorization(t, {
        pool, tenant, branch, second, manager, owner, ordinary, request, reset, current,
        managerToken: (await login(manager.email, managerPassword)).accessToken
    });
    await transactionalAuthorization(t, {
        pool, owner, manager, other, second, branch,
        login: () => login(manager.email, managerPassword),
        operator: (await login(remote.email, operatorPassword)).accessToken
    });
});
