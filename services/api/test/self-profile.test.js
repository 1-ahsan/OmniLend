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
test("employee identity and self-profile", async t => {
    const dir = mkdtempSync(resolve(".profile-test-"));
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
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID();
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
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'First','A')",[branch,tenant]);

    async function request(path, token, body, status = 200) {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;
        const res = await fetch(base + path, {
            method: body ? "POST" : "GET", headers, body: JSON.stringify(body)
        });
        assert.equal(res.status, status, path + " returned " + res.status);
        if (path.startsWith("/auth/")) assert.equal(res.headers.get("cache-control"), "no-store");
        return (await res.json()).data;
    }
    const login = (email, password) => request("/auth/login", null, { email, password });
    const me = (token, status) => request("/auth/me", token, undefined, status);
    async function grants(id) {
        const { rows } = await pool.query(`
            SELECT p.code FROM users u JOIN role_permissions rp ON rp.role_id=u.role_id
            JOIN permissions p ON p.id=rp.permission_id WHERE u.id=$1`, [id]);
        return [...new Set(rows.map(row => row.code))].sort();
    }
    await me(null, 401);
    const owner = await login(ownerEmail, initial);
    const admin = await login(await seed(randomUUID(), null, "platform_admin", "SUPER_ADMIN"), initial);
    for (const session of [owner, admin]) {
        assert.equal(session.user.fullName, null);
        assert.equal(session.user.designation, null);
        const { id, tenantId, accountType, role } = session.user;
        const permissions = await grants(id);
        assert.deepEqual(session.permissions, permissions);
        assert.deepEqual(await me(session.accessToken), { id, tenantId, accountType, role, permissions });
    }
    const { rows: designations } = await pool.query(
        "SELECT id,name,system_code FROM employee_designations WHERE tenant_id=$1", [tenant]);
    const manager = designations.find(d => d.system_code === "BRANCH_MANAGER");
    const operator = designations.find(d => d.system_code === "DATA_OPERATOR");
    await request("/organization-policies/salary-policies", owner.accessToken,
        { designationId: manager.id, minSalary: 0, maxSalary: 50 }, 201);
    const first = await request("/manager", owner.accessToken, {
        branchId: branch, name: "Example Manager", email: randomUUID() + "@example.test", salary: "15.00"
    }, 201);

    async function authenticate(employee, name, designation) {
        const restricted = await login(employee.email, employee.temporaryPassword);
        assert.deepEqual(restricted.permissions, []);
        await me(restricted.accessToken, 403);
        await request("/product", restricted.accessToken, undefined, 403);
        const password = randomUUID();
        const replaced = await request("/auth/replace-password", restricted.accessToken, { newPassword: password });
        await me(restricted.accessToken, 401);
        const expected = await grants(replaced.user.id);
        assert.deepEqual(replaced.permissions, expected);
        assert.deepEqual((await me(replaced.accessToken)).permissions, expected);
        const nextPassword = randomUUID();
        const changed = await request("/auth/change-password", replaced.accessToken,
            { currentPassword: password, newPassword: nextPassword });
        await me(replaced.accessToken, 401);
        assert.deepEqual(changed.permissions, expected);
        assert.deepEqual((await login(employee.email, nextPassword)).permissions, expected);
        for (const session of [restricted, replaced, changed]) {
            assert.equal(session.user.fullName, name);
            assert.equal(session.user.designation, designation);
            assert.deepEqual(Object.keys(session.user).sort(), [
                "accountType","branchId","designation","email","employeeId","fullName","id",
                "mustChangePassword","role","tenantId"
            ]);
            const claims = new TokenService().verifyAccessToken(session.accessToken);
            for (const key of ["fullName","designation","cnic","salary","bonus","permissions"]) assert.ok(!(key in claims));
        }
        return { ...changed, refresh: () => login(employee.email, nextPassword) };
    }
    const session = await authenticate(first, "Example Manager", manager.name);
    const id = randomUUID(), email = randomUUID() + "@example.test";
    await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id,email)
        VALUES ($1,$2,$3,'Example Operator','operator',$4,$5)`, [id,tenant,branch,operator.id,email]);
    const credentials = await userService.createEmployeeAccount(
        new TokenService().verifyAccessToken(session.accessToken), id, email);
    const staff = await authenticate({ ...credentials, email }, "Example Operator", operator.name);
    await pool.query(`UPDATE employees SET name='Updated Operator', phone='03001234567',
        cnic='1234512345671', joining_date='2024-02-29', salary=15.01, bonus=2.30 WHERE id=$1`, [id]);
    const profile = {
        permissions: await grants(staff.user.id),
        fullName: "Updated Operator", email, phone: "03001234567", cnic: "1234512345671",
        designation: operator.name, joiningDate: "2024-02-29",
        branch: { id: branch, name: "First", code: "A" }, salary: "15.01", bonus: "2.30"
    };
    assert.deepEqual(await me(staff.accessToken), profile);
    assert.deepEqual(await request(`/auth/me?tenantId=${other}&employeeId=${first.id}`, staff.accessToken), profile);
    await t.test("live Manager grants agree with Product middleware", async () => {
        const { accessToken, user } = session;
        const check = async status => {
            const permissions = await grants(user.id);
            const current = await request(`/auth/me?userId=${ownerId}&tenantId=${other}`, accessToken);
            assert.deepEqual(current.permissions, permissions);
            assert.equal(permissions.includes("product:create"), status === 400);
            // Invalid input reaches Product validation only if permission is granted.
            await request("/product", accessToken, {}, status);
        };
        await check(400);
        const { rows: removed } = await pool.query(`
            DELETE FROM role_permissions rp USING users u, permissions p
            WHERE u.id=$1 AND u.role_id=rp.role_id AND p.id=rp.permission_id
                AND p.code='product:create' RETURNING rp.*`, [user.id]);
        await check(403);
        assert.ok((await grants(user.id)).includes("product:view"));
        await request("/product", accessToken);
        const rest = await pool.query(`DELETE FROM role_permissions WHERE role_id=$1 RETURNING *`,
            [removed[0].role_id]);
        await check(403);
        assert.deepEqual((await session.refresh()).permissions, []);
        await request("/product", accessToken, undefined, 403);
        for (const grant of [...removed, ...rest.rows]) {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",
                [grant.role_id, grant.permission_id]);
        }
        await check(400);
    });
    await pool.query("UPDATE employees SET branch_id=NULL WHERE id=$1", [session.user.employeeId]);
    await me(session.accessToken, 401);
    const unassigned = await session.refresh();
    assert.equal((await me(unassigned.accessToken)).branch, null);
    for (const update of ["status='locked'", "status='inactive'", "deleted_at=now()"]) {
        const fresh = await login(ownerEmail, initial);
        await pool.query(`UPDATE users SET ${update} WHERE id=$1`, [ownerId]);
        await me(fresh.accessToken, 401);
        await request("/auth/login", null, { email: ownerEmail, password: initial }, 401);
        await pool.query("UPDATE users SET status='active', deleted_at=NULL WHERE id=$1", [ownerId]);
    }
});
