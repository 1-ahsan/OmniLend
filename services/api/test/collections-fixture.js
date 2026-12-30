import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import { runner } from "node-pg-migrate";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

export async function disposableCluster(t, close) {
    const dir = mkdtempSync(resolve(".pay-"));
    const cluster = dir + "/pg";
    let started = false;
    const env = { PATH:process.env.PATH, LC_ALL:"C", HOME:dir };
    const { REGRESSION_ROOT, REGRESSION_CTL } = process.env;
    if (REGRESSION_ROOT) Object.assign(env, { REGRESSION_ROOT, REGRESSION_CTL });
    const run = (command,...args) => execFileSync(command,["-D",cluster,...args],{env});
    t.after(async () => {
        await close?.();
        if (started) run("pg_ctl","-m","fast","-w","stop");
        rmSync(dir,{recursive:true});
    });
    run("initdb","-U","postgres","-A","trust","--no-locale","-E","UTF8");
    run("pg_ctl","-l",dir+"/log","-o","-k '"+dir+"' -c listen_addresses=''","-w","start");
    started = true;
    for (const key of Object.keys(process.env)) if (key.startsWith("PG")) delete process.env[key];
    process.env.DATABASE_URL = "postgresql://postgres@localhost/postgres?host="+encodeURIComponent(dir);
    process.env.PERSON_ENCRYPTION_VERSION = "1";
    process.env.PERSON_ENCRYPTION_KEY_V1 = randomBytes(32).toString("base64");
    process.env.PERSON_LOOKUP_KEY_V1 = randomBytes(32).toString("base64");
    process.env.JWT_SECRET = randomUUID();
}

export async function fixture(t) {
    let pool;
    await disposableCluster(t,()=>pool?.end());
    const migrate = (direction="up",count,ignorePattern="016_.*",current=false) => runner({
        databaseUrl:process.env.DATABASE_URL,dir:resolve("../database/migrations"),
        migrationsTable:"test_migrations",ignorePattern:current ? ignorePattern : "07[1-7]_.*|"+ignorePattern,direction,count,log:()=>{}
    });
    await migrate("up",undefined,"(016|02[5-9]|0[3-9][0-9])_.*");
    ({pool} = await import("../src/config/database.js"));
    const tenantId=randomUUID(),branchId=randomUUID();
    await pool.query("INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Test','Owner')",[tenantId]);
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'Main','A')",[branchId,tenantId]);
    async function actor(role,accountType,job,branch=branchId,tenant=tenantId) {
        const id=randomUUID(),employeeId=job ? randomUUID() : null;
        if (job) await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,salary,bonus,employment_status)
            VALUES ($1,$2,$3,'Test',$4,300,10,'active')`,[employeeId,tenant,branch,job]);
        await pool.query(`INSERT INTO users(id,tenant_id,employee_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,$4,'unused',$5,id FROM roles WHERE name=$6`,
            [id,tenant,employeeId,id+"@example.test",accountType,role]);
        return {id,tenantId:tenant,branchId:job ? branch : null,employeeId,role,accountType,token_version:0,
            mustChangePassword:false,exp:Math.floor(Date.now()/1000)+900};
    }
    const owner=await actor("OWNER","tenant_owner");
    const second=randomUUID(), other=randomUUID();
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'Other','B')",[second,tenantId]);
    await pool.query("INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Other','Owner')",[other]);
    const otherOwner=await actor("OWNER","tenant_owner",null,null,other);
    const otherManager=await actor("MANAGER","tenant_manager","manager",second);
    const manager=await actor("MANAGER","tenant_manager","manager");
    const operator=await actor("DATA_OPERATOR","tenant_user","operator");
    const peer=await actor("DATA_OPERATOR","tenant_user","operator");
    await migrate("up",undefined,"(016|066|067|068|069|070)_.*");
    const {customerService}=await import("../src/modules/identity/customer/customer.module.js");
    const sale = () => new PostgresUnitOfWork(pool).execute(async client=>{
        const id=randomUUID();
        const {customerId}=await customerService.forSaleApproval(manager,{
            name:"Test Buyer",cnic:"12345-1234567-1",phone:"03001234567",address:"Test street",income:"100.25"
        },id,client);
        await client.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,manager_id,operator_id,status,total_amount)
            VALUES ($1,$2,$3,$4,$5,$6,'approved',11000)`,[id,tenantId,branchId,customerId,manager.employeeId,operator.employeeId]);
        await client.query(`INSERT INTO sale_installments(tenant_id,sale_id,installment_no,due_date,amount)
            VALUES ($1,$2,2,'2027-02-01',5000),($1,$2,1,'2027-01-01',5000)`,[tenantId,id]);
        return id;
    });
    return {pool,migrate,sale,operator,manager,peer,tenantId,branchId,owner,otherOwner,otherManager};
}
