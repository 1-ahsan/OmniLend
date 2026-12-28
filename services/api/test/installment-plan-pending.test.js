import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";
test("branch pending installment plans", async t => {
    const dir = mkdtempSync(resolve(".queue-"));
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
    await runner({ ...migration, direction: "up", ignorePattern: "(016|024|025|026|027|028|029|030|031|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060)_.*" });
    ({ pool } = await import("../src/config/database.js"));
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID();
    const addTenant = (id, client = pool) => client.query(
        "INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')", [id]);
    await addTenant(tenant);
    await addTenant(other);
    await runner({ ...migration, direction: "up" });
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'First','A')",[branch,tenant]);

    const second = randomUUID(), foreign = randomUUID();
    await pool.query(`INSERT INTO branches(id,tenant_id,branch_name,code)
        VALUES ($1,$2,'Second','B'),($3,$4,'Foreign','C')`, [second,tenant,foreign,other]);
    const tokens = new TokenService();
    async function account(role, type, tenantId = tenant, branchId = branch) {
        const id = randomUUID(), email = id + "@example.test";
        const employee = role === "OWNER" ? null : randomUUID();
        if (employee) {
            const manager = role === "MANAGER";
            await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id,email)
                SELECT $1,$2,$3,'Test Employee',$4,id,$5 FROM employee_designations
                WHERE tenant_id=$2 AND system_code=$6`, [employee,tenantId,branchId,
                manager ? "manager" : "operator",email,manager ? "BRANCH_MANAGER" : role]);
        }
        await pool.query(`INSERT INTO users(id,tenant_id,employee_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,$4,'unused',$5,id FROM roles WHERE name=$6`,
            [id,tenantId,employee,email,type,role]);
        return { id, tenantId, accountType: type, token_version: 0, purpose: "access" };
    }
    const manager = await account("MANAGER","tenant_manager");
    const operator = await account("DATA_OPERATOR","tenant_user");
    const owner = await account("OWNER","tenant_owner");
    const outsider = await account("DATA_OPERATOR","tenant_user",other,foreign);
    const token = tokens.generateAccessToken(manager);
    const pending = "/installment-plans/pending";
    async function request(auth = token, status = 200, path = pending, method = "GET", body) {
        const headers = { "Content-Type": "application/json" };
        if (auth) headers.Authorization = "Bearer " + auth;
        const res = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
        const result = await res.json();
        assert.equal(res.status, status, path + " " + result.message);
        if (status === 200) assert.equal(result.success, true);
        return result.data;
    }
    await request(null,401);
    await request(tokens.generateAccessToken(owner),403);
    await request(tokens.generateAccessToken(operator),403);
    await request(tokens.generateAccessToken({ ...manager, iat: 1 }),401);
    assert.deepEqual(await request(), { totalPending: 0, plans: [] });

    const badge = pending + "?actionable=true&limit=1";
    const page = n => request(token,200,badge + "&page=" + n);
    assert.deepEqual((await page(1)).pagination,{page:1,limit:1,total:0,totalPages:0});
    for (const actor of [operator,owner]) await request(tokens.generateAccessToken(actor),403,badge);
    for (const query of ["page=0","limit=101","page=1.5","actionable=yes","limit=1&limit=2"]) {
        await request(token,400,pending + "?" + query);
    }

    async function seed(user, branchId, name) {
        const product = randomUUID(), id = randomUUID();
        await pool.query(`INSERT INTO products(id,tenant_id,name,company,model)
            VALUES ($1,$2,$3,'Company',$3)`, [product,user.tenantId,name]);
        await pool.query(`INSERT INTO installment_plans(id,tenant_id,product_id,created_by_user_id,
            created_branch_id,name,base_amount,monthly_installment,no_of_installments)
            VALUES ($1,$2,$3,$4,$5,$6,1200,100,12)`, [id,user.tenantId,product,user.id,branchId,name]);
        return { id, product };
    }
    await seed(outsider, foreign, "Foreign");
    await seed(operator, second, "Other branch");
    const first = await seed(operator, branch, "First");
    const next = await seed(operator, branch, "Next");
    for (const n of [1,2,3,1]) {
        const result = await page(n);
        assert.deepEqual(result.pagination,{page:n,limit:1,total:2,totalPages:2});
        assert.equal(result.totalPending,2);
        assert.deepEqual(result.plans.map(p=>p.id),[first.id,next.id].slice(n-1,n));
    }
    assert.deepEqual((await request(token,200,pending+"?page=1")).pagination,
        {page:1,limit:20,total:2,totalPages:1});
    assert.deepEqual(await request(token,200,pending+"?actionable=true"),await request());
    const queue = await request(token,200,pending + "?tenantId=" + other + "&branchId=" + second);
    assert.equal(queue.totalPending,2);
    assert.deepEqual(queue.plans.map(p => p.id), [first.id,next.id]);
    const plan = queue.plans[0];
    assert.ok(Date.parse(plan.createdAt));
    assert.deepEqual(plan, {
        id: first.id, productId: first.product, name: "First", productName: "First",
        baseAmount: "1200.00", monthlyInstallment: "100.00", noOfInstallments: 12,
        approvalStatus: "pending", createdByUserId: operator.id, createdByFullName: "Test Employee",
        createdAt: plan.createdAt, updatedAt: plan.createdAt
    });
    const item = "/installment-plans/" + first.id;
    await request(token,200,item + "/reject","PATCH",{ rejectionReason: "Revise" });
    assert.equal((await page(1)).pagination.total,1);
    assert.equal((await request()).totalPending,1);
    await request(tokens.generateAccessToken(operator),200,item,"PUT",{
        name: "Revised", baseAmount: 1200, monthlyInstallment: 100, noOfInstallments: 12
    });
    const revised = await request();
    assert.deepEqual(revised.plans.map(p => p.id), [next.id,first.id]);
    assert.ok(revised.plans[1].updatedAt > plan.createdAt);
    await request(token,200,item + "/approve","PATCH");
    assert.equal((await request()).totalPending,1);
    assert.equal((await page(1)).pagination.total,1);
    const list = await request(token,200,"/product/" + first.product + "/installment-plans");
    assert.equal(list[0].approvalStatus,"approved");

    async function permissions(...actions) {
        await pool.query(`DELETE FROM role_permissions rp USING roles r, permissions p
            WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='MANAGER'
            AND p.code IN ('installment-plan:view','installment-plan:approve','installment-plan:reject')`);
        await pool.query(`INSERT INTO role_permissions(role_id,permission_id)
            SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
            WHERE r.name='MANAGER' AND p.code=ANY($1)`, [actions.map(a => "installment-plan:" + a)]);
    }
    await permissions("view","approve");
    await request();
    await request(token,200,badge);
    await permissions("approve");
    await request(token,403,badge);
    await permissions("approve","reject");
    await request(token,403);
    await permissions("view");
    await request(token,403);
    await request(token,403,badge);
    await permissions("view","reject");
    await request(token,403,badge);
    await request();
    await pool.query(`UPDATE users SET must_change_password=true,
        temporary_password_expires_at=NOW()+interval '1 hour' WHERE id=$1`, [manager.id]);
    async function currentToken(purpose) {
        const { rows } = await pool.query("SELECT token_version FROM users WHERE id=$1",[manager.id]);
        return tokens.generateAccessToken({ ...manager, ...rows[0], purpose });
    }
    await request(await currentToken("replace_password"),403);
    await pool.query(`UPDATE users SET must_change_password=false, temporary_password_expires_at=NULL,
        token_version=token_version+1 WHERE id=$1`, [manager.id]);
    await request(token,401);
    await request(await currentToken("access"));
    await pool.query("UPDATE employees SET branch_id=NULL WHERE id=(SELECT employee_id FROM users WHERE id=$1)",[manager.id]);
    await request(await currentToken("access"),403);
});
