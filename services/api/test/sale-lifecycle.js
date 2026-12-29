import assert from "node:assert/strict";
import { PostgresSaleDraftRepository } from "../src/modules/sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js";
import { randomUUID } from "node:crypto";
import { businessDate } from "../src/modules/sales/sale/domain/SaleLifecycle.js";

export async function lifecycleTests(t,{manager,sale,row,pool,uow,createSaleService}) {
    const originals=async ()=>(await pool.query(`SELECT id,amount::text,due_date::text AS due
        FROM sale_installments WHERE sale_id=$1 ORDER BY installment_no`,[sale.id])).rows;
    const rows=await originals();
    const [first,second]=rows;
    let instant=new Date(first.due+"T18:59:59.999Z");
    const empty={hasPendingReceipts:false,effectiveTotal:"0.00",effectiveDownPayment:"0.00",allocations:[]};
    let state=empty;
    const reader={async read(actor,doc,client) {
        assert.equal(client.getTransactionStatus(),"T");
        assert.equal(actor.tenantId,doc.tenantId);
        return doc.id===sale.id ? state : empty;
    }};
    const service=createSaleService(reader,()=>instant);
    const detail=()=>service.execute(manager,"view",sale.id);
    const list=filters=>service.execute(manager,"list",undefined,filters);
    const sync=()=>uow.execute(client=>service.syncCollectionState(manager,sale.id,client));
    const allocation=(line,amount=line.amount)=>({installmentId:line.id,amount,confirmedAt:first.due+"T05:00:00+05:00"});

    await t.test("partial, advance, due today and overdue are independent of stored status",async()=>{
        assert.equal(businessDate(instant),first.due);
        const original=await detail();
        assert.equal(original.installments[0].status,"pending");
        assert.equal(original.installments[0].amount,first.amount);
        state={...empty,hasPendingReceipts:true,effectiveTotal:"44.30",allocations:[
            allocation(first,"10.01"),allocation(second),
            ...["pending","voided","reversed"].map(status=>({...allocation(first),status}))]};
        const current=await detail();
        assert.equal(current.overdue,false);
        assert.equal(current.outstanding,"195.70");
        assert.equal(current.advancePaid,"34.29");
        assert.equal(current.hasPartialInstallment,true);
        assert.equal(current.installments[0].status,"partial");
        assert.equal(current.installments[0].outstanding,"24.28");
        assert.equal(current.installments[0].allocations.length,1);
        assert.equal(current.installments[1].status,"paid");
        assert.equal(current.installments[1].allocations[0].advance,true);
        instant=new Date(first.due+"T19:00:00.000Z");
        const overdue=await detail();
        assert.equal(overdue.lifecycle,"overdue");
        assert.equal(overdue.installments[0].isPartial,true);
        assert.equal(overdue.installments[0].status,"overdue");
        assert.equal(overdue.overdueAmount,"24.28");
        assert.equal(overdue.outstanding,current.outstanding);
        for (const filters of [{lifecycle:"overdue"},{overdue:"true"}]) {
            const filtered=await list(filters);
            assert.ok(filtered.data.some(item=>item.id===sale.id));
            assert.ok(filtered.data.every(item=>item.overdue));
        }
        assert.ok(!(await list({overdue:"false"})).data.some(item=>item.id===sale.id));
    });
    await t.test("totals alone, unknown destinations, over-allocation and future evidence fail closed",async()=>{
        for (const invalid of [
            null,{...empty,allocations:undefined},{...empty,effectiveTotal:"1.00"},
            {...empty,effectiveTotal:"1.00",allocations:[{...allocation(first,"1.00"),installmentId:randomUUID()}]},
            {...empty,effectiveTotal:"34.30",allocations:[allocation(first,"34.30")]},
            {...empty,effectiveTotal:"1.00",allocations:[{...allocation(first,"1.00"),confirmedAt:"2099-01-01"}]},
            {...empty,effectiveTotal:first.amount,allocations:[{...allocation(first),status:"reversed"}]},
            {...empty,effectiveTotal:"34.28",allocations:[allocation(first)]}
        ]) {
            state=invalid;
            await assert.rejects(detail(),{statusCode:503});
            await assert.rejects(sync(),{statusCode:503});
        }
        assert.equal((await row("SELECT status FROM sales WHERE id=$1",[sale.id])).status,"approved");
    });
    await t.test("effective full settlement and reopening leave delivery and original terms unchanged",async()=>{
        const {cnic_lookup:lookup}=await row(`SELECT p.cnic_lookup FROM sales s
            JOIN customers c ON c.id=s.customer_id AND c.tenant_id=s.tenant_id
            JOIN persons p ON p.id=c.person_id AND p.tenant_id=c.tenant_id WHERE s.id=$1`,[sale.id]);
        const counts=()=>new PostgresSaleDraftRepository(manager,pool).counts([lookup],null);
        const active=new Map([[lookup.toString("hex"),{customer:1,guarantor:0}]]);
        assert.deepEqual(await counts(),active);
        state={...empty,effectiveTotal:"240.00",allocations:rows.map(r=>allocation(r))};
        assert.equal((await sync()).status,"completed");
        assert.deepEqual(await counts(),new Map());
        const settled=await detail();
        assert.equal(settled.lifecycle,"settled");
        assert.equal(settled.outstanding,"0.00");
        assert.ok(settled.installments.every(i=>i.status==="paid"));
        assert.ok((await list({lifecycle:"settled"})).data.some(i=>i.id===sale.id));
        state={...empty,effectiveTotal:"205.71",allocations:rows.map((r,i)=>({...allocation(r),
            status:i===0?"reversed":"confirmed"}))};
        assert.equal((await sync()).status,"approved");
        const reopened=await detail();
        assert.deepEqual(await counts(),active);
        assert.equal((await sync()).status,"approved");
        assert.deepEqual(await counts(),active);
        assert.equal(reopened.lifecycle,"overdue");
        assert.equal(reopened.overdueAmount,first.amount);
        assert.equal(reopened.awaitingDelivery,false);
        assert.deepEqual(reopened.deliveredAt,settled.deliveredAt);
        assert.deepEqual(await originals(),rows);
    });
}
