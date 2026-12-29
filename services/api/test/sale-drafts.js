import { waitForBlock } from "./purchase-concurrency.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { runner } from "node-pg-migrate";
import { identityToken } from "./identity-token.js";

export async function draftTests(t,{pool,row,migration,base,manager,peer,owner,outsider,foreign,operators,input,first}) {
    const [creator,colleague] = operators;
    const permanent = async () => {
        const result = {};
        for (const table of ["persons","customers","guarantors","sale_guarantors","sales","audit_logs"])
            result[table] = (await pool.query(`SELECT * FROM ${table} ORDER BY id`)).rows;
        return result;
    };
    const before = await permanent();
    await t.test("046/047 rollback and replay preserve approved records",async () => {
        await runner({...migration,direction:"down",count:7});
        assert.equal((await row("SELECT to_regclass('sale_drafts') AS name")).name,null);
        await runner({...migration,direction:"up",ignorePattern:"(016|055|056|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
        assert.deepEqual(await permanent(),before);
    });

    async function request(actor,method,id,body,key=randomUUID()) {
        const response = await fetch(base+"/sale-drafts"+(id ? "/"+id : ""),{
            method,headers:{Authorization:"Bearer "+identityToken(actor),
                "Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)
        });
        const result = response.status===204 ? {} : await response.json();
        return {status:response.status,...result};
    }
    async function call(status,...args) {
        const response = await request(...args);
        assert.equal(response.status,status,args[1]+" "+(response.message ?? response.status));
        return response.data;
    }
    const buyer = {...input,cnic:"9999912345678",name:"Private buyer",address:"Private street"};
    const guarantor = {...buyer,cnic:"9999912345679",name:"Private guarantor"};
    const body = {buyer,guarantors:[guarantor,{cnic:input.cnic}]};
    const key = randomUUID();
    await t.test("buyer and guarantor validation, duplicate identities and self-guarantees",async () => {
        for (const field of ["name","cnic","phone","address"]) {
            const incomplete = {...buyer,[field]:undefined};
            await call(400,creator,"POST",null,{buyer:incomplete});
            await call(400,creator,"POST",null,{buyer,guarantors:[{...incomplete,cnic:field==="cnic"?undefined:guarantor.cnic}]});
        }
        for (const data of [{guarantors:[null]},{buyer:{cnic:buyer.cnic}},{buyer,guarantors:[guarantor,guarantor]},
            {buyer,guarantors:[{...buyer,cnic:"99999-1234567-8"}]},
            {buyer:{personId:first.personId},guarantors:[input]}])
            await call(400,creator,"POST",null,data);
        await call(400,creator,"POST",null,body,"");
        await call(404,foreign,"POST",null,{buyer:{personId:first.personId}});
    });

    const draft = await call(201,creator,"POST",null,body,key);
    const {id} = draft;
    await t.test("tenant numbering, simultaneous drafts, idempotency and isolation",async () => {
        assert.equal(draft.number,"SD-000001");
        assert.deepEqual(await call(201,creator,"POST",null,body,key),draft);
        await call(409,creator,"POST",null,{buyer},key);
        const second = await call(201,peer,"POST",null,{buyer:input});
        assert.equal(second.number,"SD-000002");
        assert.equal((await call(200,owner,"GET")).length,2);
        assert.equal((await call(200,colleague,"GET")).length,1);
        assert.equal((await call(200,outsider,"GET")).length,0);
        for (const actor of [outsider,foreign,peer]) await call(404,actor,"GET",id);
        for (const actor of [foreign,peer]) {
            await call(404,actor,"PUT",id,{...body,version:1});
            await call(204,actor,"DELETE",id,{version:1});
        }
        for (const method of ["POST","PUT","DELETE"])
            await call(403,owner,method,method==="POST"?null:id,body);
        await call(204,peer,"DELETE",second.id,{version:1});
    });
    await t.test("same-branch access, masked owner and canonical profiles, encrypted storage",async () => {
        for (const actor of [creator,colleague,manager,owner]) {
            const data = await call(200,actor,"GET",id);
            assert.equal(data.buyer.address,actor===owner ? undefined : buyer.address);
            assert.equal(data.guarantors[0].cnic,actor===owner ? "*****-*******-*" : guarantor.cnic);
            assert.equal(data.guarantors[1].id,first.personId);
            assert.equal(data.guarantors[1].address,undefined);
            assert.equal(data.guarantors[1].phone,"***4567");
        }
        const stored = await row("SELECT encrypted FROM sale_draft_participants WHERE draft_id=$1 AND position=0",[id]);
        assert.ok(stored.encrypted.length>28 && !stored.encrypted.includes(buyer.name));
        const logs = (await pool.query("SELECT * FROM sale_draft_audit WHERE draft_id=$1",[id])).rows;
        assert.ok(logs.some(log => log.actor_id===manager.id && log.action==="draft.viewed"));
        for (const value of [buyer.cnic,buyer.name,buyer.address]) assert.ok(!JSON.stringify(logs).includes(value));
    });
    await t.test("operator edits, manager changes, atomic audit and replay",async () => {
        const edit = {...body,buyer:{...buyer,address:"Edited"},version:1};
        const token = randomUUID();
        const updated = await call(200,colleague,"PUT",id,edit,token);
        assert.equal(updated.version,2);
        assert.deepEqual(await call(200,colleague,"PUT",id,edit,token),updated);
        assert.equal((await call(200,creator,"GET",id)).buyer.address,"Edited");
        await call(200,manager,"PUT",id,{...body,version:2});
        const log = await row("SELECT * FROM sale_draft_audit WHERE actor_id=$1 AND action='draft.updated'",[manager.id]);
        assert.equal(log.old_values.version,2);
        assert.equal(log.new_values.version,3);
        await call(409,creator,"DELETE",id,{version:2});
    });
    await t.test("altered ciphertext fails closed and failed audit rolls back the update",async () => {
        const original = await row("SELECT encrypted FROM sale_draft_participants WHERE draft_id=$1 AND position=0",[id]);
        await pool.query("UPDATE sale_draft_participants SET encrypted=set_byte(encrypted,0,get_byte(encrypted,0)#1) WHERE draft_id=$1 AND position=0",[id]);
        await call(503,creator,"GET",id);
        await pool.query("UPDATE sale_draft_participants SET encrypted=$2 WHERE draft_id=$1 AND position=0",[id,original.encrypted]);
        await pool.query("ALTER TABLE sale_draft_audit ADD CONSTRAINT test_failure CHECK (action<>'draft.updated') NOT VALID");
        try {
            await call(500,colleague,"PUT",id,{buyer,version:3});
        } finally {
            await pool.query("ALTER TABLE sale_draft_audit DROP CONSTRAINT test_failure");
        }
        const saved = await call(200,creator,"GET",id);
        assert.equal(saved.version,3);
        assert.equal(saved.guarantors.length,2);
    });
    await t.test("failed cascade preserves the whole draft",async () => {
        await pool.query(`CREATE FUNCTION refuse_history_delete() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'test rollback'; END $$;
            CREATE TRIGGER refuse_delete BEFORE DELETE ON sale_draft_audit
            FOR EACH ROW EXECUTE FUNCTION refuse_history_delete()`);
        try {
            await call(500,manager,"DELETE",id,{version:3});
        } finally {
            await pool.query("DROP TRIGGER refuse_delete ON sale_draft_audit; DROP FUNCTION refuse_history_delete()");
        }
        assert.equal((await call(200,colleague,"GET",id)).guarantors.length,2);
        assert.deepEqual(await call(201,creator,"POST",null,body,key),draft);
        assert.equal((await row("SELECT count(*) FROM sale_draft_audit WHERE draft_id=$1 AND action='draft.updated'",[id])).count,"2");
    });
    await t.test("competing writes and discard serialize on the expected version",async () => {
        const edit = (actor,version) => request(actor,"PUT",id,{...body,version});
        const results = await Promise.all([edit(creator,3),edit(colleague,3)]);
        assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
        const [update,discard] = await Promise.all([edit(manager,4),request(colleague,"DELETE",id,{version:4})]);
        if (update.status===200) {
            assert.equal(discard.status,409);
            await call(204,colleague,"DELETE",id,{version:5});
        } else assert.deepEqual([update.status,discard.status],[404,204]);
        await call(204,colleague,"DELETE",id,{version:4});
        await call(404,owner,"GET",id);
        for (const table of ["sale_drafts","sale_draft_audit","sale_draft_requests","sale_draft_participants"])
            assert.equal((await row(`SELECT count(*) FROM ${table}`)).count,"0");
        assert.deepEqual(await permanent(),before);
    });
    await t.test("concurrent create retries share a receipt and revoking update blocks edits",async () => {
        const key = randomUUID();
        const create = () => call(201,creator,"POST",null,{buyer},key);
        const [left,right] = await Promise.all([create(),create()]);
        assert.deepEqual(left,right);
        const grant = await row(`DELETE FROM role_permissions
            WHERE role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR')
            AND permission_id=(SELECT id FROM permissions WHERE code='sale_draft:update')
            RETURNING role_id,permission_id`);
        try {
            await call(403,colleague,"PUT",left.id,{buyer,version:1});
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",
                [grant.role_id,grant.permission_id]);
        }
        await call(204,manager,"DELETE",left.id,{version:1});
    });
    await t.test("provisional CNIC replacement preserves permanent records and masked branch access", async () => {
        const snapshot = await permanent();
        const saved = await call(201, creator, "POST", null, {buyer});
        const changed = {...buyer, cnic:guarantor.cnic};
        const [initial, masked] = await Promise.all([creator,owner].map(actor => call(200,actor,"GET",saved.id)));
        assert.equal(initial.buyer.cnic,buyer.cnic);
        assert.equal(masked.buyer.cnic,"*****-*******-*");
        const edit = {buyer:changed, version:saved.version};
        const token = randomUUID();
        const updated = await call(200,colleague,"PUT",saved.id,edit,token);
        assert.deepEqual(await call(200,colleague,"PUT",saved.id,edit,token),updated);
        assert.equal((await call(200,creator,"GET",saved.id)).buyer.cnic,changed.cnic);
        for (const other of [peer,foreign]) await call(404,other,"GET",saved.id);
        assert.deepEqual(await permanent(),snapshot);
        await call(204,creator,"DELETE",saved.id,{version:updated.version});
    });
    await t.test("incomplete drafts retain roles through buyer assignment and removal",async () => {
        const token = randomUUID();
        const partial = {guarantors:[guarantor,{cnic:input.cnic}]};
        const saved = await call(201,creator,"POST",null,partial,token);
        assert.deepEqual(await call(201,creator,"POST",null,partial,token),saved);
        const detail = await call(200,manager,"GET",saved.id);
        assert.equal(detail.buyer,null);
        assert.equal(detail.guarantors[0].cnic,guarantor.cnic);
        assert.equal(detail.guarantors[1].kind,"existing");
        assert.equal((await call(200,owner,"GET",saved.id)).guarantors[0].cnic,"*****-*******-*");
        await call(403,owner,"PUT",saved.id,{version:1,buyer});
        await call(404,peer,"GET",saved.id);
        await call(200,manager,"PUT",saved.id,{...partial,buyer,version:1});
        assert.equal((await call(200,creator,"GET",saved.id)).buyer.cnic,buyer.cnic);
        await call(409,creator,"PUT",saved.id,{version:1});
        await call(200,creator,"PUT",saved.id,{...partial,buyer:null,version:2});
        assert.deepEqual((await call(200,creator,"GET",saved.id)).guarantors,detail.guarantors);
        await call(204,creator,"DELETE",saved.id,{version:3});
        const empty = await call(201,creator,"POST",null,{});
        assert.equal((await call(200,creator,"GET",empty.id)).buyer,null);
        await call(204,creator,"DELETE",empty.id,{version:1});
    });
    // Restore the fixture through 054 for the following policy rollback tests.
    await runner({...migration,direction:"down",count:1,ignorePattern:"(016|055|056|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
    for (const change of ["status='inactive'","deleted_at=now()"]) {
        await t.test("branch change wins against draft mutation "+change,async () => {
            const saved = await call(201,creator,"POST",null,{buyer});
            const client = await pool.connect();
            const scope = [manager.tenantId,manager.branchId];
            try {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[manager.tenantId]);
                const employees = await client.query(`UPDATE employees SET employment_status='inactive'
                    WHERE tenant_id=$1 AND branch_id=$2 AND employment_status='active' RETURNING id`,scope);
                await client.query("UPDATE branches SET "+change+" WHERE tenant_id=$1 AND id=$2",scope);
                const attempt = request(manager,"PUT",saved.id,{buyer,version:1});
                await waitForBlock(client);
                await client.query("COMMIT");
                assert.equal((await attempt).status,403);
                assert.ok([401,403].includes((await request(manager,"DELETE",saved.id,{version:1})).status));
                assert.equal((await call(200,owner,"GET",saved.id)).version,1);
                await client.query("UPDATE branches SET status='active',deleted_at=NULL WHERE tenant_id=$1 AND id=$2",scope);
                await client.query("UPDATE employees SET employment_status='active' WHERE id=ANY($1::uuid[])",
                    [employees.rows.map(r=>r.id)]);
                for (const actor of [manager,...operators]) {
                    actor.token_version = (await row("SELECT token_version FROM users WHERE id=$1",[actor.id])).token_version;
                }
            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            } finally {
                client.release();
            }
            await call(204,manager,"DELETE",saved.id,{version:1});
        });
    }
}
