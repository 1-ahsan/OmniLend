import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runner } from "node-pg-migrate";
import { identityToken } from "./identity-token.js";
import { participationRaces } from "./participation-concurrency.js";
import { validLimit } from "../src/modules/organization-policies/domain/entities/ParticipationLimit.js";

export async function participationTests(t, fixture) {
    const { pool,row,migration,base,owner,outsider,manager,peer,foreign,operators,tenant,first,input,uow } = fixture;
    const { assertApprovalAllowed } = await import("../src/modules/sales/sale-draft/sale-draft.module.js");
    const policy = "/organization-policies/participation-limits";
    const drafts = "/sale-drafts";
    const limits = (maxCustomerParticipation=null,maxGuarantorParticipation=null,maxCombinedParticipation=null) =>
        ({maxCustomerParticipation,maxGuarantorParticipation,maxCombinedParticipation});
    const profile = n => ({...input,cnic:String(8000000000000+n)});
    async function send(actor,path,method="GET",body,key=randomUUID()) {
        const result = await fetch(base+path,{method,headers:{
            Authorization:"Bearer "+identityToken(actor),
            "Content-Type":"application/json","Idempotency-Key":key
        },body:JSON.stringify(body)});
        return {status:result.status,...result.status===204 ? {} : await result.json()};
    }
    async function call(status,...args) {
        const response = await send(...args);
        assert.equal(response.status,status,args[1]+" "+(response.message ?? response.status));
        return response.data;
    }
    const create = (actor,buyer,guarantors=[]) => call(201,actor,drafts,"POST",{buyer,guarantors});
    const discard = (actor,draft) => call(204,actor,drafts+"/"+draft.id,"DELETE",{version:draft.version});
    const current = async () => (await call(200,owner,policy+"/effective")).policy;
    async function publish(data) {
        const {id} = await current();
        return id ? call(200,owner,policy+"/"+id,"PUT",data) : call(201,owner,policy,"POST",data);
    }
    const existing = {personId:first.personId};
    const a = profile(1), b = profile(2), c = profile(3);
    await t.test("054 rollback and upgrade from populated 053 preserve both draft representations",async()=>{
        const draft = await create(manager,a,[existing]);
        const snapshot = async () => (await pool.query("SELECT * FROM sale_draft_participants ORDER BY position")).rows;
        const before = await snapshot();
        assert.equal(before.length,2);
        await runner({...migration,ignorePattern:"(016|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*",direction:"down",count:1});
        assert.equal((await row("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).name,"053_product_permissions");
        assert.equal((await row("SELECT to_regclass('participation_limit_policies') AS name")).name,null);
        await runner({...migration,ignorePattern:"(016|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*",direction:"up"});
        assert.deepEqual(await snapshot(),before);
        await discard(manager,draft);
    });
    await t.test("policy input, defaults, owner-only grants, tenant and permission checks",async()=>{
        assert.deepEqual(await current(),{id:null,...limits()});
        assert.equal(validLimit(2147483647),true);
        for (const v of [-1,1.1,"2",false,2147483648]) {
            assert.equal(validLimit(v),false);
            await call(400,owner,policy,"POST",limits(v));
        }
        for (const body of [{},{...limits(),tenantId:tenant},{...limits(),branchId:null},{...limits(),personId:null}])
            await call(400,owner,policy,"POST",body);
        for (const actor of [manager,operators[0]]) {
            await call(403,actor,policy);
            await call(403,actor,policy+"/effective");
            await call(403,actor,policy,"POST",limits());
        }
        const grants = await pool.query(`SELECT r.name FROM roles r JOIN role_permissions rp ON r.id=rp.role_id
            JOIN permissions p ON p.id=rp.permission_id WHERE p.code LIKE 'participation-limit:%'`);
        assert.deepEqual(grants.rows.map(r=>r.name),["OWNER","OWNER"]);
        const grant = await row(`DELETE FROM role_permissions WHERE permission_id=(SELECT id FROM permissions
            WHERE code='participation-limit:manage') RETURNING *`);
        try { await call(403,owner,policy,"POST",limits()); }
        finally { await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",[grant.role_id,grant.permission_id]); }
        const version = await publish(limits(2147483647,0,2));
        await call(409,owner,policy,"POST",limits());
        await call(409,outsider,policy+"/"+version.id,"PUT",limits());
        assert.equal((await call(200,outsider,policy+"/effective")).configured,false);
        assert.equal((await call(200,outsider,policy)).items.length,0);
        const sql = `INSERT INTO participation_limit_policies(tenant_id,created_by,effective_from,max_customer_participation)
            VALUES ($1,$2,clock_timestamp(),$3)`;
        await assert.rejects(pool.query(sql,[tenant,owner.id,-1]),{code:"23514"});
        await assert.rejects(pool.query(sql,[outsider.tenantId,owner.id,0]),{code:"23503"});
        await assert.rejects(pool.query(sql,[tenant,owner.id,0]),{code:"23P01"});
    });
    await t.test("atomic audit, notifications, explicit reset, stale version and precise history",async()=>{
        const previous = await current();
        for (const table of ["audit_logs","notifications"]) {
            await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT refuse_event CHECK(false) NOT VALID`);
            try { await call(500,owner,policy+"/"+previous.id,"PUT",limits()); }
            finally { await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT refuse_event`); }
            assert.deepEqual(await current(),previous);
        }
        const reset = await publish(limits());
        assert.equal((await send(owner,policy+"/"+previous.id,"PUT",limits())).code,"STALE_PARTICIPATION_POLICY");
        const page = await call(200,owner,policy+"?limit=1&page=2");
        assert.equal(page.items.length,1);
        assert.equal(page.items[0].effectiveTo,reset.effectiveFrom);
        assert.ok(previous.effectiveFrom<reset.effectiveFrom);
        await call(400,owner,policy+"?limit=101");
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE entity_type='participation-limit'")).rows;
        assert.equal(logs.length,2);
        const event = logs.find(r=>r.action==="participation-limit.reset");
        assert.equal(event.actor_user_id,owner.id);
        assert.equal(event.metadata.effectiveFrom,reset.effectiveFrom);
        assert.equal(event.metadata.important,true);
        const notes = await pool.query("SELECT recipient_user_id FROM notifications WHERE entity_type='participation-limit'");
        assert.deepEqual(notes.rows.map(r=>r.recipient_user_id),[owner.id,owner.id]);
    });
    await t.test("role limits, combined capacity, deterministic errors and rejected mutations leave no writes",async()=>{
        const state = async () => row(`SELECT (SELECT last_number FROM sale_draft_counters WHERE tenant_id=$1) AS n,
            (SELECT count(*) FROM sale_draft_requests) AS receipts,(SELECT count(*) FROM sale_draft_audit) AS logs,
            (SELECT count(*) FROM sale_draft_participants) AS participants`,[tenant]);
        const before = await state();
        for (const [config,position,category] of [[limits(0,0,0),0,"customer"],[limits(null,0),1,"guarantor"],
            [limits(null,null,0),0,"combined"]]) {
            await publish(config);
            assert.deepEqual(await send(manager,drafts,"POST",{buyer:a,guarantors:[b,c]}),
                {status:409,message:"Participation limit exceeded",code:"PARTICIPATION_LIMIT_EXCEEDED",position,category});
        }
        assert.deepEqual(await state(),before);
    });
    await t.test("grandfathered edits, reorder, role changes, replay, strict transition and identity rollback",async()=>{
        await publish(limits(1,1,1));
        const key = randomUUID();
        const body = {buyer:a,guarantors:[b,c]};
        const saved = await call(201,manager,drafts,"POST",body,key);
        const path = drafts+"/"+saved.id;
        const other = await create(foreign,a);
        const blocked = await send(peer,drafts,"POST",{buyer:profile(4),guarantors:[profile(5),b]});
        assert.equal(blocked.position,2);
        assert.equal(blocked.category,"guarantor");
        await call(409,peer,drafts,"POST",{buyer:b});
        const strict = () => uow.execute(async client=>{
            await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            const rows = (await client.query("SELECT position,cnic_lookup AS lookup FROM sale_draft_participants WHERE draft_id=$1",[saved.id])).rows;
            await assertApprovalAllowed(manager,rows,saved.id,client);
        });
        await strict();
        await publish(limits(1,1,0));
        await assert.rejects(strict(),{code:"PARTICIPATION_LIMIT_EXCEEDED"});
        assert.deepEqual(await call(201,manager,drafts,"POST",body,key),saved);
        await call(200,manager,path,"PUT",{version:1,buyer:{...a,name:"Edited"},guarantors:[c,b]});
        await call(200,manager,path,"PUT",{version:2,buyer:b,guarantors:[a]});
        await publish(limits(0,0,0));
        await call(409,manager,path,"PUT",{version:3,buyer:a,guarantors:[b]});
        await call(409,manager,path,"PUT",{version:3,buyer:c});
        const original = await call(200,manager,path);
        assert.equal(original.version,3);
        assert.equal(original.buyer.cnic,b.cnic);
        await call(409,manager,path,"PUT",{version:2,buyer:b});
        const edited = await call(200,manager,path,"PUT",{version:3,buyer:b});
        await discard(manager,edited);
        await discard(foreign,other);
        await publish(limits(1));
        const locked = await create(peer,a);
        const changed = await create(manager,b);
        await call(409,manager,drafts+"/"+changed.id,"PUT",{version:1,buyer:a});
        await call(409,peer,drafts,"POST",{buyer:b});
        await discard(peer,locked);
        const replaced = await call(200,manager,drafts+"/"+changed.id,"PUT",{version:1,buyer:a});
        await discard(peer,await create(peer,b));
        await discard(manager,replaced);
    });
    await participationRaces(t,{...fixture,policy,drafts,limits,profile,send,call,create,discard,current,publish});
    await publish(limits());
}
