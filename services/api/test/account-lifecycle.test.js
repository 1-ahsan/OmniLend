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
import bcrypt from "bcrypt";
import TemporaryPassword from "../src/system-foundations/users/Infrastructure/Security/TemporaryPassword.js";

function assertTemporaryPassword(password) {
    assert.ok(typeof password === "string" && password.length === 12);
    assert.ok(!/[O0Ilo1]/.test(password));
    assert.ok(/[A-Z]/.test(password) && /[a-z]/.test(password));
    assert.ok(/[2-9]/.test(password) && /[!@#$%&*?]/.test(password));
}

test("temporary passwords meet complexity requirements on every draw", () => {
    const generator = new TemporaryPassword();
    for (let i = 0; i < 1000; i++) assertTemporaryPassword(generator.generate());
});

test("account lifecycle", async t => {
    const dir = mkdtempSync(resolve(".account-test-"));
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
    const { userService } = await import("../src/system-foundations/users/index.js");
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
        const { data } = await res.json();
        if (data?.temporaryPassword !== undefined) assertTemporaryPassword(data.temporaryPassword);
        if (data?.accessToken || data?.temporaryPassword) {
            assert.equal(res.headers.get("cache-control"), "no-store");
            secrets.push(data.accessToken ?? data.temporaryPassword);
        }
        return data;
    }
    const login = (email,password,status) => request("/auth/login", null, "POST", { email,password }, status);
    const inbox = (token,status) => request("/notifications", token, "GET", undefined, status);
    const session = await login(ownerEmail,initial);
    assert.equal(session.mustChangePassword, false);
    const owner = session.accessToken;
    const actor = { ...session.user, token_version: 0 };
    const outsider = (await login(await seed(randomUUID(),other,"tenant_owner","OWNER"),initial)).accessToken;
    const admin = (await login(await seed(randomUUID(),null,"platform_admin","SUPER_ADMIN"),initial)).accessToken;
    await t.test("owner onboarding requires platform tenant creation permission and a random first password", async () => {
        await pool.query(`INSERT INTO permissions(code,description) VALUES ('tenant:create','Fixture') ON CONFLICT DO NOTHING`);
        await pool.query(`INSERT INTO role_permissions(role_id,permission_id)
            SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='SUPER_ADMIN'
            AND p.code='tenant:create' ON CONFLICT DO NOTHING`);
        const data = { businessName:"Test", ownerName:"Test owner", ownerPhone:"03000000000",
            email:randomUUID()+"@example.test", ownerCnic:"00000-0000000-0", headOfficeAddress:"Test",
            packageType:"BASIC", subscriptionDue:"2099-12-31" };
        await request("/tenant",owner,"POST",data,403);
        const created = await request("/tenant",admin,"POST",data,201);
        assert.ok(!created.temporaryPassword.includes(data.ownerPhone));
        const restricted = await login(data.email,created.temporaryPassword);
        assert.ok(restricted.mustChangePassword);
        await inbox(restricted.accessToken,403);
        const authenticated = await request("/auth/replace-password",restricted.accessToken,"POST",{newPassword:randomUUID()});
        await inbox(authenticated.accessToken);
    });
    const create = branchId => request("/manager", owner, "POST", {
        branchId, name: "Example", email: randomUUID() + "@example.test", salary: "15.00", password: initial
    }, 201);
    const managerDesignation = (await pool.query("SELECT id FROM employee_designations WHERE tenant_id=$1 AND system_code='BRANCH_MANAGER'",[tenant])).rows[0];
    const initialPolicy = await request("/organization-policies/salary-policies",owner,"POST",
        {designationId:managerDesignation.id,minSalary:0,maxSalary:50},201);
    const first = await create(branch);
    const path = "/manager/" + first.id;
    const patch = (action, status, token = owner) => request(path + "/" + action, token, "PATCH", {}, status);
    const replace = (token,newPassword,status) => request("/auth/replace-password",token,"POST",{newPassword},status);
    const change = (token,currentPassword,newPassword,status) =>
        request("/auth/change-password",token,"POST",{currentPassword,newPassword},status);
    const account = async () => (await pool.query("SELECT * FROM users WHERE employee_id=$1",[first.id])).rows[0];
    const password = randomUUID(), next = randomUUID();
    secrets.push(password,next);
    let normal;
    await t.test("temporary hash, one-time delivery, no-store and legacy token rejection", async () => {
        const row = await account();
        secrets.push(row.password_hash);
        assert.ok(first.temporaryPassword !== initial);
        assert.ok(await bcrypt.compare(first.temporaryPassword,row.password_hash));
        assert.ok(row.must_change_password && row.temporary_password_expires_at > new Date());
        const details = await request(path,owner);
        const { must_change_password, ...profile } = details;
        assert.equal(must_change_password, true);
        assert.ok(!/password/i.test(JSON.stringify(profile)));
        assert.ok(!JSON.stringify(profile).includes(first.temporaryPassword));
        assert.ok(!JSON.stringify(await userService.getUserById(row.id,tenant)).includes(row.password_hash));
        await login(first.email,initial,401);
        await inbox(new TokenService().generateAccessToken({ id: ownerId, tenantId: tenant, accountType: "tenant_owner" }),401);
    });
    await t.test("restricted access, replacement, normal change and version checks", async () => {
        const restricted = await login(first.email,first.temporaryPassword);
        assert.ok(restricted.mustChangePassword);
        const token = restricted.accessToken;
        await inbox(token,403);
        await request("/organization-policies/designations",token,"GET",undefined,403);
        await change(token,first.temporaryPassword,password,403);
        await replace(token,first.temporaryPassword,400);
        await replace(token,"short",400);
        const changed = await replace(token,password);
        assert.equal(changed.mustChangePassword,false);
        await inbox(token,401);
        await inbox(changed.accessToken);
        const row = await account();
        assert.ok(row.password_changed_at && !row.must_change_password && !row.temporary_password_expires_at);
        await change(changed.accessToken,initial,next,401);
        normal = (await change(changed.accessToken,password,next)).accessToken;
        await inbox(changed.accessToken,401);
        await inbox(normal);
        await login(first.email,password,401);
    });
    await t.test("private management, scoped operator provisioning and reset", async () => {
        await patch("deactivate",403,normal);
        await patch("reset-password",403,admin);
        await patch("reset-password",404,outsider);
        await request(path,owner,"DELETE",undefined,404);
        await request(path,owner,"PUT",{employmentStatus:"inactive"},400);
        await request(path,owner,"PUT",{role:"operator"},400);
        const manager = new TokenService().verifyAccessToken(normal);
        const operator = randomUUID(), remote = randomUUID();
        await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id)
            SELECT x.id,$3,x.branch_id,'Staff','operator',d.id FROM employee_designations d
            CROSS JOIN (VALUES ($1::uuid,$4::uuid),($2::uuid,$5::uuid)) x(id,branch_id)
            WHERE d.tenant_id=$3 AND d.system_code='DATA_OPERATOR'`, [operator,remote,tenant,branch,second]);
        const email = randomUUID() + "@example.test";
        const credentials = await userService.createEmployeeAccount(manager,operator,email);
        assertTemporaryPassword(credentials.temporaryPassword);
        const temp = await login(email,credentials.temporaryPassword);
        const opToken = (await replace(temp.accessToken,randomUUID())).accessToken;
        await patch("reset-password",403,opToken);
        await assert.rejects(userService.createEmployeeAccount(manager,remote,randomUUID()+"@example.test"), {statusCode:403});
        await assert.rejects(userService.resetTemporaryPassword(manager,first.id), {statusCode:403});
        await assert.rejects(userService.invalidateSessions(manager,first.id), {statusCode:403});
        await userService.invalidateSessions(actor,operator);
        await inbox(opToken,401);
        const reset = await userService.resetTemporaryPassword(actor,operator);
        assertTemporaryPassword(reset.temporaryPassword);
        assert.ok((await login(email,reset.temporaryPassword)).mustChangePassword);
        await inbox(opToken,401);
    });
    await t.test("reset, expiry and reassignment immediately revoke sessions", async () => {
        const reset = await patch("reset-password");
        assert.ok(reset.temporaryPassword !== first.temporaryPassword);
        await inbox(normal,401);
        await login(first.email,next,401);
        const limited = await login(first.email,reset.temporaryPassword);
        await pool.query("UPDATE users SET temporary_password_expires_at=now()-interval '1 minute' WHERE employee_id=$1",[first.id]);
        await login(first.email,reset.temporaryPassword,401);
        await replace(limited.accessToken,password,401);
        const fresh = await patch("reset-password");
        const again = await login(first.email,fresh.temporaryPassword);
        normal = (await replace(again.accessToken,next)).accessToken;
        await request(path,owner,"PUT",{ branchId: second },400);
        await request("/employees/"+first.id+"/transfers",owner,"POST",{destinationBranchId:second,reason:"Move"},201);
        await makeDue(pool);
        await inbox(normal,401);
        const { transferProcessor } = await import("../src/modules/organization-management/employee/index.js");
        assert.equal((await transferProcessor.runOnce())[0].status,"completed");
        await inbox(normal,401);
        const current = await login(first.email,next);
        assert.equal(current.user.branchId,second);
        normal = current.accessToken;
    });
    await t.test("concurrent session reads respect uncommitted account and employment changes", async () => {
        const { PostgresAuthRepository } = await import("../src/system-foundations/authentication/infrastructure/repositories/PostgresAuthRepository.js");
        const auth = new PostgresAuthRepository();
        const claims = new TokenService().verifyAccessToken(normal);
        const writer = await pool.connect();
        try {
            for (const update of [
                "UPDATE users SET status='inactive' WHERE employee_id=$1",
                "UPDATE employees SET employment_status='inactive' WHERE id=$1"
            ]) {
                await writer.query("BEGIN");
                try {
                    await writer.query(update, [first.id]);
                    assert.equal(await auth.session(claims, writer), null);
                    assert.ok(await auth.session(claims));
                } finally {
                    await writer.query("ROLLBACK");
                }
                assert.ok(await auth.session(claims, writer));
            }
        } finally {
            writer.release();
        }
    });
    await t.test("locked, deleted, inactive, role and terminated employee checks", async () => {
        for (const [table,invalid,valid] of [
            ["users","status='locked'","status='active'"],["users","status='inactive'","status='active'"],
            ["users","deleted_at=now()","deleted_at=NULL"],["employees","employment_status='inactive'","employment_status='active'"],
            ["employees",
                "role='agent',designation_id=(SELECT id FROM employee_designations WHERE tenant_id=employees.tenant_id AND system_code='SALES_AGENT')",
                "role='manager',designation_id=(SELECT id FROM employee_designations WHERE tenant_id=employees.tenant_id AND system_code='BRANCH_MANAGER')"],["employees","employment_status='terminated'","employment_status='active'"]
        ]) {
            const key = table === "users" ? "employee_id" : "id";
            await pool.query(`UPDATE ${table} SET ${invalid} WHERE ${key}=$1`,[first.id]);
            await inbox(normal,401);
            await login(first.email,next,401);
            if (invalid.includes("terminated")) await patch("reactivate",409);
            await pool.query(`UPDATE ${table} SET ${valid} WHERE ${key}=$1`,[first.id]);
        }
        await inbox(normal,401);
        normal = (await login(first.email,next)).accessToken;
    });
    await t.test("history preservation, salary and capacity checks, concurrent reactivation", async () => {
        const another = await create(second);
        const unassigned = await create(null);
        await request("/manager/" + unassigned.id + "/deactivate",owner,"PATCH",{});
        await request("/manager/" + unassigned.id + "/reactivate",owner,"PATCH",{});
        await patch("deactivate");
        await inbox(normal,401);
        assert.equal((await account()).status,"inactive");
        assert.equal((await request(path,owner)).employment_status,"inactive");
        await request("/manager/" + another.id + "/deactivate",owner,"PATCH",{});
        await request("/organization-policies/manager-limits",owner,"POST",{maxActiveManagers:1},201);
        await request("/organization-policies/salary-policies/"+initialPolicy.id,owner,"PUT",
            {minSalary:20,maxSalary:50});
        await patch("reactivate",422);
        for (const id of [first.id,another.id]) await request("/employees/" + id+"/salary",owner,"PATCH",{salary:25,reason:"Compliance"});
        await assert.rejects(pool.query("UPDATE branches SET status='inactive' WHERE id=$1",[second]),{code:"23514"});
        await pool.query("UPDATE employees SET employment_status='inactive' WHERE branch_id=$1 AND role='operator'",[second]);
        await pool.query("UPDATE branches SET status='inactive' WHERE id=$1",[second]);
        await patch("reactivate",404);
        await pool.query("UPDATE branches SET status='active' WHERE id=$1",[second]);
        const results = await Promise.all([first.id,another.id].map(id =>
            request("/manager/" + id + "/reactivate",owner,"PATCH",{},null)));
        assert.deepEqual(results.sort(),[200,409]);
        await inbox(normal,401);
        assert.equal((await pool.query(`SELECT id FROM employees WHERE branch_id=$1
            AND role='manager' AND employment_status='active'`,[second])).rowCount,1);
    });
    await t.test("atomic credential-free events and rollback", async () => {
        const counts = async () => (await pool.query(`SELECT (SELECT count(*) FROM employees) AS employees,
            (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM audit_logs) AS audits,
            (SELECT count(*) FROM notifications) AS notices`)).rows[0];
        const snapshot = await counts();
        const events = JSON.stringify((await pool.query(`SELECT to_jsonb(a) FROM audit_logs a
            UNION ALL SELECT to_jsonb(n) FROM notifications n`)).rows);
        assert.ok(events.includes("account.password_replaced") && events.includes("account.branch_reassigned"));
        assert.ok(secrets.every(secret => !events.includes(secret)));
        await pool.query(`CREATE FUNCTION fail_security() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'rollback test'; END $$;
            CREATE CONSTRAINT TRIGGER fail_security AFTER INSERT ON notifications
            DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_security()`);
        await request("/manager",owner,"POST",{name:"Rollback",email:randomUUID()+"@example.test",salary:25},500);
        assert.deepEqual(await counts(),snapshot);
    });
    await t.test("platform self-service records an isolated audit and revokes prior credentials", async () => {
        const changed = await change(admin,initial,randomUUID());
        await inbox(admin,401);
        await inbox(changed.accessToken);
        const result = await pool.query(`SELECT id FROM audit_logs WHERE tenant_id IS NULL
            AND actor_user_id=entity_id AND action='account.password_changed'`);
        assert.equal(result.rowCount,1);
    });
    await t.test("migration 024 rollback", async () => {
        await runner({ ...migration,direction:"down",count:9 });
        assert.equal((await pool.query("SELECT id FROM audit_logs WHERE tenant_id IS NULL")).rowCount,1);
        await assert.rejects(pool.query(`INSERT INTO audit_logs(action,entity_type,entity_id)
            VALUES ('invalid','test',gen_random_uuid())`), { code: "23514" });
        assert.equal((await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='token_version'")).rowCount,0);
    });
});
