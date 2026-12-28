import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { PersonService } from "../src/modules/identity/person/application/services/PersonService.js";
import { SaleDraftService } from "../src/modules/sales/sale-draft/application/SaleDraftService.js";
import { DraftParticipants } from "../src/modules/sales/sale-draft/application/DraftParticipants.js";
import { validateDraft, snapshot } from "../src/modules/sales/sale-draft/domain/SaleDraft.js";

const actor = { role:"MANAGER", tenantId:randomUUID(), branchId:randomUUID(), employeeId:randomUUID() };
const owner = { tenantId:actor.tenantId, role:"OWNER" };
const lookup = Buffer.alloc(32, 1);
const row = { id:randomUUID(), name:"Example", phone:"03001234567", lookup, encrypted:Buffer.alloc(40), address:"private" };

function fixture() {
    const events = [];
    const client = { query:assert.fail, getTransactionStatus:() => "T" };
    const state = { client, events };
    state.service = new PersonService({
        authorizationService: { async authorizeWrite(user, permission, tx) {
            assert.equal(user, actor);
            assert.equal(tx, client);
            events.push(permission);
            if (permission === state.denied) throw Object.assign(new Error("Denied"), {statusCode:403});
        } },
        repository: {
            async allowed(user, permission, tx) {
                assert.equal(tx, client);
                events.push(permission);
                return permission !== state.denied;
            },
            async checkKeys(checks, tx, register) {
                assert.equal(tx, client);
                assert.deepEqual(checks, ["checks"]);
                events.push(register ? "register" : "verify");
                if (state.invalid) throw Object.assign(new Error("Identity protection unavailable"), {statusCode:503});
            },
            async find(tenant, query, tx) {
                assert.equal(tx, client);
                assert.equal(tenant, actor.tenantId);
                if (query.id) assert.equal(query.id, row.id);
                else assert.deepEqual(query.lookup, lookup);
                events.push("find");
                return state.person;
            }
        },
        keys: () => ({
            checks: () => ["checks"],
            lookup(tenant, cnic) {
                assert.equal(tenant, actor.tenantId);
                assert.equal(cnic, "1234512345671");
                return lookup;
            },
            open(tenant, person) {
                assert.equal(tenant, actor.tenantId);
                assert.equal(person, row);
                events.push("open");
                return "private";
            }
        })
    });
    return state;
}

test("Sales injects only draft identity access and never constructs a Person repository", async () => {
    const root = new URL("../src/modules/sales/sale-draft/", import.meta.url);
    for (const file of readdirSync(root, {recursive:true}).filter(name => name.endsWith(".js"))) {
        assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"), /PersonRepository|personService\.repository/);
    }
    const {service, client, events} = fixture();
    const drafts = new SaleDraftService({
        unitOfWork:{execute:work => work(client)},
        repository:() => ({ lockBranch:async () => { events.push("lock"); return true; } }),
        identityForDraft:service.forDraft.bind(service),
        keys:() => ({}),
        write:{execute:({identity}) => Object.keys(identity)}
    });
    assert.deepEqual(await drafts.execute(actor,{action:"update"}), ["resolve"]);
    assert.deepEqual(events, ["lock","sale_draft:update","person:lookup","register"]);
    await assert.rejects(drafts.execute(actor,{action:"list"}), {statusCode:400});
});

test("draft capabilities reject unsupported modes, invalid clients and use after commit", async () => {
    const {service, client, events} = fixture();
    for (const tx of [undefined, {}, {query:assert.fail}, ...["I","E"].map(status => ({...client,getTransactionStatus:()=>status}))]) {
        await assert.rejects(service.forDraft(actor,tx,"create"), {statusCode:500});
    }
    for (const mode of [undefined,"approval","sensitive","lookup"]) {
        await assert.rejects(service.forDraft(actor,client,mode), {statusCode:400});
    }
    assert.deepEqual(events, []);
    const view = await service.forDraft(actor,client,"view");
    client.getTransactionStatus = () => "I";
    await assert.rejects(view.read(lookup), {statusCode:500});
});

test("mode selection cannot bypass draft or Person permissions or allow owner writes", async () => {
    const f = fixture();
    for (const mode of ["create","update","discard"]) {
        await assert.rejects(f.service.forDraft(owner,f.client,mode), {statusCode:403});
    }
    for (const [mode, denied] of [["create","person:lookup"],["view","person:view"],["update","sale_draft:update"],
        ["list","sale_draft:view"],["discard","sale_draft:discard"]]) {
        f.denied = denied;
        await assert.rejects(f.service.forDraft(actor,f.client,mode), {statusCode:403});
    }
    assert.ok(!f.events.includes("register") && !f.events.includes("verify"));
});

test("list and discard expose no participant access and only discard registers keys", async () => {
    const {service,client,events} = fixture();
    assert.deepEqual(await service.forDraft(owner,client,"list"), {});
    assert.deepEqual(await service.forDraft(actor,client,"discard"), {});
    assert.deepEqual(events, ["sale_draft:view","sale_draft:discard","register"]);
});

