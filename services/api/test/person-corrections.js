import assert from "node:assert/strict";
import { runner } from "node-pg-migrate";
import { randomUUID } from "node:crypto";
import { identityToken } from "./identity-token.js";
import { canonicalCustomerTests } from "./canonical-customer.js";
import { correctionConcurrency } from "./person-correction-concurrency.js";

export async function correctionTests(t,fixture) {
    const {pool,row,migration,base,manager,peer,operator,owner,outsider,foreign,operators,first,input,uow} = fixture;
    await runner({...migration,direction:"down",count:2,ignorePattern:"(016|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
    await canonicalCustomerTests(t,fixture);
    const [author,other] = operators;
    const {personCorrectionService:service} = await import("../src/modules/identity/person/person.module.js");
    const {personId} = first;
    const root = "/person-corrections";
    const status = "/persons/"+personId+"/correction-status";
    const person = () => row("SELECT * FROM persons WHERE id=$1",[personId]);
    const original = await person();
    const changes = {name:"Corrected buyer",phone:"03009990000",occupation:"Teacher"};
    const body = {personId,personVersion:1,changes};
    const reasonCode = "INACCURATE_INFORMATION";
    const payload = id => row("SELECT * FROM person_correction_payloads WHERE request_id=$1",[id]);
    const eligible = (ids=[personId]) => uow.execute(client => service.assertSaleApprovalEligible(manager,ids,client));
    async function request(actor,method,path,data) {
        const response = await fetch(base+path,{method,headers:{
            Authorization:"Bearer "+identityToken(actor),
            "Content-Type":"application/json","Idempotency-Key":randomUUID()
        },body:JSON.stringify(data)});
        assert.equal(response.headers.get("cache-control"),"no-store");
        return {status:response.status,...(response.status===204 ? {} : await response.json())};
    }
    async function call(expected,...args) {
        const response = await request(...args);
        assert.equal(response.status,expected,args[1]+" "+args[2]+" "+(response.message ?? response.status));
        return response.data;
    }

    await t.test("048 and 049 rollback and replay preserve Person and draft tables",async () => {
        await runner({...migration,direction:"down",count:5});
        const result = await row("SELECT to_regclass('person_correction_requests') AS corrections,to_regclass('sale_drafts') AS drafts");
        assert.deepEqual(result,{corrections:null,drafts:"sale_drafts"});
        await runner({...migration,direction:"up",ignorePattern:"(016|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*"});
        assert.deepEqual(await person(),original);
    });
    await t.test("only operators submit, normalized changes are mandatory, permanent CNIC is immutable",async () => {
        for (const actor of [manager,owner]) await call(403,actor,"POST",root,body);
        await call(404,foreign,"GET",status);
        await call(409,author,"POST",root,{...body,personVersion:2});
        for (const patch of [{},{cnic:input.cnic},{phone:null},{name:null},{address:null},{name:" "+input.name},
            {email:null},{email:""},{email:"  "},{email:"invalid"},{income:-1},{phone:"abc"},{address:" "},{tenantId:manager.tenantId}])
            await call(400,author,"POST",root,{...body,changes:patch});
        await assert.rejects(pool.query("UPDATE persons SET cnic_lookup=set_byte(cnic_lookup,0,get_byte(cnic_lookup,0)#1) WHERE id=$1",[personId]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE persons SET encryption_version=2 WHERE id=$1",[personId]),{code:"23514"});
    });

    const draft = await call(201,author,"POST",root,body);
    const path = root+"/"+draft.id;
    await t.test("approval requires the exact Manager review and rolls back a failed evidence lookup",async t => {
        const {auditLogService,hasVersionedEvent} = await import("../src/shared/audit-logging/index.js");
        const criteria = {
            tenantId:manager.tenantId,branchId:manager.branchId,actorUserId:peer.id,
            entityType:"person_correction",entityId:draft.id,action:"person.correction_review_viewed",version:1
        };
        const approve = expected => call(expected,manager,"POST",path+"/approve",{version:1});
        const stored = await payload(draft.id);
        const unchanged = async () => {
            assert.deepEqual(await person(),original);
            assert.deepEqual(await call(200,owner,"GET",path),draft);
            assert.deepEqual(await payload(draft.id),stored);
        };
        await approve(409);
        await unchanged();
        // Hold every dimension except reviewer constant, independent of the peer's current assignment.
        await uow.execute(async client => {
            const {actorUserId,version,...event} = criteria;
            await auditLogService.log({...event,userId:actorUserId,newValues:{status:"pending",version}},client);
            assert.equal(await hasVersionedEvent(criteria,client),true);
            for (const mismatch of [
                {tenantId:outsider.tenantId},{branchId:peer.branchId},{actorUserId:manager.id},
                {entityType:"person"},{entityId:personId},{action:"person.correction_viewed"},{version:2}
            ]) assert.equal(await hasVersionedEvent({...criteria,...mismatch},client),false);
        });
        await approve(409);
        await unchanged();
        let removed;
        const lookup = t.mock.method(service.operations.approve,"hasVersionedEvent",async (actual,client) => {
            // This transactional deletion must roll back when PostgreSQL rejects the evidence query.
            removed = await client.query("DELETE FROM person_correction_payloads WHERE request_id=$1",[draft.id]);
            return hasVersionedEvent({...actual,entityId:"invalid-uuid"},client);
        });
        await approve(500);
        assert.equal(lookup.mock.callCount(),1);
        assert.deepEqual(lookup.mock.calls[0].arguments[0],{...criteria,actorUserId:manager.id});
        assert.equal(removed.rowCount,1);
        await assert.rejects(lookup.mock.calls[0].result,{code:"22P02"});
        await unchanged();
    });
    await t.test("operators and Manager in the requesting branch can read proposals, Owner sees metadata",async () => {
        const stored = await payload(draft.id);
        assert.ok(!stored.encrypted_payload.includes(changes.name));
        assert.deepEqual((await call(200,author,"GET",path)).changes,changes);
        const review = await call(200,manager,"GET",path);
        const preparation = await call(200,other,"GET","/persons/"+personId+"/correction-preparation");
        assert.deepEqual(review.current,preparation);
        assert.equal(preparation.cnic,"1234512345671");
        for (const key of ["name","phone","email","address","income"]) assert.equal(preparation[key],input[key]);
        assert.deepEqual((await call(200,other,"GET",path)).changes,changes);
        assert.deepEqual(await call(200,other,"GET",root),[draft]);
        assert.deepEqual(review.changes,changes);
        assert.deepEqual(await call(200,owner,"GET",path),draft);
        assert.deepEqual(await call(200,owner,"GET",root+"?status=pending"),[draft]);
        for (const actor of [operator,peer,outsider,foreign]) {
            await call(404,actor,"GET",path);
            assert.deepEqual(await call(200,actor,"GET",root),[]);
        }
        for (const actor of [other,operator,peer,owner])
            assert.deepEqual(await call(200,actor,"GET",status),{personId,personVersion:1,hasPendingCorrection:true,saleApprovalEligible:false});
        await call(404,operator,"PATCH",path,{version:1,changes});
        await call(404,operator,"POST",path+"/withdraw",{version:1});
        await call(403,manager,"PATCH",path,{version:1,changes});
        for (const action of ["approve","reject"]) {
            await call(403,author,"POST",path+"/"+action,{version:1});
            await call(404,peer,"POST",path+"/"+action,{version:1,reasonCode});
            await call(403,owner,"POST",path+"/"+action,{version:1});
        }
        await call(409,operator,"POST",root,body);
        await assert.rejects(pool.query(`INSERT INTO person_correction_requests(tenant_id,branch_id,person_id,
            requested_by,updated_by,person_version) SELECT tenant_id,branch_id,person_id,requested_by,updated_by,
            person_version FROM person_correction_requests WHERE id=$1`,[draft.id]),{code:"23505"});
        await assert.rejects(pool.query("DELETE FROM person_correction_payloads WHERE request_id=$1",[draft.id]),{code:"23514"});
        assert.deepEqual(await person(),original);
    });
    await t.test("dedicated disclosure grants and mandatory audits fail closed",async () => {
        const prep = "/persons/"+personId+"/correction-preparation";
        for (const actor of [manager,owner]) await call(403,actor,"GET",prep);
        await call(403,foreign,"GET",prep);
        const foreignPerson = await row("SELECT id FROM persons WHERE tenant_id=$1 LIMIT 1",[foreign.tenantId]);
        await call(404,author,"GET","/persons/"+foreignPerson.id+"/correction-preparation");
        await call(403,author,"GET","/persons/"+personId+"?sensitive=true");
        assert.equal((await call(200,author,"GET","/persons/"+personId)).address,undefined);
        for (const [actor,url,permission,event] of [
            [author,prep,"prepare_sensitive","preparation_viewed"],[manager,path,"review_sensitive","review_viewed"]]) {
            const grant = await row(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name=$1)
                AND permission_id=(SELECT id FROM permissions WHERE code=$2) RETURNING role_id,permission_id`,
                [actor.role,"person_correction:"+permission]);
            try {
                await call(403,actor,"GET",url);
                if (actor===manager) await call(403,actor,"POST",path+"/approve",{version:1});
            } finally {
                await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",[grant.role_id,grant.permission_id]);
            }
            await pool.query(`ALTER TABLE audit_logs ADD CONSTRAINT fail_read CHECK(action<>'person.correction_${event}') NOT VALID`);
            try {
                const denied = await request(actor,"GET",url);
                assert.equal(denied.status,500);
                assert.equal(denied.data,undefined);
            } finally {
                await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_read");
            }
        }
    });
    await t.test("pending correction blocks eligibility but preserves draft preparation and provisional CNIC edits",async () => {
        await assert.rejects(eligible(),{statusCode:409});
        const guarantor = {...input,cnic:"8877712345678"};
        const saved = await call(201,author,"POST","/sale-drafts",{buyer:{personId},guarantors:[guarantor]});
        const url = "/sale-drafts/"+saved.id;
        await call(200,author,"PUT",url,{buyer:{personId},version:1,guarantors:[{...guarantor,cnic:"8877712345679"}]});
        const view = await call(200,author,"GET",url);
        assert.equal(view.buyer.name,input.name);
        assert.equal(view.guarantors[0].cnic,"8877712345679");
        await call(400,author,"PUT",url,{buyer:{personId},version:2,guarantors:[{cnic:input.cnic}]});
        await call(204,author,"DELETE",url,{version:2});
    });
    await t.test("tampering fails closed, edits replace ciphertext and invalidate earlier reviews",async () => {
        const stored = await payload(draft.id);
        await pool.query("UPDATE person_correction_payloads SET encrypted_payload=set_byte(encrypted_payload,0,get_byte(encrypted_payload,0)#1) WHERE request_id=$1",[draft.id]);
        await call(503,manager,"GET",path);
        await call(503,manager,"POST",path+"/approve",{version:1});
        await pool.query("UPDATE person_correction_payloads SET encrypted_payload=$2 WHERE request_id=$1",[draft.id,stored.encrypted_payload]);
        await call(400,author,"PATCH",path,{version:1,changes});
        const updated = await call(200,other,"PATCH",path,{version:1,removeChanges:["phone"],changes:{address:"New street"}});
        assert.equal(updated.version,2);
        assert.notDeepEqual((await payload(draft.id)).encrypted_payload,stored.encrypted_payload);
        await call(409,manager,"POST",path+"/approve",{version:1});
        await call(409,manager,"POST",path+"/approve",{version:2});
        await call(409,author,"POST",path+"/withdraw",{version:1});
        assert.deepEqual((await call(200,manager,"GET",path)).changes,{name:changes.name,occupation:"Teacher",address:"New street"});
        assert.equal(updated.updatedBy,other.id);
        assert.equal(updated.requestedBy,author.id);
        const withdrawn = await call(200,other,"POST",path+"/withdraw",{version:2});
        assert.equal(withdrawn.resolvedBy,other.id);
        assert.deepEqual(await person(),original);
        assert.equal(await payload(draft.id),undefined);
        await call(409,author,"PATCH",path,{version:3,changes});
        await eligible();
    });
    await t.test("rejection accepts only optional codes, preserves the Person and removes proposed information",async () => {
        const r = await call(201,author,"POST",root,body);
        const url = root+"/"+r.id;
        for (const invalid of [{reason:"personal details"},{reasonCode:"free text"},{reasonCode:123}])
            await call(400,manager,"POST",url+"/reject",{version:1,...invalid});
        const rejected = await call(200,manager,"POST",url+"/reject",{version:1,reasonCode});
        assert.equal(rejected.reasonCode,reasonCode);
        assert.equal(await payload(r.id),undefined);
        assert.deepEqual(await call(200,author,"GET",url),rejected);
        await call(409,manager,"POST",url+"/approve",{version:2});
        assert.deepEqual(await person(),original);
    });
    await t.test("omitted, null and empty rejection reasons normalize to SQL NULL",async () => {
        for (const reasonCode of [undefined,null,"","   "]) {
            const r = await call(201,author,"POST",root,body);
            const result = await call(200,manager,"POST",root+"/"+r.id+"/reject",{version:1,reasonCode});
            assert.equal(result.reasonCode,null);
            assert.equal((await row("SELECT reason_code FROM person_correction_requests WHERE id=$1",[r.id])).reason_code,null);
            assert.equal(await payload(r.id),undefined);
        }
    });
    await t.test("resolved history and pagination use request metadata without review evidence",async t => {
        const lookup = t.mock.method(service.operations.approve,"hasVersionedEvent",() => assert.fail("unexpected lookup"));
        const rejected = await call(200,owner,"GET",root+"?status=rejected");
        assert.ok(rejected.length>=2);
        for (const page of [1,2]) {
            const item = rejected[page-1];
            assert.equal(item.status,"rejected");
            assert.deepEqual(await call(200,owner,"GET",root+"?status=rejected&limit=1&page="+page),[item]);
            assert.deepEqual(await call(200,manager,"GET",root+"/"+item.id),item);
            assert.ok(!("changes" in item || "current" in item));
        }
        assert.equal(lookup.mock.callCount(),0);
    });
    await t.test("revoked proposal permission prevents review and approval, stale Person versions block approval",async () => {
        const r = await call(201,author,"POST",root,body);
        const url = root+"/"+r.id;
        await call(200,manager,"GET",url);
        const grant = await row(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
            AND permission_id=(SELECT id FROM permissions WHERE code='person_correction:view_proposal')
            RETURNING role_id,permission_id`);
        try {
            await call(403,manager,"GET",url);
            await call(403,manager,"POST",url+"/approve",{version:1});
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",[grant.role_id,grant.permission_id]);
        }
        await pool.query("UPDATE persons SET version=version+1 WHERE id=$1",[personId]);
        try {
            await call(409,manager,"POST",url+"/approve",{version:1});
            await call(409,author,"PATCH",url,{version:1,changes:{name:"Stale"}});
            await call(200,manager,"POST",url+"/reject",{version:1,reasonCode:"OTHER"});
        } finally {
            await pool.query("UPDATE persons SET version=version-1 WHERE id=$1",[personId]);
        }
    });

    await correctionConcurrency(t,{...fixture,request,call,root,body,service,eligible,payload});

    await t.test("atomic approval updates only the shared Person, preserves links and redacts permanent audits",async () => {
        const links = async () => Promise.all(["sales","guarantors","sale_guarantors"].map(async table =>
            (await pool.query(`SELECT * FROM ${table} ORDER BY id`)).rows));
        const before = await links();
        const r = await call(201,author,"POST",root,body);
        const url = root+"/"+r.id;
        await call(200,manager,"GET",url);
        await call(400,manager,"POST",url+"/approve",{version:1,changes});
        const customer = () => row("SELECT * FROM customers WHERE person_id=$1",[personId]);
        const linked = await customer();
        for (const sql of ["audit_logs ADD CONSTRAINT force_failure CHECK(action<>'person.correction_approved')",
            "persons ADD CONSTRAINT force_failure CHECK(name<>'Corrected buyer')"]) {
            await pool.query("ALTER TABLE "+sql+" NOT VALID");
            try {
                await call(500,manager,"POST",url+"/approve",{version:1});
            } finally {
                await pool.query("ALTER TABLE "+sql.split(" ")[0]+" DROP CONSTRAINT force_failure");
            }
            assert.deepEqual(await person(),original);
            assert.deepEqual(await customer(),linked);
            assert.ok(await payload(r.id));
        }
        const result = await call(200,manager,"POST",url+"/approve",{version:1});
        assert.equal(result.personVersion,2);
        assert.equal(await payload(r.id),undefined);
        const updated = await person();
        assert.equal(updated.version,2);
        assert.equal(updated.email,input.email);
        assert.equal(updated.occupation,changes.occupation);
        assert.equal(updated.name,changes.name);
        assert.equal(updated.phone,changes.phone);
        assert.deepEqual(updated.cnic_encrypted,original.cnic_encrypted);
        assert.deepEqual(await customer(),linked);
        const canonical = (await call(200,author,"GET","/customers/"+linked.id)).person;
        assert.equal(canonical.name,changes.name);
        assert.equal(canonical.phone,"***0000");
        const guarantors = await call(200,owner,"POST","/persons/search",{name:changes.name,relationship:"guarantor"});
        assert.deepEqual(guarantors.map(p=>p.id),[personId]);
        assert.equal(guarantors[0].name,canonical.name);
        assert.deepEqual(await links(),before);
        await call(409,manager,"POST",url+"/approve",{version:2});
        assert.equal((await call(200,author,"POST","/persons/lookup",{cnic:input.cnic})).id,personId);
        assert.deepEqual(await eligible(),[{id:personId,version:2}]);
        const recheck = versions => uow.execute(client =>
            service.assertSaleApprovalEligible(manager,[personId],client,versions));
        await assert.rejects(recheck({[personId]:1}),{statusCode:409});
        assert.deepEqual(await recheck({[personId]:2}),[{id:personId,version:2}]);
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE entity_type='person_correction'")).rows;
        for (const event of ["requested","updated","viewed","review_viewed","withdrawn","rejected","approved"])
            assert.ok(logs.some(e=>e.action==="person.correction_"+event && e.actor_user_id));
        assert.equal(logs.filter(e=>e.entity_id===r.id && e.action==="person.correction_approved").length,1);
        const metadata = (await pool.query("SELECT * FROM person_correction_requests")).rows;
        for (const text of [input.name,input.address,input.phone,input.email,changes.name,changes.phone,"New street"])
            assert.ok(!JSON.stringify([metadata,logs]).includes(text));
        assert.equal((await row("SELECT count(*) FROM person_correction_payloads")).count,"0");
    });
}
