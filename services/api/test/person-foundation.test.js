import { saleApprovalTests } from "./sale-approval.js";
import { commercialPolicyTests } from "./commercial-policies.js";
import { participationTests } from "./participation-limits.js";
import { branchCorrectionTests } from "./person-correction-branch-lifecycle.js";
import { correctionTests } from "./person-corrections.js";
import { draftTests } from "./sale-drafts.js";
import { guarantorTests } from "./guarantor-foundation.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { identityToken } from "./identity-token.js";
import { tenantWriteAuthorization } from "./tenant-write-authorization.js";
import { runner } from "node-pg-migrate";

test("person and customer foundation", async t => {
    process.env.PGTZ = "Asia/Karachi";
    const dir = mkdtempSync(resolve(".person-test-"));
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
        migrationsTable: "test_migrations", ignorePattern: "(016|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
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
            [legacy[role],tenant,role === "operator" ? second : branch,role,"active"]);
    }
    async function account(tenantId,accountType,role,employeeId = null) {
        const id = randomUUID();
        await pool.query(`INSERT INTO users(id,tenant_id,employee_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,$4,'unused',$5,id FROM roles WHERE name=$6`,
            [id,tenantId,employeeId,id+"@example.test",accountType,role]);
        return { id, tenantId, role, employeeId, accountType, token_version: 0, purpose: "access",
            mustChangePassword:false, exp:Math.floor(Date.now()/1000)+900 };
    }
    const owner = await account(tenant,"tenant_owner","OWNER");
    const outsider = await account(other,"tenant_owner","OWNER");
    const manager = await account(tenant,"tenant_manager","MANAGER",legacy.manager);
    const operator = await account(tenant,"tenant_user","DATA_OPERATOR",legacy.operator);
    async function branchManager(tenantId,branchId) {
        const employeeId = randomUUID();
        await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,salary,bonus,employment_status)
            VALUES ($1,$2,$3,'Manager','manager',300,10,'active')`,[employeeId,tenantId,branchId]);
        return {...await account(tenantId,"tenant_manager","MANAGER",employeeId),branchId};
    }
    const operators = [];
    for (let i=0;i<2;i++) {
        const employeeId = randomUUID();
        await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,salary,bonus,employment_status)
            VALUES ($1,$2,$3,'Operator','operator',300,10,'active')`,[employeeId,tenant,branch]);
        operators.push({...await account(tenant,"tenant_user","DATA_OPERATOR",employeeId),branchId:branch});
    }
    const closureBranch = randomUUID();
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'Closure','CL')",[closureBranch,tenant]);
    const closureManager = await branchManager(tenant,closureBranch);
    const peer = await branchManager(tenant,third);
    const foreign = await branchManager(other,foreignBranch);
    await runner({ ...migration, direction: "up", ignorePattern: "(016|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*" });
    const row = async (sql, args = []) => (await pool.query(sql, args)).rows[0];
    const original = await row("INSERT INTO customers(tenant_id,name) VALUES ($1,'Legacy') RETURNING *",[tenant]);
    const sale = await row(`INSERT INTO sales(tenant_id,customer_id,branch_id,operator_id)
        VALUES ($1,$2,$3,$4) RETURNING *`,[tenant,original.id,second,legacy.operator]);
    await t.test("ordinary and customer searches still work at migration 044",async () => {
        await runner({...migration,direction:"up",ignorePattern:"(016|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
        const {personService} = await import("../src/modules/identity/person/person.module.js");
        assert.deepEqual((await personService.search(owner,{})).data,[]);
        assert.deepEqual((await personService.search(owner,{relationship:"customer"})).data,[]);
        await assert.rejects(personService.search(owner,{relationship:"guarantor"}),{statusCode:403});
    });
    await t.test("migration rollback and replay preserve incomplete customers and sales",async () => {
        const historical = {...migration,direction:"up",ignorePattern:"(016|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"};
        await runner(historical);
        assert.equal((await row("SELECT * FROM customers")).person_id,null);
        await runner({...migration,direction:"down",count:7});
        assert.deepEqual(await row("SELECT * FROM customers"),original);
        await runner(historical);
        assert.deepEqual(await row("SELECT * FROM sales"),sale);
        await runner({...migration,direction:"up",ignorePattern:"(016|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
        await assert.rejects(runner({...migration,direction:"up"}),/Customer reconciliation required/);
        assert.deepEqual(await row("SELECT * FROM sales"),sale);
        assert.equal((await row("SELECT name FROM customers")).name,original.name);
        // Retire only the deliberately unlinked fixture after checking the migration refused it.
        await pool.query("DELETE FROM sales WHERE id=$1",[sale.id]);
        await pool.query("DELETE FROM customers WHERE id=$1",[original.id]);
        await runner({...migration,direction:"up"});
    });
    const { customerService } = await import("../src/modules/identity/customer/customer.module.js");
    const { PostgresUnitOfWork } = await import("../src/config/PostgresUnitOfWork.js");
    const uow = new PostgresUnitOfWork(pool);
    manager.branchId = branch;
    const secret = () => randomBytes(32).toString("base64");
    process.env.PERSON_ENCRYPTION_VERSION = "1";
    process.env.PERSON_ENCRYPTION_KEY_V1 = secret();
    process.env.PERSON_LOOKUP_KEY_V1 = secret();
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function api(actor, path = "", method = "GET", data, status = 200) {
        const response = await fetch(base + path, { method, headers: {
            Authorization: "Bearer " + (actor ? identityToken(actor) : "invalid"),
            "Content-Type": "application/json"
        }, body: JSON.stringify(data) });
        const result = await response.json();
        assert.equal(response.status, status, method + " " + path);
        return result;
    }
    const input = {name:"Test Buyer",cnic:"12345-1234567-1",phone:"03001234567",address:"Test street",
        email:"buyer@example.test",income:"100.25"};
    const approveFixture = (actor,data,status = "approved") => uow.execute(async client => {
        const id = randomUUID();
        const result = await customerService.forSaleApproval(actor,data,id,client);
        await client.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,manager_id,operator_id,status)
            VALUES ($1,$2,$3,$4,$5,$6,$7)`,[id,actor.tenantId,actor.branchId,result.customerId,actor.employeeId,actor.employeeId,status]);
        return result;
    });

    await t.test("no registration routes, missing approval and invalid inputs roll back",async () => {
        await api(owner,"/persons","POST",input,404);
        await api(owner,"/customers","POST",input,404);
        await api(owner,"/customers/"+original.id,"GET",undefined,404);
        await assert.rejects(approveFixture(owner,input),{statusCode:403});
        await assert.rejects(approveFixture(manager,input,"rejected"),{code:"23514"});
        await assert.rejects(uow.execute(client => customerService.forSaleApproval(manager,input,randomUUID(),client)));
        for (const patch of [{cnic:"123"}, {phone:"abc"}, {address:""}, {tenantId:other}, {income:-1}])
            await assert.rejects(approveFixture(manager,{...input,...patch}),{statusCode:400});
        assert.equal((await row("SELECT count(*)::int n FROM persons")).n,0);
        assert.equal((await row("SELECT count(*)::int n FROM audit_logs WHERE entity_type IN ('person','customer')")).n,0);
    });

    const [first,next] = await Promise.all([approveFixture(manager,input),
        approveFixture(peer,{...input,cnic:"1234512345671"})]);
    const path = "/persons/"+first.personId;
    const origin = (await row("SELECT established_branch_id FROM customers WHERE id=$1",[first.customerId])).established_branch_id;
    const local = origin === branch ? manager : peer;
    const remote = origin === branch ? peer : manager;
    await t.test("concurrent approvals reuse identity and relationship, conflicts need review",async () => {
        assert.deepEqual(first,next);
        assert.deepEqual(await approveFixture(manager,{personId:first.personId,version:1}),first);
        await assert.rejects(approveFixture(manager,{...input,name:"Other"}),{statusCode:409});
        await assert.rejects(approveFixture(manager,{personId:first.personId,version:2}),{statusCode:409});
        const person = await row("SELECT * FROM persons");
        assert.equal(person.cnic_encrypted.length,41);
        assert.equal(person.cnic_lookup.length,32);
        assert.equal((await row("SELECT * FROM customers WHERE person_id=$1",[first.personId])).cnic,undefined);
        const shared = await approveFixture(manager,{...input,cnic:"1234512345672"});
        assert.notEqual(shared.personId,first.personId);
        assert.equal((await row("SELECT count(*)::int n FROM persons")).n,2);
    });

    await t.test("tenant isolation, masked discovery, scoped detail and redacted audit",async () => {
        await api(null,"/persons","GET",undefined,401);
        await api(outsider,path,"GET",undefined,404);
        await api(outsider,"/customers/"+first.customerId,"GET",undefined,404);
        assert.equal((await api(outsider,"/persons/lookup","POST",{cnic:input.cnic})).data,null);
        const lookup = (await api(operator,"/persons/lookup","POST",{cnic:input.cnic})).data;
        assert.equal(lookup.id,first.personId);
        assert.equal((await api(operator,"/persons/search","POST",{name:"test"})).data.length,2);
        assert.equal((await api(operator,"/persons?relationship=customer&limit=1")).data.length,1);
        for (const data of [lookup,(await api(operator,path)).data,
            (await api(operator,"/customers/"+first.customerId)).data.person]) {
            assert.equal(data.phone,"***4567");
            assert.equal(data.address,undefined);
            assert.equal(data.cnic,"*****-*******-*");
            assert.equal(data.income,undefined);
        }
        await api(operator,path+"?sensitive=true","GET",undefined,403);
        await api(remote,path+"?sensitive=true","GET",undefined,403);
        await api(remote,path);
        for (const actor of [owner,local]) {
            const sensitive = (await api(actor,path+"?sensitive=true")).data;
            assert.equal(sensitive.cnic,"1234512345671");
            assert.equal(sensitive.verified,undefined);
        }
        assert.equal((await api(operator,path+"/relationships")).data.customer.id,first.customerId);
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE entity_type IN ('person','customer')")).rows;
        assert.equal(logs.length,6);
        for (const value of [...Object.values(input),"1234512345671"])
            assert.ok(!JSON.stringify(logs).includes(value));
    });

    await t.test("the same CNIC in another tenant has an independent index and identity",async () => {
        const result = await approveFixture(foreign,input);
        assert.notEqual(result.personId,first.personId);
        assert.equal((await api(outsider,"/persons/lookup","POST",{cnic:input.cnic})).data.id,result.personId);
        const counts = await row("SELECT count(DISTINCT cnic_lookup)::int n FROM persons");
        assert.equal(counts.n,3);
    });

    await guarantorTests(t,{pool,row,uow,api,tenant,manager,peer,owner,operator,outsider,input,first,approveFixture});
    await draftTests(t,{pool,row,migration,base,manager,peer,owner,outsider,foreign,operators,input,first});
    await participationTests(t,{pool,row,migration,base,owner,outsider,manager,peer,foreign,operators,tenant,first,input,uow,closureManager,approveFixture});
    await tenantWriteAuthorization(t, { pool, row, uow, api, owner, manager, operator:operators[0],
        tenant, input, first, customerService });
    await correctionTests(t,{pool,row,migration,base,manager,peer,operator,owner,outsider,foreign,operators,first,input,uow,tenant});

    await branchCorrectionTests(t,{pool,row,tenant,manager,operators,operator,owner,api,first});

    // Commercial fixtures leave outstanding purchases, which preclude branch deactivation.
    await commercialPolicyTests(t,{pool,row,migration,base,owner,outsider,manager,peer,foreign,operator:operators[0],tenant});
    await saleApprovalTests(t,{pool,row,migration,base,owner,manager,peer,foreign,operator:operators[0],tenant,uow});

    await t.test("revoking sensitive access blocks disclosure without hiding masked profiles",async () => {
        await pool.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
            AND permission_id=(SELECT id FROM permissions WHERE code='person:view_sensitive')`);
        await api(local,path+"?sensitive=true","GET",undefined,403);
        await api(local,path);
    });

    await t.test("invalid keys and altered ciphertext fail closed",async () => {
        const lookup = process.env.PERSON_LOOKUP_KEY_V1;
        delete process.env.PERSON_LOOKUP_KEY_V1;
        await api(owner,"/persons/lookup","POST",{cnic:input.cnic},503);
        process.env.PERSON_LOOKUP_KEY_V1 = secret();
        await assert.rejects(approveFixture(manager,input),{statusCode:503});
        process.env.PERSON_LOOKUP_KEY_V1 = lookup;
        process.env.PERSON_ENCRYPTION_VERSION = "2";
        process.env.PERSON_ENCRYPTION_KEY_V2 = secret();
        assert.equal((await api(owner,path+"?sensitive=true")).data.cnic,"1234512345671");
        await assert.rejects(pool.query("UPDATE persons SET cnic_encrypted=set_byte(cnic_encrypted,0,get_byte(cnic_encrypted,0)#1) WHERE id=$1",[first.personId]),{code:"23514"});
        const { IdentityKeys } = await import("../src/modules/identity/person/infrastructure/IdentityKeys.js");
        const { PostgresPersonRepository } = await import("../src/modules/identity/person/infrastructure/PostgresPersonRepository.js");
        const copy = await new PostgresPersonRepository(pool).find(tenant,{id:first.personId});
        copy.encrypted[0] ^= 1;
        assert.throws(() => new IdentityKeys().open(tenant,copy),{statusCode:503});
    });
});
