import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("serialized inventory", async t => {
    const dir = mkdtempSync(resolve(".inventory-test-"));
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
        migrationsTable: "test_migrations", ignorePattern: "(016|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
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
            [legacy[role],tenant,role === "operator" ? third : branch,role,"active"]);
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
    const { default: app } = await import("../src/app.js");
    const { inventoryService } = await import("../src/modules/inventory/serialized-stock/inventory.module.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/inventory`;
    async function api(actor, path = "", method = "GET", data, status = 200) {
        const response = await fetch(base + path, { method, headers: {
            Authorization: "Bearer " + (actor ? new TokenService().generateAccessToken(actor) : "invalid"),
            "Content-Type": "application/json"
        }, body: JSON.stringify(data) });
        const result = await response.json();
        assert.equal(response.status, status, method + " " + path + " " + JSON.stringify(result));
        return result;
    }
    const product = await row(`INSERT INTO products(tenant_id,name,company,model)
        VALUES($1,'Phone','Example','A55') RETURNING id`,[tenant]);
    const line = await row(`INSERT INTO purchase_items(tenant_id,purchase_id,product_id,quantity,unit_cost)
        VALUES($1,$2,$3,10,15) RETURNING id`,[tenant,purchase.id,product.id]);
    await t.test("aggregate stock blocks migration without changing stock",async () => {
        const { up } = await import("../../database/migrations/033_serialized_inventory_foundation.js");
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query("INSERT INTO branch_inventory(tenant_id,branch_id,product_id,quantity) VALUES($1,$2,$3,1)",
                [tenant,second,product.id]);
            await assert.rejects(up({ sql: sql => client.query(sql) }),/Unreconciled branch inventory/);
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
    await runner({ ...migration,direction:"up" });
    await runner({ ...migration,direction:"down",count:2 });
    await runner({ ...migration,direction:"up" });
    await runner({...migration,direction:"up",ignorePattern:"016_.*"});
    const { PostgresUnitOfWork } = await import("../src/config/PostgresUnitOfWork.js");
    const work = new PostgresUnitOfWork(pool);
    const actor = { ...owner,role:"OWNER" };
    const unit = (serialNumber,imeis=[]) => ({ serialNumber,imeis,productId:product.id,purchaseItemId:line.id });
    const batch = (...units) => ({ referenceType:"PURCHASE",referenceId:purchase.id,branchId:second,units });
    const receive = (input, user=actor) => work.execute(tx => inventoryService.receiveUnits(user,input,tx));
    const conflict = { statusCode:409 };
    await t.test("transaction and approved line required",async () => {
        const input = batch(unit("first"));
        await assert.rejects(inventoryService.receiveUnits(actor,input,pool),{ statusCode:400 });
        await assert.rejects(receive(input),conflict);
        await pool.query("UPDATE purchases SET status='approved' WHERE id=$1",[purchase.id]);
        await assert.rejects(receive({ ...input,referenceId:randomUUID() }),conflict);
        await assert.rejects(receive({ ...input,branchId:branch }),conflict);
        await assert.rejects(receive({ ...input,branchId:foreignBranch },{ ...outsider,role:"OWNER" }),conflict);
        await assert.rejects(receive(batch({ ...unit("one"),purchaseItemId:randomUUID() })),conflict);
        await assert.rejects(receive(batch({ ...unit("one"),productId:randomUUID() })),conflict);
        await assert.rejects(receive(batch(unit(" "))),{ statusCode:400 });
        await assert.rejects(receive(batch(unit("abc",["123"]))),{ statusCode:400 });
        await assert.rejects(receive(batch(unit("abc"),unit(" ABC "))),conflict);
    });

    const imei = "000000000000012";
    const [id] = await receive(batch(unit(" First ",[imei,"000000000000011"])));
    await t.test("tenant-wide reads, filters, permissions and history",async () => {
        await api(null,"","GET",undefined,401);
        for (const user of [owner,manager,operator]) {
            assert.equal((await api(user,"?q=A55")).data[0].availableQuantity,1);
            assert.equal((await api(user,"/units?branchId="+second+"&q="+imei)).pagination.total,1);
            assert.equal((await api(user,"/units?branchId="+branch)).pagination.total,0);
            assert.equal((await api(user,"/units/"+id)).data.imeis[1],imei);
            assert.equal((await api(user,"/units/"+id+"/movements")).data[0].referenceId,purchase.id);
            assert.equal((await api(user,"/movements?movementType=RECEIVED")).pagination.total,1);
        }
        assert.equal((await api(outsider)).pagination.total,0);
        for (const path of ["/units/"+id,"/units/"+id+"/movements","?branchId="+second])
            await api(outsider,path,"GET",undefined,404);
        for (const path of ["?limit=101","/units?status=bad","/units?tenantId="+other,"/movements?fromDate=bad"])
            await api(owner,path,"GET",undefined,400);
        await pool.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR')
            AND permission_id=(SELECT id FROM permissions WHERE code='inventory:view')`);
        await api(operator,"","GET",undefined,403);
    });

    await t.test("database invariants and rollback",async () => {
        for (const sql of ["UPDATE inventory_units SET purchase_id=gen_random_uuid()",
            "UPDATE inventory_unit_identifiers SET inventory_unit_id=gen_random_uuid()",
            "DELETE FROM inventory_unit_identifiers","DELETE FROM inventory_movements","UPDATE branch_inventory SET quantity=0"])
            await assert.rejects(pool.query(sql),{ code:"23514" });
        await assert.rejects(pool.query(`INSERT INTO inventory_units(tenant_id,branch_id,origin_branch_id,
            product_id,source_type,purchase_id,purchase_item_id,purchased_quantity,line_position,created_by)
            SELECT tenant_id,branch_id,origin_branch_id,product_id,source_type,purchase_id,purchase_item_id,
                purchased_quantity,2,created_by FROM inventory_units`),/Missing serial/);
        const add = (tenantId,type,value) => pool.query(`INSERT INTO inventory_unit_identifiers
            (tenant_id,inventory_unit_id,identifier_type,identifier_value) VALUES($1,$2,$3,$4)`,[tenantId,id,type,value]);
        await assert.rejects(add(tenant,"SERIAL","another"),{ code:"23505" });
        await assert.rejects(add(other,"IMEI",imei),{ code:"23503" });
        await assert.rejects(receive(batch(unit("second"),unit("FIRST"))),conflict);
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_receipt CHECK(action <> 'inventory.received') NOT VALID");
        await assert.rejects(receive(batch(unit("second"))),{ code:"23514" });
        await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_receipt");
        assert.equal((await row("SELECT quantity FROM branch_inventory")).quantity,1);
    });

    await t.test("duplicates rejected across branches and purchase origins cannot change",async () => {
        const otherPurchase = await row(`INSERT INTO purchases(tenant_id,branch_id,vendor_id,operator_id,status)
            VALUES($1,$2,$3,$4,'approved') RETURNING id`,[tenant,branch,old.id,legacy.operator]);
        const otherItem = await row(`INSERT INTO purchase_items(tenant_id,purchase_id,product_id,quantity,unit_cost)
            VALUES($1,$2,$3,1,15) RETURNING id`,[tenant,otherPurchase.id,product.id]);
        for (const u of [unit(" first "),unit("unique",[imei])]) {
            await assert.rejects(receive({ ...batch({ ...u,purchaseItemId:otherItem.id }),
                branchId:branch,referenceId:otherPurchase.id }),conflict);
        }
        await assert.rejects(pool.query("UPDATE purchase_items SET purchase_id=$1 WHERE id=$2",
            [otherPurchase.id,line.id]),{ code:"23503" });
        await assert.rejects(pool.query("UPDATE purchases SET branch_id=$1 WHERE id=$2",
            [branch,purchase.id]),{ code:"23503" });
    });

    const { concurrency } = await import("./inventory-concurrency.js");
    await concurrency(t,{ pool,receive,batch,unit,tenant,second,product,api,owner,inventoryService,actor });
    await assert.rejects(receive(batch(...Array.from({length:6},(_,i) => unit("extra"+i)))),conflict);
    for (const table of ["inventory_units","inventory_movements","audit_logs"]) {
        const where = table === "audit_logs" ? " WHERE action='inventory.received'" : "";
        assert.equal((await row("SELECT count(*)::int AS n FROM "+table+where)).n,5);
    }
    assert.equal((await row("SELECT quantity FROM branch_inventory")).quantity,5);
});
