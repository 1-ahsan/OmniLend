import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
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
    await runner({ ...migration, direction: "up", ignorePattern: "(016|024|025|026|027|028|029|030|031|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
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
        const res = await fetch(base + path, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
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
    assert.match(plan.revision, /^[a-f0-9]{64}$/);
    assert.ok(Date.parse(plan.createdAt));
    assert.deepEqual(plan, {
        id: first.id, productId: first.product, name: "First", productName: "First",
        baseAmount: "1200.00", monthlyInstallment: "100.00", noOfInstallments: 12,
        approvalStatus: "pending", createdByUserId: operator.id, createdByFullName: "Test Employee",
        revision: plan.revision, createdAt: plan.createdAt, updatedAt: plan.createdAt
    });
    const item = "/installment-plans/" + first.id;
    await request(token,200,item + "/reject","PATCH",{ expectedRevision: plan.revision, rejectionReason: "Revise" });
    assert.equal((await page(1)).pagination.total,1);
    assert.equal((await request()).totalPending,1);
    await request(tokens.generateAccessToken(operator),200,item,"PUT",{
        name: "Revised", baseAmount: 1200, monthlyInstallment: 100, noOfInstallments: 12
    });
    const revised = await request();
    assert.deepEqual(revised.plans.map(p => p.id), [next.id,first.id]);
    assert.ok(revised.plans[1].updatedAt > plan.createdAt);
    const decision = (status, expectedRevision) =>
        request(token,status,item + "/approve","PATCH",{expectedRevision});
    await decision(400);
    await decision(409,plan.revision);
    await request(token,409,item + "/reject","PATCH",{ expectedRevision: plan.revision, rejectionReason: "Old" });

    // Hold a concurrent edit open until the HTTP decision is blocked on the plan.
    const editor = await pool.connect();
    let attempt;
    try {
        await editor.query("BEGIN");
        await editor.query("UPDATE installment_plans SET monthly_installment=110 WHERE id=$1",[first.id]);
        attempt = decision(409,revised.plans[1].revision);
        const deadline = Date.now() + 5000;
        attempt.catch(() => {}); // Await and propagate the request failure after releasing the lock.
        while (true) {
            await editor.query("SELECT pg_stat_clear_snapshot()");
            const { rowCount } = await editor.query(`SELECT pid FROM pg_stat_activity
                WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))`);
            if (rowCount) break;
            assert.ok(Date.now() < deadline, "Expected approval to wait for the plan lock");
            await new Promise(resolve => setTimeout(resolve, 20));
        }
        await editor.query("COMMIT");
    } finally {
        await editor.query("ROLLBACK");
        editor.release();
        await attempt;
    }
    const latest = await request(token,200,item);
    assert.equal(latest.monthlyInstallment,"110.00");
    assert.equal(latest.approvalStatus,"pending");
    const approved = await decision(200,latest.revision);
    assert.equal(approved.approvedByUserId,manager.id);
    await decision(409,latest.revision);
    assert.equal((await request()).totalPending,1);
    assert.equal((await page(1)).pagination.total,1);
    const list = await request(token,200,"/product/" + first.product + "/installment-plans");
    assert.equal(list[0].approvalStatus,"approved");

    await t.test("PI-03 rejects raw excess digits without changing stored terms or approval history", async () => {
        const collection = "/product/" + first.product + "/installment-plans";
        const raw = (baseAmount, monthly) =>
            `{"name":"Exact","baseAmount":${baseAmount},"monthlyInstallment":${monthly},"noOfInstallments":3}`;
        await request(token,400,collection,"POST",raw("9999999999.9900001","1"));
        await request(token,400,collection,"POST",raw("10000000000","1"));
        await request(token,400,collection,"POST",raw("1",'"0.001"'));
        const created = await request(token,201,collection,"POST",raw("9999999999.99","0.01"));
        assert.equal(created.baseAmount,"9999999999.99");
        assert.equal(created.monthlyInstallment,"0.01");
        const path = "/installment-plans/" + created.id;
        await request(token,400,path,"PUT",raw("1","9999999999.9900001"));
        await request(token,400,path,"PUT",raw("1.000","1"));
        await request(token,400,path,"PUT",raw("1","1e2"));
        assert.deepEqual(await request(token,200,path),created);
        const edited = await request(token,200,path,"PUT",raw('"0.30"','"0.1"'));
        assert.equal(edited.monthlyInstallment,"0.10");
        assert.equal(edited.baseAmount,"0.30");
        await request(token,409,path+"/approve","PATCH",{expectedRevision:created.revision});
        const accepted = await request(token,200,path+"/approve","PATCH",{expectedRevision:edited.revision});
        assert.equal(accepted.baseAmount,"0.30");
        assert.equal(accepted.monthlyInstallment,"0.10");
        await request(token,400,path,"PUT",raw("1","0.10000000000000001"));
        const copy = await request(token,201,path,"PUT",raw("1.20","0.40"));
        assert.equal(copy.copiedFrom,created.id);
        assert.equal(copy.approvalStatus,"pending");
        assert.equal(copy.baseAmount,"1.20");
        assert.equal(copy.monthlyInstallment,"0.40");
        await request(token,409,path,"DELETE");
        assert.deepEqual(await request(token,200,path),accepted);
        await request(token,200,"/installment-plans/"+copy.id,"DELETE");
        const result = await pool.query(`SELECT base_amount::text AS base, monthly_installment::text AS monthly,
            base_amount = monthly_installment * no_of_installments AS reconciled
            FROM installment_plans WHERE tenant_id=$1 AND id=$2`,[tenant,created.id]);
        assert.deepEqual(result.rows,[{base:"0.30",monthly:"0.10",reconciled:true}]);
        assert.equal((await request(token,200,collection)).length,2);
    });

    await t.test("product and plan writes serialize with changes after HTTP authorization", async t => {
        const employee = await account("MANAGER", "tenant_manager");
        const { product, id } = await seed(operator, branch, "Authorization");
        const productPath = "/product/" + product;
        const planPath = "/installment-plans/" + id;
        const session = async () => {
            const { rows } = await pool.query("SELECT token_version FROM users WHERE id=$1", [employee.id]);
            return tokens.generateAccessToken({ ...employee, ...rows[0] });
        };
        const { revision } = await request(await session(), 200, planPath);
        const update = (auth, status) => request(auth, status, productPath, "PUT", { name: "Updated" });
        const approve = (auth, status) => request(auth, status, planPath + "/approve", "PATCH",
            { expectedRevision: revision });
        const invalidate = db => db.query("UPDATE users SET token_version=token_version+1 WHERE id=$1", [employee.id]);

        async function waitForWaiter(pid) {
            const deadline = Date.now() + 5000;
            do {
                const { rows } = await pool.query(
                    "SELECT pid FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))", [pid]);
                if (rows.length) return rows[0].pid;
                await delay(10);
            } while (Date.now() < deadline);
            assert.fail("Expected transaction did not wait for the row lock");
        }

        // Stop before authorization on the tenant or after authorization on the product.
        async function race(write, status, change) {
            const auth = await session();
            const barrier = await pool.connect();
            let response, queued;
            try {
                await barrier.query("BEGIN");
                if (change) await barrier.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE", [tenant]);
                else await barrier.query("SELECT id FROM products WHERE id=$1 FOR UPDATE", [product]);
                response = write(auth, status);
                response.catch(() => {});
                const writer = await waitForWaiter(barrier.processID);
                if (change) await change(barrier);
                else {
                    queued = invalidate(pool);
                    queued.catch(() => {});
                    await waitForWaiter(writer);
                }
                await barrier.query("COMMIT");
            } finally {
                if (barrier.getTransactionStatus() !== "I") await barrier.query("ROLLBACK");
                barrier.release();
                await Promise.allSettled([response, queued]);
            }
            await queued;
            if (!change) await write(auth, 401);
            return response;
        }

        await t.test("revocation first denies product edit and stale branch denies plan decision", async () => {
            const grant = await pool.query(`SELECT r.id AS role_id,p.id AS permission_id FROM roles r, permissions p
                WHERE r.name='MANAGER' AND p.code='product:update'`);
            const { role_id, permission_id } = grant.rows[0];
            await race(update, 403, db => db.query(
                "DELETE FROM role_permissions WHERE role_id=$1 AND permission_id=$2", [role_id,permission_id]));
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)", [role_id,permission_id]);
            const move = (db, destination) => db.query(
                "UPDATE employees SET branch_id=$1 WHERE id=(SELECT employee_id FROM users WHERE id=$2)",
                [destination,employee.id]);
            await race(approve, 401, db => move(db, second));
            await move(pool, branch);
            assert.equal((await request(await session(), 200, productPath)).name, "Authorization");
            assert.equal((await request(await session(), 200, planPath)).revision, revision);
            assert.equal((await pool.query("SELECT id FROM audit_logs WHERE entity_id IN ($1,$2)", [product,id])).rowCount, 0);
        });
        await t.test("protected writes commit before queued session invalidation", async () => {
            assert.equal((await race(update, 200)).name, "Updated");
            assert.equal((await race(approve, 200)).approvalStatus, "approved");
            assert.equal((await pool.query("SELECT id FROM audit_logs WHERE entity_id IN ($1,$2)", [product,id])).rowCount, 2);
        });
    });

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
