import { PostgresPaymentRepository } from "../src/modules/collections/infrastructure/PostgresPaymentRepository.js";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";
import { waitForBlock } from "./purchase-concurrency.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";

test("automatic compensation", async t => {
    const dir = mkdtempSync(resolve(".comp-"));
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
    process.env.PERSON_ENCRYPTION_VERSION = "1";
    process.env.PERSON_ENCRYPTION_KEY_V1 = randomBytes(32).toString("base64");
    process.env.PERSON_LOOKUP_KEY_V1 = randomBytes(32).toString("base64");
    process.env.JWT_SECRET = randomUUID();
    const migration = {
        databaseUrl: process.env.DATABASE_URL, dir: resolve("../database/migrations"),
        migrationsTable: "test_migrations", ignorePattern: "016_.*", log: () => {}
    };

    ({ pool } = await import("../src/config/database.js"));
    const tenant = randomUUID(), other = randomUUID(), branch = randomUUID(), second = randomUUID();
    const addTenant = (id, client = pool) => client.query(
        "INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')", [id]);
    await runner({ ...migration, direction: "up" });
    const latest=async()=> (await pool.query("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).rows[0].name;
    assert.equal(await latest(),"077_monthly_salary");
    await runner({ ...migration, direction: "down", count:3 });
    assert.equal(await latest(),"074_manager_handovers");
    await runner({ ...migration, direction: "down", count:3 });
    assert.equal(await latest(),"071_sale_read_permissions");
    await runner({ ...migration, direction: "up" });
    assert.equal(await latest(),"077_monthly_salary");
    await addTenant(tenant);
    await addTenant(other);
    const { organizationPolicyService: policy } = await import("../src/modules/organization-policies/index.js");
    const { default: app } = await import("../src/app.js");
    const {compensationService:svc} = await import("../src/modules/organization-policies/index.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    await pool.query(`INSERT INTO branches(id,tenant_id,branch_name,code)
        VALUES ($1,$3,'First','A'), ($2,$3,'Second','B')`, [branch, second, tenant]);

    async function account(tenantId, accountType, role, branchId) {
        const id = randomUUID();
        const employee = ["MANAGER", "DATA_OPERATOR"].includes(role) ? randomUUID() : null;
        if (employee) await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id)
            SELECT $1,$2,$3,'Staff',$4::varchar,d.id FROM employee_designations d
            WHERE d.tenant_id=$2 AND d.system_code=CASE WHEN $4::varchar='manager'
                THEN 'BRANCH_MANAGER' ELSE 'DATA_OPERATOR' END`, [employee, tenantId, branchId, role === "MANAGER" ? "manager" : "operator"]);
        await pool.query(`INSERT INTO users(id,tenant_id,email,password_hash,account_type,role_id,employee_id)
            SELECT $1,$2,$3,'unused',$4,id,$6 FROM roles WHERE name = $5`,
            [id,tenantId,id + "@example.test",accountType,role,employee]);
        return { id, tenantId, employeeId:employee, branchId, role, accountType, token_version: 0, purpose: "access" };
    }
    const owner = await account(tenant, "tenant_owner", "OWNER");
    const outsider = await account(other, "tenant_owner", "OWNER");
    const manager = await account(tenant, "tenant_manager", "MANAGER", branch);
    const operator = await account(tenant, "tenant_user", "DATA_OPERATOR", branch);
    async function api(user, path = "", method = "GET", body, status = 200) {
        const response = await fetch(base + path, { method, body: JSON.stringify(body),
            headers: { Authorization: "Bearer " + new TokenService().generateAccessToken({id:user.id,tenantId:user.tenantId,accountType:user.accountType,token_version:0,purpose:"access"}),
                "Content-Type": "application/json" } });
        const result = await response.json();
        if (status === null) return response.status;
        assert.equal(response.status, status, JSON.stringify(result));
        return result.data;
    }
    const path = "/organization-policies/bonus-policies";
    const today = await policy.getTenantBusinessDate(tenant);
    const day = n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
    const {customerService} = await import("../src/modules/identity/customer/customer.module.js");
    const agent = randomUUID();
    await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id,salary)
        SELECT $1,$2,$3,'Agent','agent',id,300 FROM employee_designations
        WHERE tenant_id=$2 AND system_code='RECOVERY_AGENT'`,[agent,tenant,branch]);
    await pool.query(`INSERT INTO employee_salary_history(tenant_id,employee_id,branch_id,new_salary,reason)
        VALUES ($1,$2,$3,300,'migration_baseline')`,[tenant,agent,branch]);
    Object.assign(manager,{mustChangePassword:false,exp:Math.floor(Date.now()/1000)+900});
    const tx = callback => new PostgresUnitOfWork(pool).execute(async client => {
        await policy.lockTenant(tenant,client);
        return callback({client,actor:manager});
    });
    const sale = async ({client}) => {
        const id = randomUUID();
        const {customerId} = await customerService.forSaleApproval(manager,{
            name:"Test Buyer",cnic:"12345-1234567-1",phone:"03001234567",address:"Test street",income:"100.25"
        },id,client);
        await client.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,manager_id,operator_id,status,total_amount)
            VALUES ($1,$2,$3,$4,$5,$6,'approved',11000)`,[id,tenant,branch,customerId,manager.employeeId,operator.employeeId]);
        return id;
    };
    const sales = (ctx,saleId,employeeId=agent) => svc.recordSalesBonus(ctx,{saleId,employeeId,amount:"11000.00"});
    await assert.rejects(svc.recordSalesBonus({actor:manager,client:pool},{saleId:randomUUID()}),
        /Missing transaction scope/);
    const old = await tx(async ctx => {
        const id = await sale(ctx);
        assert.equal((await sales(ctx,id)).skipped,"unconfigured");
        return id;
    });
    const fixed = {automatic:true,name:"Referral",bonusType:"SALES",effectiveFrom:today,
        calculationType:"FIXED_AMOUNT",fixedAmount:"100.00"};
    await api(manager,path,"POST",fixed,403);
    const first = await api(owner,path,"POST",fixed,201);
    assert.deepEqual(first.designation_ids,[]);
    await api(owner,path,"POST",fixed,409);
    await api(owner,path+"/"+first.id,"PUT",{...fixed,effectiveFrom:day(1),fixedAmount:"50.00"});
    const recovery = await api(owner,path,"POST",{...fixed,bonusType:"RECOVERY",fixedAmount:"10.00"},201);
    await api(owner,path+"/"+recovery.id,"PUT",{automatic:true,bonusType:"RECOVERY",name:"Counter",
        effectiveFrom:day(1),calculationType:"PERCENTAGE",percentage:"50.0000"});
    const percentage = {calculation_type:"PERCENTAGE",percentage:"50.0000"};
    assert.equal(policy.calculateBonusAmount(percentage,"0.01"),"0.01");
    assert.equal(policy.calculateBonusAmount(percentage,"999999999999.99"),"500000000000.00");
    await tx(async ctx => {
        assert.equal((await sales(ctx,old)).skipped,"historical");
        assert.equal((await sales(ctx,await sale(ctx),null)).skipped,"unassigned");
        await ctx.client.query("UPDATE employees SET employment_status='inactive' WHERE id=$1",[agent]);
        assert.equal((await sales(ctx,await sale(ctx))).skipped,"ineligible");
        await ctx.client.query("UPDATE employees SET employment_status='active' WHERE id=$1",[agent]);
    });
    const award = () => tx(async ctx => {
        await ctx.client.query("SAVEPOINT sale_write");
        const id = await sale(ctx);
        await ctx.client.query("RELEASE SAVEPOINT sale_write");
        assert.ok((await sales(ctx,id)).entryId);
        assert.equal((await sales(ctx,id)).skipped,"unchanged");
        return id;
    });
    const cancel = saleId => tx(async ctx => {
        await ctx.client.query("UPDATE sales SET status='cancelled',cancelled_at=clock_timestamp() WHERE id=$1",[saleId]);
        assert.ok((await svc.reverseSalesBonus(ctx,{saleId})).entryId);
        assert.equal((await svc.reverseSalesBonus(ctx,{saleId})).skipped,"unchanged");
    });
    await cancel(await award());
    const paidSale = await award();
    const ids = (await pool.query(`INSERT INTO sale_installments(tenant_id,sale_id,installment_no,due_date,amount)
        VALUES ($1,$2,1,current_date,5000),($1,$2,2,current_date+30,5000) RETURNING id`,[tenant,paidSale])).rows;
    const pay = (amount,splits,revision) => tx(async ({client}) => {
        const repo = new PostgresPaymentRepository(operator,client);
        const payment = await repo.record(paidSale,amount,randomUUID());
        await client.query("SAVEPOINT confirm_write");
        await repo.confirm(payment,splits);
        const ctx = {client,actor:operator};
        const facts = {paymentId:payment.id,employeeId:revision == null ? null : agent,assignmentRevision:revision,amount};
        const result = await svc.recordRecoveryBonus(ctx,facts);
        if (!revision) assert.equal(result.skipped,"unassigned");
        else {
            assert.ok(result.entryId);
            assert.equal((await svc.recordRecoveryBonus(ctx,facts)).skipped,"unchanged");
        }
        await client.query("RELEASE SAVEPOINT confirm_write");
        return payment.id;
    });
    const down = await pay("1000.00",[{kind:"down_payment",amount:"1000.00"}],1);
    const split = await pay("5001.00",ids.map(({id},i)=>({kind:"installment",installmentId:id,
        amount:i ? "1.00" : "5000.00"})),2);
    await pay("1.00",[{kind:"installment",installmentId:ids[1].id,amount:"1.00"}],null);
    const reverse = paymentId => tx(async ctx => {
        await ctx.client.query("SAVEPOINT reversal");
        await new PostgresPaymentRepository(manager,ctx.client).reverse(paymentId,"Correction");
        await ctx.client.query("RELEASE SAVEPOINT reversal");
        assert.ok((await svc.reverseRecoveryBonus(ctx,{paymentId})).entryId);
        assert.equal((await svc.reverseRecoveryBonus(ctx,{paymentId})).skipped,"unchanged");
    });
    await reverse(split);
    const rows = async () => (await pool.query("SELECT * FROM bonus_entries ORDER BY created_at")).rows;
    const before = await rows();
    assert.equal(before.length,6);
    assert.equal(before.at(-1).assignment_revision,"2");
    assert.equal(before.at(-1).amount,"-10.00");
    assert.equal(before[0].policy_snapshot.fixed,"100.00");
    await assert.rejects(pool.query("UPDATE bonus_entries SET amount=1"),{code:"23514"});
    const audit = svc.audit;
    svc.audit = {log:async () => { throw Error("audit unavailable"); }};
    await assert.rejects(award(),/audit unavailable/);
    svc.audit = audit;
    assert.deepEqual(await rows(),before);

    // Advance the test calendar only. Persisted source timestamps and policy dates stay real.
    const businessDate = policy.getTenantBusinessDate.bind(policy);
    const month = offset => new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7)-1+offset,1)).toISOString().slice(0,7);
    policy.getTenantBusinessDate = (tenant,instant,client) => instant == null
        ? month(4)+"-01" : businessDate(tenant,instant,client);
    const salary = n => "/compensation/months/"+month(n)+"/employees/"+agent;
    await api(manager,salary(0),"GET",undefined,403);
    await api(outsider,salary(0),"GET",undefined,404);
    // A concurrent branch maintenance lock must delay the financial read.
    const maintenance = await pool.connect();
    let pending;
    try {
        await maintenance.query("BEGIN");
        await maintenance.query("SELECT id FROM branches WHERE id=$1 FOR UPDATE",[branch]);
        pending = api(owner,salary(0));
        await waitForBlock(maintenance);
    } finally {
        await maintenance.query("ROLLBACK");
        maintenance.release();
    }
    const quote = await pending;
    assert.equal(quote.bonus_paid,"110.00");
    assert.equal(quote.total_paid,"410.00");
    const settle = (n,bonus,status) => api(owner,salary(n)+"/settle","POST",
        {expectedBase:"300.00",expectedBonus:bonus},status);
    await settle(0,"0.00",409);
    await api(manager,salary(0)+"/settle","POST",{expectedBase:"300.00",expectedBonus:"110.00"},403);
    svc.audit = {log:async () => { throw Error("salary audit unavailable"); }};
    await settle(0,"110.00",500);
    svc.audit = audit;
    assert.deepEqual(await api(owner,salary(0)),quote);
    assert.deepEqual((await Promise.all([settle(0,"110.00",null),settle(0,"110.00",null)])).sort(),[201,409]);
    await settle(0,"110.00",409);
    await pool.query("UPDATE employees SET employment_status='inactive' WHERE id=$1",[agent]);
    await reverse(down);
    assert.equal((await rows()).at(-1).employee_id,agent);
    await pool.query("UPDATE employees SET employment_status='active' WHERE id=$1",[agent]);
    const next = await settle(1,"0.00",201);
    assert.equal(next.closing_balance,"-10.00");
    assert.equal(next.total_paid,"300.00");
    policy.getTenantBusinessDate = (tenant,instant,client) => instant == null
        ? month(4)+"-01" : day(1);
    await award();
    await pay("1000.00",[{kind:"down_payment",amount:"1000.00"}],null);
    await pay("0.01",[{kind:"installment",installmentId:ids[1].id,amount:"0.01"}],3);
    policy.getTenantBusinessDate = (tenant,instant,client) => instant == null
        ? month(4)+"-01" : businessDate(tenant,instant,client);
    assert.equal((await rows()).at(-1).amount,"0.01");
    assert.equal((await settle(2,"40.01",201)).total_paid,"340.01");
    assert.equal((await pool.query("SELECT count(*) FROM salary_bonus_entries")).rows[0].count,"9");
    assert.equal((await pool.query("SELECT count(*) FROM audit_logs WHERE entity_type='bonus-entry'")).rows[0].count,"9");
    assert.equal((await pool.query("SELECT count(*) FROM audit_logs WHERE entity_type='monthly-salary'")).rows[0].count,"3");
    await assert.rejects(pool.query("UPDATE monthly_salary_payments SET net_bonus=0"),{code:"23514"});
    await assert.rejects(pool.query("DELETE FROM salary_bonus_entries"),{code:"23514"});
    await assert.rejects(runner({...migration,direction:"down",count:1}),/Cannot discard compensation history/);
});
