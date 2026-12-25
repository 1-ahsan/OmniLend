import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pool } from "../src/config/database.js";
import { customerRelationships } from "../src/customer/customer-relationships.js";
import { createGuarantorRelationships } from "../src/guarantor/guarantor-relationships.js";
import { PersonService } from "../src/person/application/services/PersonService.js";
import { GetPersonRelationships } from "../src/person/application/usecases/GetPersonRelationships.js";
import { GetPersonById } from "../src/person/application/usecases/GetPersonById.js";

const personId = randomUUID();
const manager = { id:randomUUID(), role:"MANAGER", tenantId:randomUUID(), branchId:randomUUID(), employeeId:randomUUID() };
const owner = { id:randomUUID(), role:"OWNER", tenantId:manager.tenantId };
const summary = { id:randomUUID(), establishedAt:new Date() };
const client = { getTransactionStatus:() => "T", query:assert.fail };

test("Person uses relationship projections without importing approval roots or foreign repositories", () => {
    const source = file => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");
    const root = source("person/person.module.js");
    assert.doesNotMatch(root, /Postgres(Customer|Guarantor)Repository|customer\.module|guarantor\.module/);
    for (const module of ["customer","guarantor"]) {
        assert.ok(root.includes(module + "-relationships.js"));
        assert.doesNotMatch(source(module + "/" + module + "-relationships.js"), /\.module\.js/);
    }
    assert.deepEqual(Object.keys(customerRelationships).sort(), ["establishmentBranch","summary"]);
    assert.deepEqual(Object.keys(createGuarantorRelationships(assert.fail)), ["summary"]);
});

test("Customer summary uses the actor tenant and omits profile, branch and sale metadata", async t => {
    t.mock.method(pool, "query", async (_, params) => {
        assert.equal(params[1], personId);
        return { rows: params[0] === manager.tenantId
            ? [{...summary, personId, branchId:manager.branchId, phone:"private"}] : [] };
    });
    assert.deepEqual(await customerRelationships.summary(manager,personId), summary);
    assert.equal(await customerRelationships.summary({...manager,tenantId:randomUUID()},personId), null);
});

test("establishment branch requires the active caller transaction and returns only its branch ID", async t => {
    t.mock.method(pool, "query", () => assert.fail("Unexpected pool fallback"));
    for (const tx of [undefined, {}, pool, {...client,getTransactionStatus:() => "I"}]) {
        await assert.rejects(customerRelationships.establishmentBranch(manager,personId,tx), /active transaction/);
    }
    const tx = {...client, query:async (_,params) => {
        assert.deepEqual(params, [manager.tenantId,personId]);
        return { rows:[{...summary, branchId:manager.branchId}] };
    }};
    assert.equal(await customerRelationships.establishmentBranch(manager,personId,tx), manager.branchId);
    tx.query = async () => ({rows:[]});
    assert.equal(await customerRelationships.establishmentBranch(manager,personId,tx), null);
});

test("includeHistory cannot bypass Guarantor visibility, role or history permission", async t => {
    const grants = new Set();
    const queries = createGuarantorRelationships(async (_,code) => grants.has(code));
    const query = t.mock.method(pool,"query",async (_,args) => {
        assert.deepEqual(args,[manager.tenantId,personId]);
        return {rows:[{...summary,private:true}]};
    });
    assert.equal(await queries.summary(manager,personId,true), undefined);
    assert.equal(query.mock.callCount(),0);
    grants.add("guarantor:view");
    assert.deepEqual(await queries.summary(manager,personId,true), summary);
    grants.add("guarantor:history");
    assert.deepEqual(await queries.summary({...manager,role:"DATA_OPERATOR"},personId,true), summary);
    assert.deepEqual(await queries.summary(owner,personId,false), summary);
});

test("Guarantor history keeps tenant, manager branch and owner scope with minimal projections", async t => {
    const queries = createGuarantorRelationships(async () => true);
    const links = [manager.branchId,randomUUID()].map(branchId => ({branchId,saleId:randomUUID(),approvedAt:new Date()}));
    t.mock.method(pool,"query",async (_, [tenant,id,all,branch]) => {
        assert.equal(id,personId);
        if (tenant !== manager.tenantId) return {rows:[]};
        if (all === undefined) return {rows:[summary]};
        return {rows:links.filter(link => all || link.branchId === branch).map(link => ({...link,personId}))};
    });
    assert.deepEqual(await queries.summary(manager,personId,true), {...summary,participations:[links[0]]});
    assert.deepEqual(await queries.summary(owner,personId,true), {...summary,participations:links});
    assert.equal(await queries.summary({...owner,tenantId:randomUUID()},personId,true), null);
});

test("Person requires both discovery grants and distinguishes hidden from absent relationships", async () => {
    const grants = new Set();
    const repository = { allowed:async (_,code) => grants.has(code), find:async () => ({id:personId}) };
    const service = new PersonService({repository, getRelationships:new GetPersonRelationships(
        repository, async () => summary, async () => grants.has("guarantor:view") ? null : undefined
    )});
    const read = () => service.relationships(manager,personId);
    await assert.rejects(read(), {statusCode:403});
    grants.add("person:view_relationships");
    await assert.rejects(read(), {statusCode:403});
    grants.add("customer:view");
    assert.deepEqual(await read(), {personId,customer:summary});
    grants.add("guarantor:view");
    assert.deepEqual(await read(), {personId,customer:summary,guarantor:null});
});

test("sensitive Person access checks grants and establishment branch before audited retrieval", async () => {
    const grants = new Set(["person:view"]);
    const events = [];
    const repository = {
        allowed:async (_,code,tx) => { assert.equal(tx,client); return grants.has(code); },
        find:async (tenant,{id},tx) => {
            assert.equal(tx,client);
            assert.equal(tenant,manager.tenantId);
            return {id,name:"Example",phone:"03001234567",version:1};
        }
    };
    const service = new PersonService({
        repository,unitOfWork:{execute:callback => callback(client)},keys:() => ({open:() => "private"}),
        establishmentBranch:async (_,id,tx) => {
            assert.equal(tx,client);
            assert.equal(id,personId);
            return manager.branchId;
        },
        getPerson:new GetPersonById(repository,{log:async (event,tx) => {
            assert.equal(tx,client);
            events.push(event.action);
        }})
    });
    const read = actor => service.get(actor,personId,{sensitive:"true"});
    await assert.rejects(read(manager),{statusCode:403});
    grants.add("person:view_sensitive");
    await assert.rejects(read({...manager,branchId:randomUUID()}),{statusCode:403});
    assert.deepEqual(events,[]);
    assert.equal((await read(manager)).cnic,"private");
    assert.equal((await read(owner)).cnic,"private");
    assert.deepEqual(events,["person.sensitive_viewed","person.sensitive_viewed"]);
});
