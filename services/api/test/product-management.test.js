import { productConcurrency } from "./product-concurrency.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";
test("Product management", async t => {
    const dir = mkdtempSync(resolve(".product-"));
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
        migrationsTable: "test_migrations", ignorePattern: "(016|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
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
    const api = async (actor, path, method = "GET", body, status = 200) => {
        const headers = { "Content-Type": "application/json", "Idempotency-Key": randomUUID() };
        if (actor) headers.Authorization = "Bearer " + tokens.generateAccessToken(actor);
        const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
        const result = await response.json();
        if (status === null) return { status: response.status, ...result };
        assert.equal(response.status, status, method + " " + path + ": " + result.message);
        return result;
    };
    const create = async (name, fields = {}, actor = owner) =>
        (await api(actor, "/product", "POST", { name, ...fields }, 201)).data;
    const path = id => "/product/" + id;
    const row = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
    const routes = [["GET",""], ["POST",""], ["GET","/id"], ["PUT","/id"], ["DELETE","/id"]];

    await t.test("migration grants and direct access to all routes", async () => {
        const grants = await pool.query(`SELECT r.name, array_agg(p.code::text ORDER BY p.code) codes
            FROM role_permissions rp JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id
            WHERE p.code LIKE 'product:%' GROUP BY r.name`);
        const all = ["product:create","product:delete","product:update","product:view"];
        assert.deepEqual(Object.fromEntries(grants.rows.map(r => [r.name,r.codes])),
            { OWNER: all, MANAGER: all, DATA_OPERATOR: ["product:create","product:view"] });
        await runner({ ...migration, direction: "down", count: 1 });
        for (const [method, suffix] of routes) {
            const url = "/product" + suffix.replace("id", randomUUID());
            await api(null, url, method, undefined, 401);
            await api(owner, url, method, undefined, 403);
        }
        await runner({ ...migration, direction: "up" });
        for (const actor of [owner, manager, operator]) {
            const item = await create("Role test", {}, actor);
            assert.equal(item.isActive, true);
            await api(actor, "/product");
            await api(actor, path(item.id));
            const status = actor === operator ? 403 : 200;
            await api(actor, path(item.id), "PUT", { cname: "Changed" }, status);
            const result = await api(actor, path(item.id), "DELETE", undefined, status);
            if (status === 200) {
                assert.equal(result.outcome, "deleted");
                assert.equal(result.data.name, "Changed");
                await api(owner, path(item.id), "GET", undefined, 404);
            }
        }
    });

    await t.test("partial updates, tenant isolation and invalid input", async () => {
        const item = await create("Test", { isActive: false, modelAttributes: '{"color":"blue"}' });
        const url = path(item.id);
        assert.equal(item.isActive, false);
        assert.equal((await api(owner, url)).data.isActive, false);
        await api(manager, url, "PUT", { isActive: true });
        const changed = (await api(owner, url, "PUT", { name: "New" })).data;
        assert.equal(changed.isActive, true);
        assert.equal(changed.name, "New");
        await api(owner, url, "PUT", { isActive: false });
        const saved = (await api(owner, url)).data;
        assert.equal(saved.isActive, false);
        assert.deepEqual(saved.modelAttributes, { color: "blue" });
        for (const method of ["GET","PUT","DELETE"]) {
            const data = method === "PUT" ? { name: "Foreign" } : undefined;
            await api(owner, "/product/bad", method, data, 400);
            await api(owner, path(randomUUID()), method, data, 404);
        }
        const foreignItem = await create("Foreign", {}, outsider);
        for (const method of ["GET","PUT","DELETE"]) {
            await api(owner, path(foreignItem.id), method, method === "PUT" ? { name: "X" } : undefined, 404);
        }
        for (const fields of [{name:" "},{name:5},{name:"x".repeat(181)},{company:3},{model:"x".repeat(121)},
            {description:[]},{isActive:"false"},{isActive:null},{modelAttributes:"{"},{modelAttributes:[]},{modelAttributes:{key:["\0"]}}]) {
            await api(owner, "/product", "POST", {name:"Bad",...fields}, 400);
            await api(owner, url, "PUT", fields, 400);
        }
        await api(owner, "/product", "POST", {}, 400);
        await api(owner, url, "PUT", {}, 400);
    });

    await t.test("literal search, filters, stable ordering and totals", async () => {
        const a = await create("Needle%_!");
        const b = await create("B", { company: "NEEDLE", isActive: false });
        const c = await create("C", { model: "needle" });
        await create("Needle", {}, outsider);
        await pool.query("UPDATE products SET created_at=now() WHERE tenant_id=$1", [tenant]);
        const list = async query => api(manager, "/product?" + query);
        const full = await list("search=needle");
        assert.equal(full.count, 3);
        assert.equal(full.pagination, undefined);
        assert.deepEqual(full.data.map(p=>p.id), [a.id,b.id,c.id].sort().reverse());
        for (const term of ["%", "_", "!", "%_!"]) {
            assert.deepEqual((await list("search="+encodeURIComponent(term))).data.map(p=>p.id), [a.id]);
        }
        assert.deepEqual((await list("search=needle&isActive=false")).data.map(p=>p.id), [b.id]);
        const query = "search=needle&isActive=true&limit=1&page=";
        for (const page of [1,2,3]) {
            const result = await list(query+page);
            assert.deepEqual(result.pagination, {page,limit:1,total:2,totalPages:2});
            assert.deepEqual(result.data, full.data.filter(p=>p.isActive).slice(page-1,page));
            assert.equal(result.count, result.data.length);
        }
        assert.equal((await list("search=absent&page=2")).pagination.total, 0);
        for (const q of ["page=0","page=1.5","limit=101","limit=-1","isActive=1","search=a&search=b","search="+"x".repeat(181)]) {
            await api(owner, "/product?"+q, "GET", undefined, 400);
        }
    });
    await t.test("unexpected foreign key dependencies return a conflict", async () => {
        const { id } = await create("Protected");
        await pool.query("CREATE TABLE extra_reference (product_id uuid REFERENCES products(id))");
        await pool.query("INSERT INTO extra_reference VALUES ($1)", [id]);
        await api(manager, path(id), "DELETE", undefined, 409);
        assert.equal((await api(manager, path(id))).data.isActive, true);
    });

    await t.test("audit failure rolls back all writes", async () => {
        const item = await create("Before");
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_product CHECK (action NOT LIKE 'PRODUCT_%') NOT VALID");
        try {
            await api(owner, "/product", "POST", { name:"Rollback" }, 500);
            await api(owner, path(item.id), "PUT", { name:"Rollback" }, 500);
            await api(owner, path(item.id), "DELETE", undefined, 500);
            assert.equal((await api(owner, path(item.id))).data.name, "Before");
            assert.equal(await row("SELECT id FROM products WHERE name='Rollback'"), undefined);
        } finally {
            await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_product");
        }
    });

    const vendor = await row(`INSERT INTO vendors(tenant_id,created_by,name,contact_person,contact,location)
        VALUES ($1,$2,'Vendor','Test','123','Address') RETURNING id`, [tenant,manager.id]);
    const purchase = id => api(manager, "/purchases", "POST", { vendorId: vendor.id, items: [{
        productId: id, quantity: 1, unitCost: "12.50", units: [{ serialNumber: randomUUID() }]
    }] }, null);
    const plan = id => api(operator, path(id)+"/installment-plans", "POST",
        {name:"Plan",baseAmount:1200,monthlyInstallment:100,noOfInstallments:12}, null);

    await t.test("inactive restrictions and preservation of plans, purchases and serialized units", async () => {
        const { id } = await create("History");
        const order = await purchase(id);
        assert.equal(order.status, 201, order.message);
        assert.equal((await plan(id)).status, 201);
        const history = () => row(`SELECT to_jsonb(p) purchase,to_jsonb(i) item,to_jsonb(u) unit,to_jsonb(l) plan
            FROM purchases p JOIN purchase_items i ON p.id=i.purchase_id
            JOIN inventory_units u ON u.purchase_item_id=i.id
            JOIN installment_plans l ON l.product_id=i.product_id WHERE i.product_id=$1`, [id]);
        const before = await history();
        assert.ok(before);
        const result = await api(owner, path(id), "DELETE");
        assert.equal(result.outcome, "deactivated");
        assert.equal(result.deactivated, true);
        assert.equal(result.data.isActive, false);
        assert.equal((await purchase(id)).status, 409);
        assert.equal((await plan(id)).status, 409);
        assert.deepEqual(await history(), before);
        assert.ok(await row("SELECT id FROM audit_logs WHERE entity_id=$1 AND action='PRODUCT_DEACTIVATED'", [id]));
    });
    await productConcurrency(t, { pool, create, plan, purchase, api, owner, path });
});

