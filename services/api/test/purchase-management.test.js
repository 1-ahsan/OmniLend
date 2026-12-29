import {inventoryCostTests} from "./inventory-cost-postgres.js";
import {transferTests} from "./stock-transfer-management.test.js";
import { financialAuthorization } from "./financial-authorization.js";
import { returnTests } from "./purchase-return-management.test.js";
import { ledgerTests } from "./vendor-ledger.js";
import { concurrency, waitForBlock } from "./purchase-concurrency.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("purchase management", async t => {
    const dir = mkdtempSync(resolve(".purchase-test-"));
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
        migrationsTable: "test_migrations", ignorePattern: "(016|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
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
            [legacy[role],tenant,branch,role,"active"]);
    }
    async function account(tenantId,accountType,role,employeeId = null) {
        const id = randomUUID();
        await pool.query(`INSERT INTO users(id,tenant_id,employee_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,$4,'unused',$5,id FROM roles WHERE name=$6`,
            [id,tenantId,employeeId,id+"@example.test",accountType,role]);
        return { id, tenantId, accountType, token_version: 0, purpose: "access" };
    }
    async function addManager(tenantId,branchId) {
        const id=randomUUID();
        await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,salary,bonus,employment_status)
            VALUES ($1,$2,$3,'Manager','manager',300,10,'active')`,[id,tenantId,branchId]);
        return account(tenantId,"tenant_manager","MANAGER",id);
    }
    const destination=randomUUID();
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'Stock','ST')",[destination,tenant]);
    const receiver=await addManager(tenant,destination);
    const secondManager=await addManager(tenant,second);
    const foreignManager=await addManager(other,foreignBranch);
    const owner = await account(tenant,"tenant_owner","OWNER");
    const outsider = await account(other,"tenant_owner","OWNER");
    const manager = await account(tenant,"tenant_manager","MANAGER",legacy.manager);
    const operator = await account(tenant,"tenant_user","DATA_OPERATOR",legacy.operator);
    await runner({ ...migration, direction: "up", ignorePattern: "(016|032|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
    const row = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
    const foreignVendor=await row("INSERT INTO vendors(tenant_id,name) VALUES ($1,\'Vendor\') RETURNING id",[other]);
    const old = await row("INSERT INTO vendors(tenant_id,name) VALUES ($1,'Legacy') RETURNING *",[tenant]);
    await runner({...migration,direction:"up"});
    await runner({...migration,direction:"down",count:4});
    await runner({...migration,direction:"up"});
    const { default: app } = await import("../src/app.js");
    const { inventoryService } = await import("../src/modules/inventory/serialized-stock/inventory.module.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/purchases`;
    async function api(actor, path = "", method = "GET", data, status = 200, key=randomUUID()) {
        const response = await fetch(base + path, { method, headers: {
            "Idempotency-Key":key, Authorization: "Bearer " + (actor ? new TokenService().generateAccessToken(actor) : "invalid"),
            "Content-Type": "application/json"
        }, body: JSON.stringify(data) });
        const result = await response.json();
        if (status===null) return response.status;
        assert.equal(response.status, status, method + " " + path + " " + JSON.stringify(result));
        return result;
    }
    const product = await row(`INSERT INTO products(tenant_id,name,company,model)
        VALUES($1,'Phone','Example','A55') RETURNING id`,[tenant]);
    const otherProduct = await row(`INSERT INTO products(tenant_id,name,company,model)
        VALUES($1,'Phone','Example','B55') RETURNING id`,[tenant]);
    const body = serial => ({ vendorId:old.id,items:[{productId:product.id,quantity:1,unitCost:"0.10",
        units:[{serialNumber:serial}]}] });
    const create = async (serial,actor=operator) => (await api(actor,"","POST",body(serial),201)).data;
    const pending = await create("first");
    assert.equal(pending.referenceNumber,"PUR-000001");
    assert.equal(pending.status,"pending_approval");
    const badge=async()=> (await api(manager,"?actionable=true&limit=1")).pagination.total;
    assert.equal(await badge(),1);
    const path="/"+pending.id;
    const reservations=async()=> (await row("SELECT count(*)::int n FROM purchase_item_unit_identifiers WHERE reservation_active")).n;
    assert.equal(await reservations(),1);
    await api(operator,"","POST",body(" FIRST "),409);
    await api(operator,path+"/approve","POST",{version:1},403);
    await api(outsider,path,"GET",undefined,404);
    await api(manager,path+"/reject","POST",{version:1,reason:"Fix price"});
    assert.equal(await badge(),0);
    assert.equal(await reservations(),0);
    await api(operator,path,"PATCH",{version:2,reason:"Revised",items:body("fixed").items});
    await api(operator,path+"/submit","POST",{version:3});
    assert.equal(await badge(),1);
    assert.equal(await reservations(),1);
    const received=(await api(manager,path+"/approve","POST",{version:4})).data;
    assert.equal(received.status,"received");
    assert.equal(await badge(),0);
    assert.equal(await reservations(),0);
    await api(manager,path+"/approve","POST",{version:5},409);
    await api(operator,"","POST",body("fixed"),409);
    const correction={version:5,reason:"Invoice",items:[{purchaseItemId:received.items[0].id,unitCost:"0.30"}]};
    const corrected=(await api(owner,path+"/corrections","POST",correction)).data;
    assert.equal(corrected.difference,"0.20");
    assert.equal((await api(manager,path+"/corrections")).pagination.total,1);
    assert.equal((await api(owner,"?q=PUR&page=1&limit=1")).pagination.total,1);
    assert.equal((await row(`SELECT metadata FROM notifications WHERE recipient_user_id=$1
        AND type='purchase.corrected'`,[owner.id])).metadata.important,true);
    await api(manager,"/../vendor-payments","POST",{vendorId:old.id,amount:"0.10",paymentMethod:"cash",
        allocations:[{purchaseId:pending.id,amount:"0.10"}]},201);
    await api(manager,path+"/corrections","POST",{...correction,version:6},409);
    await api(manager,path+"/corrections","POST",{version:6,reason:"Invoice",notes:"Verified"});
    await assert.rejects(pool.query("UPDATE purchases SET reference_number='changed' WHERE id=$1",[pending.id]),{code:"23514"});
    const inline={vendor:{name:"Shop",phone:"03001234567",contactPerson:"Manager",address:"City"},
        items:[...body("inline").items,{productId:otherProduct.id,quantity:2,unitCost:"12.12",
            units:[{serialNumber:"two",imeis:["123456789012345"]},{serialNumber:"three"}]}]};
    await api(operator,"","POST",inline,403);
    const auto=(await api(manager,"","POST",inline,201)).data;
    assert.equal(auto.totalAmount,"24.34");
    assert.equal(auto.receivedQuantity,3);
    assert.equal(auto.approvedBy,manager.id);
    assert.equal((await row("SELECT count(*)::int n FROM inventory_movements")).n,4);
    await t.test("input validation and immutable receipt provenance",async()=>{
        for (const unitCost of ["0","0.00","-1","1.001",1,"10000000000"]) {
            const bad=body("invalid");
            bad.items[0].unitCost=unitCost;
            await api(operator,"","POST",bad,400);
        }
        for (const extra of [{tenantId:other},{totalAmount:"1"},{items:[]},{purchaseDate:"2999-01-01"}])
            await api(operator,"","POST",{...body("bad"),...extra},400);
        for (const unit of [{},{serialNumber:" "},{serialNumber:"abc",imeis:["12"]}]) {
            const bad=body("invalid");
            bad.items[0].units=[unit];
            await api(operator,"","POST",bad,400);
        }
        await api(manager,"/"+auto.id+"/corrections","POST",{version:1,reason:"Stock",items:[{quantity:2}]},400);
        await api(manager,"/"+auto.id+"/corrections","POST",{version:1,notes:"No reason"},400);
        await api(manager,"?page=0","GET",undefined,400);
        await api(manager,"?branchId="+second,"GET",undefined,403);
        await api(operator,"/"+auto.id,"GET",undefined,404);
    });

    await t.test("injected failures roll back approval, receipt, stock, audit and notifications",async()=>{
        const p=await create("rollback");
        const snapshot=()=>row(`SELECT (SELECT sum(quantity) FROM branch_inventory) stock,
            (SELECT count(*) FROM inventory_units) units,(SELECT count(*) FROM inventory_movements) movements,
            (SELECT count(*) FROM audit_logs) audits,(SELECT count(*) FROM notifications) notices,
            (SELECT count(*) FROM purchase_item_unit_identifiers WHERE reservation_active) reservations,
            (SELECT status FROM purchases WHERE id=$1) status`,[p.id]);
        const before=await snapshot();
        for (const [table,condition] of [["notifications","type='purchase.received'"],["audit_logs","action='purchase.received'"],
            ["vendor_ledger_entries","entry_type='purchase_received'"],["inventory_unit_identifiers","identifier_value='rollback'"]]) {
            await pool.query("ALTER TABLE "+table+" ADD CONSTRAINT test_failure CHECK (NOT ("+condition+")) NOT VALID");
            try {
                await api(manager,"/"+p.id+"/approve","POST",{version:1},500);
                assert.deepEqual(await snapshot(),before);
            } finally {
                await pool.query("ALTER TABLE "+table+" DROP CONSTRAINT test_failure");
            }
        }
        await api(manager,"/"+p.id+"/approve","POST",{version:1});
    });

    await t.test("manager receipt authority requires persisted identity and branch",async()=>{
        const p=await create("identity");
        const client=await pool.connect();
        const actor={...manager,role:"MANAGER",branchId:branch,employeeId:legacy.manager};
        const input={referenceType:"PURCHASE",referenceId:p.id,branchId:branch,
            units:[{purchaseItemId:p.items[0].id,productId:product.id,serialNumber:"identity"}]};
        try {
            await client.query("BEGIN");
            await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            await client.query("SELECT FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,branch]);
            await client.query(`UPDATE purchases SET status='approved',approved_at=now(),approved_by=$2,manager_id=$3
                WHERE id=$1`,[p.id,owner.id,legacy.manager]);
            await assert.rejects(inventoryService.receiveUnits(actor,input,client),{statusCode:403});
            await client.query("UPDATE purchases SET approved_by=$2 WHERE id=$1",[p.id,manager.id]);
            await assert.rejects(inventoryService.receiveUnits({...actor,branchId:second},input,client),{statusCode:403});
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
    await t.test("tenant-specific numbering, inventory and branch visibility",async()=>{
        const foreignProduct=await row(`INSERT INTO products(tenant_id,name,company,model)
            VALUES($1,'Phone','Example','A55') RETURNING id`,[other]);
        const foreign={vendorId:foreignVendor.id,items:[{...body("fixed").items[0],productId:foreignProduct.id}]};
        const created=(await api(foreignManager,"","POST",foreign,201)).data;
        assert.equal(created.referenceNumber,"PUR-000001");
        await api(manager,"/"+created.id,"GET",undefined,404);
        await api(manager,"","POST",{...body("external"),vendorId:foreignVendor.id},404);
        await api(manager,"","POST",{...body("external"),items:foreign.items},409);
        const p=await create("reserved-other-branch");
        await api(secondManager,"/"+p.id+"/approve","POST",{version:1},404);
        await api(secondManager,"","POST",body("reserved-other-branch"),409);
        await api(secondManager,"","POST",body("fixed"),409);
        assert.equal((await api(secondManager)).pagination.total,0);
    });

    await t.test("owner alert failure rolls back financial corrections and inline vendor creation",async()=>{
        const count=async()=>row(`SELECT (SELECT count(*) FROM vendors) vendors,
            (SELECT count(*) FROM purchases) purchases,(SELECT count(*) FROM inventory_units) units,
            (SELECT count(*) FROM purchase_corrections) corrections`);
        const before=await count();
        await pool.query(`ALTER TABLE notifications ADD CONSTRAINT test_alert CHECK
            (type NOT IN ('purchase.corrected','purchase.auto_approved')) NOT VALID`);
        try {
            await api(manager,"/"+auto.id+"/corrections","POST",{version:1,reason:"Adjustment",
                items:[{purchaseItemId:auto.items[0].id,unitCost:"10.10"}]},500);
            const data=body("inline-rollback");
            await api(manager,"","POST",{vendor:{...inline.vendor,name:"Temporary",phone:"03001111111"},items:data.items},500);
            assert.deepEqual(await count(),before);
            assert.equal((await api(owner,"/"+auto.id)).data.totalAmount,"24.34");
        } finally {
            await pool.query("ALTER TABLE notifications DROP CONSTRAINT test_alert");
        }
    });

    await ledgerTests(t,{api,row,pool,tenant,branch,second,manager,operator,owner,outsider,secondManager,old,create,legacy,product,auto});
    await returnTests(t,{api,row,pool,tenant,branch,manager,operator,owner,outsider,secondManager,old,create,body,product});
    await t.test("a branch lifecycle transaction winning the lock prevents owner edits",async()=>{
        const p=await row(`INSERT INTO purchases(tenant_id,branch_id,operator_id,vendor_id,status)
            VALUES($1,$2,$3,$4,'received') RETURNING id`,[tenant,third,legacy.manager,old.id]);
        const client=await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                await client.query("UPDATE branches SET "+change+" WHERE id=$1",[third]);
                const attempt=api(owner,"/"+p.id+"/corrections","POST",{version:1,reason:"Review",notes:"new"},null);
                await waitForBlock(client);
                await client.query("COMMIT");
                assert.equal(await attempt,409);
                await client.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[third]);
            }
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });

    await t.test("sales of the same branch product block cost changes",async()=>{
        const customer=await row("INSERT INTO customers(tenant_id,name) VALUES($1,'Customer') RETURNING id",[tenant]);
        const sale=await row(`INSERT INTO sales(tenant_id,branch_id,customer_id,operator_id)
            VALUES($1,$2,$3,$4) RETURNING id`,[tenant,branch,customer.id,legacy.operator]);
        await pool.query("INSERT INTO sale_items(tenant_id,sale_id,product_id,unit_price) VALUES($1,$2,$3,1)",
            [tenant,sale.id,product.id]);
        await api(manager,"/"+auto.id+"/corrections","POST",{version:1,reason:"Sale",
            items:[{purchaseItemId:auto.items[0].id,unitCost:"11.00"}]},409);
    });
    await concurrency(t,{pool,tenant,branch,api,manager,operator,owner,create,body,row,old,product});
    await transferTests(t,{api,row,pool,tenant,branch,second:destination,third,manager,operator,owner,outsider,secondManager:receiver,unrelated:secondManager,body,product,create});

    await t.test("actionable financial queues enforce approval and paginate within branch",async()=>{
        for (let i=0;i<2;i++) {
            await create("queue-"+i);
            await api(operator,"/../vendor-payments","POST",{vendorId:old.id,amount:"0.10",paymentMethod:"cash",allocations:[]},201);
            const serialNumber="queue-return-"+i;
            const purchase=await create(serialNumber,manager);
            await api(operator,"/../purchase-returns","POST",{purchaseId:purchase.id,reason:"Wrong item",units:[{serialNumber}]},201);
        }
        for (const [path,permission] of [["","purchase"],["/../vendor-payments","vendor_payment"],
            ["/../purchase-returns","purchase_return"]]) {
            const url=path+"?actionable=true&limit=1";
            const read=(query="",actor=manager,status=200)=>api(actor,url+query,"GET",undefined,status);
            const ordinary=path+"?status=pending_approval&limit=100";
            const {data,pagination}=await api(manager,ordinary);
            assert.ok(data.length>=2);
            assert.deepEqual(await api(manager,ordinary+"&actionable=false"),{data,pagination});
            const total=pagination.total;
            for (const page of [1,2,1,total+1]) {
                const result=await read("&status=pending_approval&page="+page);
                assert.deepEqual(result.pagination,{page,limit:1,total,totalPages:total});
                assert.deepEqual(result.data.map(r=>r.id),data.slice(page-1,page).map(r=>r.id));
            }
            assert.equal((await read()).pagination.total,total);
            assert.deepEqual(await read("&status=approved"),{data:[],pagination:{page:1,limit:1,total:0,totalPages:0}});
            await read("&status=invalid",manager,400);
            await api(manager,path+"?actionable=1","GET",undefined,400);
            await read("&branchId="+second,manager,403);
            for (const actor of [operator,owner]) await read("",actor,403);
            for (const actor of [foreignManager,secondManager]) assert.equal((await read("",actor)).pagination.total,0);
            for (const removed of [["approve"],["approve","reject"],["view","reject"]]) {
                const {rows}=await pool.query(`DELETE FROM role_permissions rp USING roles r,permissions p
                    WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='MANAGER'
                    AND p.code=ANY($1) RETURNING rp.role_id,rp.permission_id`,[removed.map(a=>permission+":"+a)]);
                try {
                    assert.equal(rows.length,removed.length);
                    await read("",manager,403);
                    await read("&status=approved",manager,403);
                    if (!removed.includes("view")) await api(manager,ordinary);
                } finally {
                    for (const r of rows) await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",
                        [r.role_id,r.permission_id]);
                }
            }
        }
    });
    await inventoryCostTests(t,{pool,row,inventoryService,manager,receiver,foreignManager,api,branch,destination,body,product,corrected,auto});
    await financialAuthorization(t, { pool, row, api, tenant, second, manager, body, product, vendorId:old.id });
});