test("draft key verification fails closed before identity resolution", async () => {
    const f = fixture();
    f.invalid = true;
    for (const mode of ["view","create","update","discard"]) {
        await assert.rejects(f.service.forDraft(actor,f.client,mode), {statusCode:503});
    }
    assert.ok(!f.events.includes("find"));
});

test("resolution projects only lookup and optional ID and checks duplicates before opening a Person", async () => {
    const f = fixture();
    const identity = await f.service.forDraft(actor,f.client,"create");
    const input = {cnic:"12345-1234567-1"};
    const checkToken = (...args) => assert.deepEqual(args, [lookup.toString("hex")]);
    assert.deepEqual(await identity.resolve(input,checkToken), {lookup});
    await assert.rejects(identity.resolve({personId:row.id},checkToken), {statusCode:404});
    f.person = row;
    assert.deepEqual(await identity.resolve(input,checkToken), {lookup,personId:row.id});
    f.events.length = 0;
    const restricted = { resolve: (selector, checkToken) => {
        assert.deepEqual(selector, selector.personId ? {personId:row.id} : input);
        return identity.resolve(selector, checkToken);
    } };
    await assert.rejects(new DraftParticipants().resolve({actor,identity:restricted},randomUUID(),1,
        [{personId:row.id},{...input,address:"private"}]), {statusCode:400,message:"Duplicate participant"});
    assert.deepEqual(f.events, ["find","open","find"]);
});

test("detail re-resolves provisional identities, checks expected ID and returns only masked data", async () => {
    const f = fixture();
    const identity = await f.service.forDraft(owner,f.client,"view");
    assert.deepEqual(Object.keys(identity), ["read"]);
    assert.deepEqual(f.events, ["sale_draft:view","person:view","verify"]);
    assert.equal(await identity.read(lookup), null);
    await assert.rejects(identity.read(lookup,row.id), {statusCode:409});
    f.person = row;
    await assert.rejects(identity.read(lookup,randomUUID()), {statusCode:409});
    assert.ok(!f.events.includes("open"));
    const expected = {id:row.id,name:row.name,cnic:"*****-*******-*",phone:"***4567"};
    assert.deepEqual(await identity.read(lookup,row.id), expected);
    const repo = {participants:async () => [{position:0,lookup,personId:null}]};
    const result = await new DraftParticipants().read({actor:owner,repo,identity}, {id:randomUUID()});
    assert.deepEqual(result.buyer, {kind:"existing",...expected});
});

test("buyerless drafts preserve guarantor positions, encryption context and audit roles", async () => {
    const participants = new DraftParticipants();
    const id = randomUUID();
    const profile = {name:"Example",phone:"03001234567",address:"Example",cnic:"1234512345671"};
    const other = {personId:randomUUID()};
    const identity = {
        async resolve(input, unique) {
            unique(input.personId ?? input.cnic);
            return input.personId ? {personId:input.personId,lookup:Buffer.alloc(32,2)} : {lookup};
        },
        async read(token,personId) { return personId ? {id:personId} : null; }
    };
    const keys = {
        version:1,
        protect(scope) { return Buffer.from(JSON.stringify(scope)); },
        reveal(scope,row) {
            assert.deepEqual(JSON.parse(row.encrypted.toString()),scope);
            return profile;
        }
    };
    const context = {actor,identity,keys};
    for (const [version,body,expected] of [
        [1,{guarantors:[profile,other]},[1,2]],
        [2,{version:1,buyer:other,guarantors:[profile]},[0,1]],
        [3,{version:2,buyer:null,guarantors:[profile]},[1]],
        [4,{version:3},[]]
    ]) {
        const inputs = validateDraft(version===1 ? "create" : "update",body,"key");
        const rows = await participants.resolve(context,id,version,inputs);
        assert.deepEqual(snapshot(version,rows).participants.map(p=>p.position),expected);
        const repo = {participants:async () => rows};
        const detail = await participants.read({...context,repo},{id,version});
        assert.equal(detail.buyer?.id ?? null,body.buyer?.personId ?? null);
        assert.equal(detail.guarantors.length,body.guarantors?.length ?? 0);
        if (body.guarantors) assert.equal(detail.guarantors[0].cnic,profile.cnic);
    }
    const duplicate = validateDraft("create",{guarantors:[other,other]},"key");
    await assert.rejects(participants.resolve(context,id,1,duplicate),{statusCode:400});
});

test("only the buyer slot accepts an absent participant", () => {
    assert.deepEqual(validateDraft("create",{},"key"),[null]);
    for (const body of [{buyer:false},{buyer:{}},{guarantors:null},{guarantors:[null]}]) {
        assert.throws(()=>validateDraft("create",body,"key"),{statusCode:400});
    }
});
