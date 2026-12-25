import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function guarantorTests(t,{pool,row,uow,api,tenant,manager,peer,owner,operator,outsider,
    input,first,approveFixture}) {
    const {guarantorService} = await import("../src/modules/identity/guarantor/guarantor.module.js");
    const only = {...input,name:"Guarantor",cnic:"1234512345680"};
    const another = {...only,cnic:"1234512345681"};
    const buyer = {personId:first.personId,version:1};
    const relationships = async (actor,id) => (await api(actor,"/persons/"+id+"/relationships")).data;
    const approve = (actor,list,customerId=first.customerId,status="approved",actual=customerId) =>
        uow.execute(async client => {
            const saleId = randomUUID();
            const participants = await guarantorService.forSaleApproval(actor,list,saleId,customerId,client);
            await client.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,manager_id,operator_id,status)
                VALUES ($1,$2,$3,$4,$5,$5,$6)`,[saleId,actor.tenantId,actor.branchId,actual,actor.employeeId,status]);
            return {participants,saleId};
        });
    const counts = () => row(`SELECT (SELECT count(*) FROM persons) persons,(SELECT count(*) FROM customers) customers,
        (SELECT count(*) FROM sales) sales,(SELECT count(*) FROM guarantors) guarantors,
        (SELECT count(*) FROM sale_guarantors) links,(SELECT count(*) FROM audit_logs) audits`);

    await t.test("duplicate, self, rejected, wrong role and foreign participant roll back",async () => {
        const before = await counts();
        await api(owner,"/guarantors","POST",only,404);
        await assert.rejects(approve(owner,[only]),{statusCode:403});
        await assert.rejects(approve(manager,[only,{...only,cnic:"12345-1234568-0"}]),{statusCode:409});
        await assert.rejects(approve(manager,[input]),{statusCode:409});
        await assert.rejects(approve(manager,[buyer]),{statusCode:409});
        await assert.rejects(approve(manager,[only],first.customerId,"rejected"),{code:"23514"});
        const foreign = await row("SELECT id FROM persons WHERE tenant_id<>$1",[tenant]);
        await assert.rejects(approve(manager,[{personId:foreign.id,version:1}]),{statusCode:409});
        assert.deepEqual(await counts(),before);
    });

    const [one,two] = await Promise.all([approve(manager,[only,another]),approve(peer,[only])]);
    const {personId,guarantorId} = one.participants[0];
    await t.test("concurrent branches share a guarantor-only identity and preserve multiple participants",async () => {
        assert.deepEqual(one.participants[0],two.participants[0]);
        assert.equal(one.participants.length,2);
        assert.equal((await row("SELECT count(*)::int n FROM guarantors")).n,2);
        const data = await relationships(owner,personId);
        assert.equal(data.customer,null);
        assert.equal(data.guarantor.id,guarantorId);
        assert.deepEqual(data.guarantor.participations.map(p=>p.saleId).sort(),[one.saleId,two.saleId].sort());
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE entity_type IN ('guarantor','sale_guarantor')")).rows;
        assert.equal(logs.length,5);
        for (const value of [only.cnic,only.phone,only.email,only.address,only.name])
            assert.ok(!JSON.stringify(logs).includes(value));
    });

    await t.test("unified discovery is masked, tenant isolated and history branch scoped",async () => {
        const path = "/persons?relationship=guarantor";
        const list = (await api(operator,path)).data;
        assert.equal(list.length,2);
        assert.ok(list.every(p=>p.phone==="***4567" && p.cnic==="*****-*******-*" && !p.address));
        assert.equal((await api(outsider,path)).data.length,0);
        await api(outsider,"/persons/"+personId+"/relationships","GET",undefined,404);
        const byName = await api(manager,"/persons/search","POST",{name:only.name,relationship:"guarantor"});
        assert.equal(byName.data.length,2);
        assert.equal((await relationships(operator,personId)).guarantor.participations,undefined);
        for (const [actor,expected] of [[manager,one],[peer,two]]) {
            const links = (await relationships(actor,personId)).guarantor.participations;
            assert.deepEqual(links.map(x=>x.saleId),[expected.saleId]);
        }
    });

    await t.test("both role transitions require valid approval and retain existing relationships",async () => {
        const before = await counts();
        await assert.rejects(approveFixture(manager,only,"rejected"),{code:"23514"});
        assert.deepEqual(await counts(),before);
        const customer = await approveFixture(manager,only);
        assert.equal(customer.personId,personId);
        const result = await approve(manager,[buyer],customer.customerId);
        assert.equal(result.participants[0].personId,first.personId);
        for (const id of [first.personId,personId]) {
            const data = await relationships(owner,id);
            assert.ok(data.customer && data.guarantor);
        }
        // Supply a different actual buyer to exercise the deferred database check.
        for (const participant of [only,another])
            await assert.rejects(approve(manager,[participant],first.customerId,"approved",customer.customerId),{code:"23514"});
        await assert.rejects(approve(manager,[only],first.customerId,"rejected"),{code:"23514"});
    });

    await t.test("guarantee history is permanent and cannot be backfilled",async () => {
        await assert.rejects(pool.query("DELETE FROM sale_guarantors WHERE sale_id=$1",[one.saleId]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE guarantors SET established_at=now() WHERE id=$1",[guarantorId]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE sales SET manager_id=$1 WHERE id=$2",[peer.employeeId,one.saleId]),{code:"23514"});
        await assert.rejects(uow.execute(client=>guarantorService.forSaleApproval(manager,[another],two.saleId,
            first.customerId,client)),{code:"23514"});
    });

    await t.test("a new customer and guarantor commit together and duplicate calls abort the transaction",async () => {
        const {customerService} = await import("../src/modules/identity/customer/customer.module.js");
        const newBuyer = {...input,cnic:"1234512345682"};
        const newGuarantor = {...another,cnic:"1234512345683"};
        const create = duplicate => uow.execute(async client => {
            const saleId = randomUUID();
            const customer = await customerService.forSaleApproval(manager,newBuyer,saleId,client);
            const link = () => guarantorService.forSaleApproval(manager,[newGuarantor],saleId,customer.customerId,client);
            const [participant] = await link();
            if (duplicate) await link();
            await client.query(`INSERT INTO sales(id,tenant_id,branch_id,customer_id,manager_id,operator_id,status)
                VALUES ($1,$2,$3,$4,$5,$5,'approved')`,[saleId,tenant,manager.branchId,customer.customerId,manager.employeeId]);
            return participant;
        });
        const before = await counts();
        await assert.rejects(create(true),{statusCode:409});
        assert.deepEqual(await counts(),before);
        const participant = await create(false);
        assert.equal((await relationships(owner,participant.personId)).customer,null);
    });

    await t.test("permission revocation blocks guarantee approval and discovery",async () => {
        await pool.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
            AND permission_id IN (SELECT id FROM permissions WHERE code IN ('guarantor:view','guarantor:establish'))`);
        await api(manager,"/persons?relationship=guarantor","GET",undefined,403);
        assert.equal((await relationships(manager,personId)).guarantor,undefined);
        await assert.rejects(approve(manager,[another]),{statusCode:403});
    });
}
