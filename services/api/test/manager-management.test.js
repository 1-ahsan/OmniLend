import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { runner } from "node-pg-migrate";
import bcrypt from "bcrypt";

test("manager management", async t => {
    const dir = mkdtempSync(resolve(".manager-test-"));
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
    async function request(path, token, method = "GET", body, status = 200) {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;
        const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
        if (status === null) return res.status;
        assert.equal(res.status, status, method + " " + path + " returned " + res.status);
        const payload = await res.json();
        if (status >= 400) {
            assert.ok(payload.message && !payload.data);
            assert.ok(secrets.every(secret => !JSON.stringify(payload).includes(secret)));
        }
        const { data } = payload;
        if (data?.accessToken || data?.temporaryPassword) {
            assert.equal(res.headers.get("cache-control"), "no-store");
            secrets.push(data.accessToken ?? data.temporaryPassword);
        }
        return data;
    }
    const login = (email,password,status) => request("/auth/login", null, "POST", { email,password }, status);
    const session = await login(ownerEmail,initial);
    assert.equal(session.mustChangePassword, false);
    const owner = session.accessToken;
    const outsider = (await login(await seed(randomUUID(),other,"tenant_owner","OWNER"),initial)).accessToken;
    const designation = (await pool.query(`SELECT id FROM employee_designations
        WHERE tenant_id=$1 AND system_code='BRANCH_MANAGER'`, [tenant])).rows[0];
    await request("/organization-policies/salary-policies", owner, "POST",
        {designationId: designation.id, minSalary: 0, maxSalary: 50}, 201);
    const input = {name:"Manager", email:randomUUID()+"@example.test", phone:"12345",
        cnic:"1234567890123", salary:"15.00", bonus:"2.00", branchId:branch};
    const created = await request("/manager", owner, "POST", input, 201);
    const path = "/manager/" + created.id;
    const patch = (action, status=200) => request(path+"/"+action, owner, "PATCH", {}, status);
    const details = () => request(path, owner);
    const account = sql => pool.query("UPDATE users SET "+sql+" WHERE employee_id=$1",[created.id]);
    function status(row, employment, stored, eligible, replace) {
        assert.deepEqual([row.employment_status,row.account_status,row.login_eligible,row.must_change_password],
            [employment,stored,eligible,replace]);
    }
    function safe(row, credential=false, detail=false) {
        const blocked = ["password","password_hash","token_version","accessToken","refreshToken",
            "temporary_password_expires_at","termination_reason","terminated_by","terminated_at"];
        if (!detail) blocked.push("salary","bonus","cnic");
        if (!credential) blocked.push("temporaryPassword","temporaryPasswordExpiresAt","mustChangePassword");
        for (const key of blocked) assert.ok(!(key in row),key);
        if (credential) assert.ok(row.temporaryPassword && row.temporaryPasswordExpiresAt && row.mustChangePassword);
    }

    await t.test("owner summary, detailed profile and safe mutation fields", async () => {
        safe(created,true);
        status(created,"active","active",true,true);
        const [summary] = await request("/manager",owner);
        safe(summary);
        status(summary,"active","active",true,true);
        assert.equal(summary.email,input.email);
        const detail = await details();
        safe(detail,false,true);
        for (const key of ["cnic","salary","bonus","phone"]) assert.equal(detail[key],input[key]);
        const updated = await request(path,owner,"PUT",{name:"Updated"});
        safe(updated);
        assert.equal(updated.name,"Updated");
        assert.deepEqual(await request("/manager",outsider),[]);
    });

    await t.test("missing and foreign resources use structured errors", async () => {
        await request("/manager/invalid",owner,"GET",undefined,400);
        await request(path,null,"GET",undefined,401);
        for (const [method,suffix] of [["GET",""],["PUT",""],["PATCH","/deactivate"],
            ["PATCH","/reactivate"],["PATCH","/reset-password"]]) {
            const body = method==="PUT" ? {name:"Other"} : undefined;
            await request(path+suffix,outsider,method,body,404);
            await request("/manager/"+randomUUID()+suffix,owner,method,body,404);
        }
    });

    await t.test("restricted login, mandatory replacement, reset and expiry", async () => {
        const restricted = await login(input.email,created.temporaryPassword);
        assert.equal(restricted.mustChangePassword,true);
        await request(path,restricted.accessToken,"GET",undefined,403);
        const normal = await request("/auth/replace-password",restricted.accessToken,"POST",{newPassword:randomUUID()});
        await request("/manager",normal.accessToken,"GET",undefined,403);
        await request(path+"/reset-password",normal.accessToken,"PATCH",{},403);
        status(await details(),"active","active",true,false);
        const reset = await patch("reset-password");
        safe(reset,true);
        assert.ok(reset.temporaryPassword !== created.temporaryPassword);
        status(reset,"active","active",true,true);
        await account("temporary_password_expires_at=now()-interval '1 minute'");
        status(await details(),"active","active",false,true);
        await login(input.email,reset.temporaryPassword,401);
        await patch("reset-password");
    });

    await t.test("locked accounts survive employment changes and reactivation rolls back", async () => {
        await account("status='locked'");
        status(await details(),"active","locked",false,true);
        await patch("reset-password",409);
        const inactive = await patch("deactivate");
        safe(inactive);
        status(inactive,"inactive","locked",false,true);
        await patch("reactivate",409);
        status(await details(),"inactive","locked",false,true);
        await account("status='inactive'");
        const active = await patch("reactivate");
        safe(active);
        status(active,"active","active",true,true);
        await patch("reactivate",409);
        status(await patch("deactivate"),"inactive","inactive",false,true);
        status(await patch("reactivate"),"active","active",true,true);
        await account("deleted_at=now()");
        status(await details(),"active",null,false,null);
    });

    await t.test("missing account and first credential delivery on reactivation", async () => {
        const email = randomUUID()+"@example.test";
        const {rows:[row]} = await pool.query(`INSERT INTO employees
            (tenant_id,designation_id,name,email,role,employment_status,salary)
            VALUES ($1,$2,'Legacy',$3,'manager','inactive',15) RETURNING id`,[tenant,designation.id,email]);
        await pool.query(`INSERT INTO employee_employment_history
            (tenant_id,employee_id,new_status,effective_at,reason)
            VALUES ($1,$2,'inactive',statement_timestamp(),'migration_baseline')`,[tenant,row.id]);
        const url="/manager/"+row.id;
        status(await request(url,owner),"inactive",null,false,null);
        const restored = await request(url+"/reactivate",owner,"PATCH",{});
        safe(restored,true);
        status(restored,"active","active",true,true);
        assert.ok((await login(email,restored.temporaryPassword)).mustChangePassword);
    });

    const newManager = (branchId = null) => ({name:"Additional",email:randomUUID()+"@example.test",
        branchId,salary:"15.00",bonus:"3.25"});
    const create = body => request("/manager",owner,"POST",body,201);
    const race = (url, method="PATCH", body={}) => request(url,owner,method,body,null);

    await t.test("bonus initialization, protected writes and owner financial audit", async () => {
        for (const bonus of [-1,"1.005","10000000000",null]) {
            await request("/manager",owner,"POST",{...newManager(),bonus},400);
        }
        await request(path,owner,"PUT",{bonus:99},400);
        await request("/employees/"+created.id,owner,"PUT",{bonus:99},400);
        await request("/employees/"+created.id+"/salary",owner,"PATCH",{salary:16,reason:"Review"});
        const {rows} = await pool.query(`SELECT action,old_values,new_values,metadata FROM audit_logs
            WHERE tenant_id=$1 AND entity_id=$2 AND actor_user_id=$3
            AND action IN ('employee.created','employee.salary_changed') ORDER BY action`,
            [tenant,created.id,ownerId]);
        assert.equal(rows.length,2);
        for (const entry of rows) {
            assert.equal(entry.new_values.bonus,"2.00");
            assert.equal(entry.metadata.important,true);
        }
        assert.equal(rows[1].old_values.bonus,"2.00");
        assert.equal(rows[1].new_values.salary,"16.00");
        assert.equal((await pool.query(`SELECT FROM notifications WHERE tenant_id=$1 AND entity_id=$2
            AND recipient_user_id=$3 AND type='employee.salary_changed' AND metadata->>'important'='true'`,
            [tenant,created.id,ownerId])).rowCount,1);
    });

    await t.test("password reset racing deactivation leaves no usable session", async () => {
        const manager = await create(newManager());
        const url = "/manager/"+manager.id;
        const token = (await login(manager.email,manager.temporaryPassword)).accessToken;
        const [reset,disabled] = await Promise.all([race(url+"/reset-password"),race(url+"/deactivate")]);
        assert.equal(disabled,200);
        assert.ok([200,409].includes(reset));
        status(await request(url,owner),"inactive","inactive",false,true);
        await request("/auth/replace-password",token,"POST",{newPassword:randomUUID()},401);
        await login(manager.email,manager.temporaryPassword,401);
        const {rows:[result]} = await pool.query(`SELECT u.token_version,
            (SELECT count(*)::int FROM audit_logs a WHERE a.tenant_id=u.tenant_id
             AND a.entity_id=u.id AND a.action='account.password_reset') AS resets
            FROM users u WHERE u.tenant_id=$1 AND u.employee_id=$2`,[tenant,manager.id]);
        assert.equal(result.resets,reset===200 ? 1 : 0);
        assert.ok(result.token_version>0);
        for (const action of ["reactivate","deactivate"]) {
            const change = () => race(url+"/"+action);
            assert.deepEqual((await Promise.all([change(),change()])).sort(),[200,409]);
        }
        status(await request(url,owner),"inactive","inactive",false,true);
    });

    await t.test("initial assignment serializes with branch deactivation and deletion", async () => {
        for (const remove of [false,true]) {
            const {rows:[target]} = await pool.query(`INSERT INTO branches(tenant_id,branch_name,code)
                VALUES ($1,'Target',$2) RETURNING id`,[tenant,remove ? "DEL" : "OFF"]);
            const manager = await create(newManager());
            const url = "/employees/"+manager.id;
            const [assigned,changed] = await Promise.all([
                race(url+"/assign-branch","PATCH",{branchId:target.id}),
                race("/branch/"+target.id+(remove ? "" : "/inactive"),remove ? "DELETE" : "PATCH")
            ]);
            assert.deepEqual([assigned,changed],assigned===200 ? [200,409] : [404,200]);
            const history = await request(url+"/branch-history",owner);
            assert.equal(history.length,assigned===200 ? 1 : 0);
            assert.equal((await request("/manager/"+manager.id,owner)).branch_id,
                assigned===200 ? target.id : null);
        }
    });

    await t.test("manager permissions and employment history survive termination and rehire", async () => {
        const manager = await create(newManager());
        const url = "/manager/"+manager.id;
        const employee = "/employees/"+manager.id;
        for (const [action,method,suffix] of [["create","POST",""],["view","GET",""],
            ["update","PUT",""],["reset-password","PATCH","/reset-password"],
            ["deactivate","PATCH","/deactivate"],["reactivate","PATCH","/reactivate"]]) {
            const {rows:[grant]} = await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
                WHERE rp.role_id=r.id AND r.name='OWNER' AND rp.permission_id=p.id AND p.code=$1
                RETURNING rp.*`,["manager:"+action]);
            try {
                await request(action==="create" ? "/manager" : url+suffix,owner,method,undefined,403);
                if (action==="view") await request("/manager",owner,"GET",undefined,403);
            } finally {
                await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",
                    [grant.role_id,grant.permission_id]);
            }
        }
        await request(employee+"/terminate",owner,"PATCH",{reason:"Departure"});
        const terminated = await request(url,owner);
        safe(terminated,false,true);
        status(terminated,"terminated","inactive",false,true);
        await request(url+"/reactivate",owner,"PATCH",{},409);
        await request(url+"/reset-password",owner,"PATCH",{},409);
        await login(manager.email,manager.temporaryPassword,401);
        const rehired = await request(employee+"/rehire",owner,"PATCH",
            {branchId:second,designationId:designation.id,salary:"15.00",reason:"Return"});
        assert.ok(rehired.temporaryPassword && rehired.temporaryPassword!==manager.temporaryPassword);
        const history = await request(employee+"/history",owner);
        assert.deepEqual(history.map(h=>h.new_status),["active","terminated","active"]);
        assert.equal(history[1].changed_by,ownerId);
        assert.equal(history[1].reason,"Departure");
        assert.ok(history[1].effective_at);
        await request(employee+"/history",outsider,"GET",undefined,404);
        await request(url+"/deactivate",owner,"PATCH",{});
    });

    await t.test("concurrent creation respects the final branch capacity slot", async () => {
        await request("/organization-policies/manager-limits",owner,"POST",{maxActiveManagers:1},201);
        const attempt = () => race("/manager","POST",newManager(second));
        assert.deepEqual((await Promise.all([attempt(),attempt()])).sort(),[201,409]);
        assert.equal((await pool.query(`SELECT FROM employees WHERE tenant_id=$1 AND branch_id=$2
            AND role='manager' AND employment_status='active'`,[tenant,second])).rowCount,1);
    });

    await t.test("audit and notification records contain no credentials", async () => {
        for (const table of ["audit_logs","notifications"]) {
            const {rows} = await pool.query("SELECT * FROM "+table+" WHERE tenant_id=$1",[tenant]);
            assert.ok(rows.length);
            const serialized = JSON.stringify(rows);
            assert.ok(secrets.every(secret => !serialized.includes(secret)));
        }
    });
});
