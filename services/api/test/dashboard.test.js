import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { disposableCluster } from "./collections-fixture.js";
import express from "express";
import { once } from "node:events";

test("dashboard", async t => {
    let pool;
    await disposableCluster(t,()=>pool?.end());
    ({ pool } = await import("../src/config/database.js"));
    assert.equal(pool.options.connectionString, process.env.DATABASE_URL);
    const { default: app } = await import("../src/app.js");
    const { authenticate } = await import("../src/system-foundations/authentication/index.js");
    const { TokenService } = await import("../src/system-foundations/authentication/infrastructure/security/TokenService.js");
    const { createDashboardRoutes } = await import("../src/modules/dashboard/dashboard.module.js");
    const [tenant, other, branch, second, product, manager, operator] = Array.from({length:7}, () => randomUUID());
    const sql = query => pool.query(query);
    await sql(`
        CREATE TABLE tenants(id uuid,status text,deleted_at timestamp);
        INSERT INTO tenants VALUES ('${tenant}','active'), ('${other}','active');
        CREATE TABLE branches(tenant_id uuid,id uuid,status text,deleted_at timestamp);
        INSERT INTO branches VALUES ('${tenant}','${branch}','active'),('${tenant}','${second}','active'),
            ('${other}','${branch}','active');
        CREATE TABLE roles(id int,name text);
        INSERT INTO roles VALUES (1,'OWNER'),(2,'MANAGER'),(3,'DATA_OPERATOR'),(4,'SUPER_ADMIN');
        CREATE TABLE permissions(id serial,code text);
        INSERT INTO permissions(code) VALUES ('sale:view'),('payment:view'),('cash_handover:view'),
            ('sale_draft:view'),('inventory:view'),('branch:view'),('employee:view');
        CREATE TABLE role_permissions AS SELECT r.id role_id,p.id permission_id FROM roles r CROSS JOIN permissions p;
        CREATE TABLE employee_designations(tenant_id uuid,id int,system_code text,name text,
            is_system boolean default true,is_active boolean default true,is_login_eligible boolean default true);
        INSERT INTO employee_designations VALUES ('${tenant}',2,'BRANCH_MANAGER'),('${tenant}',3,'DATA_OPERATOR');
        CREATE TABLE employees(tenant_id uuid,id uuid,branch_id uuid,designation_id int,role text,
            employment_status text default 'active', name text);
        INSERT INTO employees VALUES ('${tenant}','${manager}','${branch}',2,'manager'),
            ('${tenant}','${operator}','${branch}',3,'operator');
        CREATE TABLE employee_transfers(tenant_id uuid,employee_id uuid,status text,effective_at timestamp);
        CREATE TABLE users(id uuid default gen_random_uuid(),tenant_id uuid,employee_id uuid,role_id int,
            account_type text,status text default 'active',deleted_at timestamp,token_version int default 1,
            must_change_password boolean default false,temporary_password_expires_at timestamp,email text);
        INSERT INTO users(tenant_id,employee_id,role_id,account_type) VALUES
            ('${tenant}',null,1,'tenant_owner'),('${tenant}','${manager}',2,'tenant_manager'),
            ('${tenant}','${operator}',3,'tenant_user'),(null,null,4,'platform_admin');
        CREATE TABLE products(tenant_id uuid,id uuid);
        INSERT INTO products VALUES ('${tenant}','${product}'),('${other}','${product}');
        CREATE TABLE branch_inventory(tenant_id uuid,branch_id uuid,product_id uuid,quantity int);
        INSERT INTO branch_inventory VALUES ('${tenant}','${branch}','${product}',3),
            ('${tenant}','${second}','${product}',5),('${other}','${branch}','${product}',100);
        CREATE TABLE sale_drafts(tenant_id uuid,branch_id uuid,creator uuid);
        INSERT INTO sale_drafts VALUES ('${tenant}','${branch}','${manager}'),('${tenant}','${branch}','${operator}'),
            ('${tenant}','${second}','${operator}'),('${other}','${branch}','${manager}');
    `);
    const tokens = new TokenService();
    const users = (await sql("SELECT * FROM users ORDER BY role_id")).rows;
    const credentials = users.map(u => tokens.generateAccessToken({ id:u.id, tenantId:u.tenant_id,
        accountType:u.account_type, token_version:1, purpose:"access" }));
    let context, beforeRead, onFinancials;
    const serverApp = express();
    serverApp.use("/api/dashboard", authenticate, async (req,res,next) => {
        await beforeRead?.();
        next();
    }, createDashboardRoutes({ getDashboardFinancials: async scope => {
        context = scope;
        await onFinancials?.(scope.client);
        return { sales:{todayCount:4,todayAmount:"500.00"}, collections:{todayAmount:"13.00",branchAmount:999},
            receivables:{outstandingAmount:"21.00",overdueAmount:"1.00",overdueCount:1},
            branches:[{branchId:branch}], recovery:[{assigned:3}], cashCustody:{operatorAmount:"7.00",branchTotal:99},
            handovers:{pendingCount:2,branchCount:20}, secret:true };
    }}));
    serverApp.use((err,req,res,next) => res.status(err.statusCode || 500).json({message:err.message}));
    async function listen(application) {
        const server = application.listen(0,"127.0.0.1");
        await once(server,"listening");
        t.after(() => server.close());
        return async (index, status=200) => {
            const response = await fetch(`http://127.0.0.1:${server.address().port}/api/dashboard?branchId=${second}&tenantId=${other}`,
                {headers:index == null ? {} : {Authorization:"Bearer " + credentials[index]}});
            const data = await response.json();
            assert.equal(response.status,status,JSON.stringify(data));
            return data;
        };
    }
    const get = await listen(serverApp);
    const mounted = await listen(app);
    await t.test("mounted authentication and platform denial", async () => {
        await mounted(null,401);
        await mounted(3,403);
        assert.throws(()=>createDashboardRoutes(), /provider required/);
        await sql("DELETE FROM role_permissions WHERE role_id=2 AND permission_id NOT IN (4,5)");
        const local = await mounted(1);
        await sql("INSERT INTO role_permissions SELECT 2,id FROM permissions WHERE id NOT IN (4,5)");
        assert.equal(local.drafts.openCount,2);
        assert.equal(local.sales,undefined);
    });
    await t.test("owner tenant isolation and independent amounts", async () => {
        const data = await get(0);
        assert.equal(context.tenantId,tenant);
        assert.equal(context.branchId,null);
        assert.equal(context.employeeId,null);
        assert.deepEqual(data.inventory,{availableQuantity:8,inStockProductCount:1});
        assert.equal(data.sales.todayAmount,"500.00");
        assert.equal(data.collections.todayAmount,"13.00");
        assert.equal(data.receivables.overdueCount,1);
        assert.equal(data.branches.length,1);
        for (const key of ["secret","drafts","recovery"]) assert.ok(!(key in data));
    });
    await t.test("manager branch, workload and Karachi half-open day", async () => {
        const data = await get(1);
        assert.equal(context.branchId,branch);
        assert.equal(context.employeeId,manager);
        assert.equal(data.inventory.availableQuantity,3);
        assert.equal(data.drafts.openCount,2);
        assert.equal(data.recovery[0].assigned,3);
        assert.ok(!("branches" in data));
        assert.equal(data.asOf,context.asOf.toISOString());
        assert.equal(+context.dayStart, Date.parse(data.businessDate+"T00:00:00+05:00"));
        assert.equal(context.dayEnd-context.dayStart,86400000);
        assert.ok(context.dayStart <= context.asOf && context.asOf < context.dayEnd);
    });
    await t.test("operator field allowlist and branch-wide drafts", async () => {
        const data = await get(2);
        assert.equal(context.employeeId,operator);
        assert.equal(context.branchId,branch);
        assert.equal(context.accountType,"tenant_user");
        assert.deepEqual(data,{businessDate:context.businessDate,asOf:context.asOf.toISOString(),
            sales:{todayCount:4},collections:{todayAmount:"13.00"},cashCustody:{operatorAmount:"7.00"},
            handovers:{pendingCount:2},drafts:{openCount:2}});
    });
    await t.test("revocations after authentication", async () => {
        beforeRead = () => sql("DELETE FROM role_permissions WHERE role_id=3 AND permission_id<>1");
        const data = await get(2);
        assert.deepEqual(context.authorizedSections,["sales"]);
        assert.deepEqual(Object.keys(data).sort(),["asOf","businessDate","sales"]);
        beforeRead = () => sql("DELETE FROM role_permissions WHERE role_id=3");
        await get(2,403);
        beforeRead = null;
    });
    await t.test("read-only snapshot survives concurrent commit", async () => {
        onFinancials = async client => {
            await sql(`DELETE FROM sale_drafts WHERE tenant_id='${tenant}'`);
            const {rows} = await client.query(`SELECT count(*)::int AS n,
                current_setting('transaction_read_only') AS ro FROM sale_drafts WHERE tenant_id=$1`,[tenant]);
            assert.deepEqual(rows[0],{n:3,ro:"on"});
        };
        assert.equal((await get(1)).drafts.openCount,2);
        onFinancials = null;
        assert.equal((await get(1)).drafts.openCount,0);
    });
    await t.test("stale assignment rejected inside snapshot", async () => {
        beforeRead = () => sql(`UPDATE employees SET branch_id='${second}' WHERE id='${manager}'`);
        await get(1,401);
    });
});
