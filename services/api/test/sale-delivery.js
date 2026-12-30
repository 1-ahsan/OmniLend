import { lifecycleTests } from "./sale-lifecycle.js";
import { runner } from "node-pg-migrate";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { changeDuringWrite } from "./platform-authorization.js";
import { waitForBlock } from "./purchase-concurrency.js";

export async function deliveryTests(t,{recoveryAgentId,pool,row,manager,operator,owner,profile,call,send,tenant,uow,options,createSaleService}) {
    const dashboard=async actor=>{
        const result=await send(actor,"/dashboard");
        assert.equal(result.status,200);
        return result;
    };
    const delta=(after,before)=>BigInt(after.replace(".",""))-BigInt(before.replace(".",""));
    let serial=0;
    const policy=dueDay=>call(200,owner,"/policies/sale-approval","PUT",{minimumGuarantors:0,dueDay});
    async function approve(downPayment,quantity=1,mode="installment",referringEmployeeId) {
        const n=++serial;
        const product=await row("INSERT INTO products(tenant_id,name,company,model) VALUES($1,'Issue','Test',$2) RETURNING id",
            [tenant,"Issue-"+n]);
        const receipt=await call(201,manager,"/purchases","POST",{
            vendor:{name:"Supplier "+n,phone:"0300123460"+n,contactPerson:"Sale",address:"City"},
            items:[{productId:product.id,quantity,unitCost:"100.00",units:Array.from({length:quantity},
                (_,i)=>({serialNumber:"issue-"+n+"-"+i}))}]});
        const items=(await pool.query('SELECT id AS "inventoryUnitId",product_id AS "productId" FROM inventory_units WHERE purchase_id=$1',
            [receipt.id])).rows;
        const draft=await call(201,operator,"/sale-drafts","POST",{buyer:profile("923456789001"+n)});
        const path="/sale-drafts/"+draft.id;
        await call(200,operator,path+"/commercial","PUT",{version:1,mode,items,...mode==="cash"?{}:{months:7,downPayment}});
        return call(200,manager,path+"/approve","POST",{version:2,referringEmployeeId,...mode==="installment"?{recoveryAgentId}:{}});
    }
    const schedule=async id=>(await pool.query(`SELECT installment_no AS n,amount::text,due_date::text AS due
        FROM sale_installments WHERE sale_id=$1 ORDER BY installment_no`,[id])).rows;
    async function stock(sale,status) {
        const inventory=await row(`SELECT bool_and(u.status=$2) AS correct,count(*)::int AS units,
            max(b.quantity)::int AS available FROM sale_items i JOIN inventory_units u ON i.inventory_unit_id=u.id
            JOIN branch_inventory b ON (b.tenant_id,b.branch_id,b.product_id)=(u.tenant_id,u.branch_id,u.product_id)
            WHERE i.sale_id=$1`,[sale.id,status]);
        assert.deepEqual(inventory,{correct:true,units:sale.items.length,available:status==="AVAILABLE"?sale.items.length:0});
        const movements=await row(`SELECT count(*)::int AS issued FROM inventory_movements WHERE reference_type='SALE'
            AND reference_id=$1 AND movement_type='SALE_ISSUED' AND previous_status='RESERVED' AND new_status='SOLD'`,[sale.id]);
        assert.equal(movements.issued,status==="SOLD"?sale.items.length:0);
    }
    await t.test("Karachi month boundaries, leap February and restoration of day 31",async()=>{
        const dates=async instant=>(await pool.query(`SELECT sale_due_date($1::timestamptz,n,31)::text AS due
            FROM generate_series(1,3) n`,[instant])).rows.map(r=>r.due);
        assert.deepEqual(await dates("2023-12-31T19:00:00Z"),["2024-02-29","2024-03-31","2024-04-30"]);
        assert.deepEqual(await dates("2024-12-31T18:59:59Z"),["2025-01-31","2025-02-28","2025-03-31"]);
    });
    const key=randomUUID();
    let deliveredSale;
    await t.test("zero upfront delivery is operator-only, atomic, idempotent and immutable",async()=>{
        await policy(31);
        const sale=await approve("0.00",2);
        deliveredSale=sale;
        await policy(1);
        // A delivery cannot commit with an incomplete schedule even if application insertion is skipped.
        await assert.rejects(uow.execute(async client=>{
            await client.query(`UPDATE sales SET delivered_at=clock_timestamp(),delivered_by=$2,
                delivery_key_hash=decode(repeat('01',32),'hex') WHERE id=$1`,[sale.id,operator.id]);
        }),{code:"23514",message:"Incorrect installment count"});
        await stock(sale,"RESERVED");
        const path="/sales/"+sale.id;
        const deliver=()=>send(operator,path+"/deliver","POST",{},key);
        assert.equal((await changeDuringWrite(pool,operator.id,deliver,"sale:deliver")).status,403);
        await call(403,manager,path+"/deliver","POST",{});
        await call(403,owner,path+"/deliver","POST",{});
        await call(400,operator,path+"/deliver","POST",{},"");
        await call(400,operator,path+"/deliver","POST",{amount:1});
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_delivery CHECK(action<>'sale.delivered') NOT VALID");
        try { assert.equal((await deliver()).status,500); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_delivery"); }
        await stock(sale,"RESERVED");
        assert.deepEqual(await schedule(sale.id),[]);
        const [a,b]=await Promise.all([deliver(),deliver()]);
        assert.equal(a.status,200,JSON.stringify(a));
        assert.deepEqual(a,b);
        assert.equal(a.data.deliveredBy,operator.id);
        await call(409,operator,path+"/deliver","POST",{});
        await call(409,manager,path+"/cancel","POST",{reason:"After issue"});
        await stock(sale,"SOLD");
        assert.equal(await row("SELECT FROM payments WHERE sale_id=$1",[sale.id]),undefined);
        assert.equal((await row("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='sale.delivered'",[sale.id])).n,1);
        const rows=await schedule(sale.id);
        assert.deepEqual(rows.map(i=>i.amount),["34.29","34.29","34.29","34.29","34.28","34.28","34.28"]);
        assert.ok((await row(`SELECT bool_and(i.due_date=(date_trunc('month',s.delivered_at AT TIME ZONE 'Asia/Karachi')
            +make_interval(months=>i.installment_no+1))::date-1) AS valid FROM sale_installments i
            JOIN sales s ON s.id=i.sale_id WHERE s.id=$1`,[sale.id])).valid);
        for (const sql of ["UPDATE sale_installments SET amount=1 WHERE sale_id=$1",
            "UPDATE sale_installments SET due_date=due_date+1 WHERE sale_id=$1",
            "DELETE FROM sale_installments WHERE sale_id=$1","UPDATE sales SET delivered_at=now() WHERE id=$1"])
            await assert.rejects(pool.query(sql,[sale.id]),{code:"23514"});
        await pool.query("UPDATE sale_installments SET status='partial' WHERE sale_id=$1 AND installment_no=1",[sale.id]);
        assert.deepEqual(await schedule(sale.id),rows);
        const delivery=await import("../../database/migrations/065_sale_delivery.js");
        await assert.rejects(uow.execute(c=>delivery.down({sql:sql=>c.query(sql)})),/Preserve sale delivery history/);
        await runner({...options,direction:"up"});
    });
    await t.test("operator and cancellation race produces only one inventory outcome",async()=>{
        const sale=await approve("0.00");
        const path="/sales/"+sale.id;
        await call(409,operator,path+"/deliver","POST",{},key);
        const [delivery,cancel]=await Promise.all([send(operator,path+"/deliver","POST",{}),
            send(manager,path+"/cancel","POST",{reason:"Changed plans"})]);
        assert.deepEqual([delivery.status,cancel.status].sort(),[200,409]);
        await stock(sale,delivery.status===200?"SOLD":"AVAILABLE");
        assert.equal((await schedule(sale.id)).length,delivery.status===200?7:0);
    });

    await t.test("paginated sale summaries, stable ordering and filter totals",async()=>{
        const first=await send(operator,"/sales?limit=2");
        assert.equal(first.status,200);
        const all=await call(200,owner,"/sales?branchId="+manager.branchId);
        assert.deepEqual(first.data,all.slice(0,2));
        assert.deepEqual(await call(200,manager,"/sales?page=2&limit=2"),all.slice(2,4));
        assert.deepEqual(first.pagination,{limit:2,page:1,total:all.length,totalPages:Math.ceil(all.length/2)});
        const none=await send(operator,"/sales?page=999&limit=2");
        assert.deepEqual(none.data,[]);
        assert.equal(none.pagination.total,all.length);
        const cancelled=await send(owner,"/sales?lifecycle=cancelled&limit=1&branchId="+manager.branchId);
        assert.equal(cancelled.pagination.total,all.filter(s=>s.status==="cancelled").length);
        assert.equal(cancelled.data[0].outstanding,"0.00");
        const active=await call(200,operator,"/sales?lifecycle=active_repayment&overdue=false");
        assert.ok(active.length>0);
        const detail=await call(200,operator,"/sales/"+active[0].id);
        assert.equal(detail.installments.length,7);
        assert.ok(detail.installments.every(r=>r.status==="pending" && r.paid==="0.00"));
        assert.deepEqual(await call(200,manager,"/sales?overdue=true"),[]);
    });

    await lifecycleTests(t,{manager,sale:deliveredSale,row,pool,uow,createSaleService});
    // The adapter reads only synthetic allocations in this private database.
    await pool.query(`CREATE TABLE test_sale_allocations(sale_id uuid PRIMARY KEY, state text,
        upfront numeric(14,2), total numeric(14,2))`);
    const service=createSaleService({async read(actor,sale,client) {
        const allocation=(await client.query("SELECT * FROM test_sale_allocations WHERE sale_id=$1",[sale.id])).rows[0];
        const allocations=allocation?.state==="confirmed" && allocation.total!==allocation.upfront
            ? (await client.query(`SELECT id AS "installmentId",amount::text,
                to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "confirmedAt"
                FROM sale_installments WHERE sale_id=$1`,[sale.id])).rows : [];
        return {allocations,hasPendingReceipts:allocation?.state==="pending",
            effectiveTotal:allocation?.state==="confirmed"?allocation.total:"0.00",
            effectiveDownPayment:allocation?.state==="confirmed"?allocation.upfront:"0.00"};
    }});
    async function post(client,sale,state,amount=sale.downPaymentDue,total=amount) {
        await service.lockReceivable(manager,sale.id,client);
        await client.query(`INSERT INTO test_sale_allocations VALUES($1,$2,$3,$4) ON CONFLICT(sale_id)
            DO UPDATE SET state=$2,upfront=$3,total=$4`,[sale.id,state,amount,total]);
        return service.syncCollectionState(manager,sale.id,client);
    }
    await t.test("confirmed allocation, stock issue and exact schedule commit together ahead of cancellation",async()=>{
        const sale=await approve("30.01");
        const cancel=()=>service.execute(manager,"cancel",sale.id,{reason:"Competing request"});
        await uow.execute(client=>post(client,sale,"pending"));
        await assert.rejects(cancel(),/pending receipts/);
        await uow.execute(client=>post(client,sale,"voided"));
        await stock(sale,"RESERVED");
        await assert.rejects(uow.execute(client=>post(client,sale,"confirmed","5.00")),{statusCode:409});
        await pool.query("ALTER TABLE sale_installments ADD CONSTRAINT fail_schedule CHECK(installment_no<>6) NOT VALID");
        try { await assert.rejects(uow.execute(client=>post(client,sale,"confirmed")),{code:"23514"}); }
        finally { await pool.query("ALTER TABLE sale_installments DROP CONSTRAINT fail_schedule"); }
        assert.equal((await row("SELECT state FROM test_sale_allocations WHERE sale_id=$1",[sale.id])).state,"voided");
        await stock(sale,"RESERVED");
        assert.deepEqual(await schedule(sale.id),[]);
        let competing;
        await uow.execute(async client=>{
            await service.lockReceivable(manager,sale.id,client);
            competing=assert.rejects(cancel(),{statusCode:409});
            await waitForBlock(client);
            const result=await post(client,sale,"confirmed");
            assert.equal(result.awaitingDelivery,false);
            assert.equal(result.outstanding,"89.99");
        });
        await competing;
        await stock(sale,"SOLD");
        const original=await schedule(sale.id);
        assert.deepEqual(original.map(i=>i.amount),["12.86","12.86","12.86","12.86","12.85","12.85","12.85"]);
        const retries=await Promise.all([1,2].map(()=>uow.execute(client=>post(client,sale,"confirmed"))));
        assert.equal(retries[0].deliveredAt.getTime(),retries[1].deliveredAt.getTime());
        assert.equal((await row("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='sale.delivered'",[sale.id])).n,1);
        assert.equal((await uow.execute(client=>post(client,sale,"confirmed","30.01","120.00"))).status,"completed");
        assert.equal((await uow.execute(client=>post(client,sale,"reversed"))).status,"approved");
        await assert.rejects(cancel(),{statusCode:409});
        assert.deepEqual(await schedule(sale.id),original);
        await stock(sale,"SOLD");
        await call(503,manager,"/sales/"+sale.id);
    });
    await t.test("cash and fully upfront installment sales have no schedule",async()=>{
        for (const mode of ["cash","installment"]) {
            const sale=await approve("120.00",1,mode);
            let closure;
            const result=await uow.execute(async client=>{
                const issued=await post(client,sale,"confirmed");
                const branch="/branch/"+manager.branchId;
                closure=mode==="cash" ? send(owner,branch+"/inactive","PATCH",{reason:"Race"})
                    : send(owner,branch,"DELETE",{reason:"Race"});
                await waitForBlock(client);
                return issued;
            });
            assert.equal((await closure).status,409);
            assert.equal(result.status,"completed");
            assert.equal(result.outstanding,"0.00");
            await stock(sale,"SOLD");
            assert.deepEqual(await schedule(sale.id),[]);
        }
    });
    await t.test("real confirmation, delivery, settlement, reversal and custody share committed evidence",async()=>{
        const {organizationPolicyService}=await import("../src/modules/organization-policies/index.js");
        const effectiveFrom=await organizationPolicyService.getTenantBusinessDate(tenant);
        const publish=terms=>call(201,owner,"/organization-policies/bonus-policies","POST",
            {automatic:true,name:"Integrated bonus",effectiveFrom,...terms});
        await publish({bonusType:"SALES",calculationType:"PERCENTAGE",percentage:"5.0000"});
        await publish({bonusType:"RECOVERY",calculationType:"FIXED_AMOUNT",fixedAmount:"10.00"});
        const baseline=await dashboard(manager);
        const sale=await approve("30.01",1,"installment",operator.employeeId);
        const entries=async id=>(await pool.query(`SELECT employee_id,assignment_revision,basis,amount
            FROM bonus_entries WHERE sale_id=$1 AND payment_id IS NOT DISTINCT FROM $2 ORDER BY created_at`,
            [sale.id,id])).rows;
        assert.deepEqual(await entries(null),[{employee_id:operator.employeeId,assignment_revision:null,
            basis:"120.00",amount:"6.00"}]);
        const record=amount=>call(201,operator,"/payments","POST",{saleId:sale.id,amount});
        const confirm=p=>call(200,operator,"/payments/"+p.id+"/confirm","POST",{});
        const reverse=(p,status)=>call(status,manager,"/payments/"+p.id+"/reverse","POST",{reason:"Correction"});
        const detail=()=>call(200,manager,"/sales/"+sale.id);
        const cash=async()=>(await call(200,operator,"/payments/balance")).amount;
        await call(409,operator,"/payments","POST",{saleId:sale.id,amount:"30.00"});
        const first=await record("31.01");
        const recorded=await dashboard(manager);
        assert.equal(delta(recorded.sales.todayAmount,baseline.sales.todayAmount),12000n);
        assert.deepEqual(recorded.collections,baseline.collections);
        assert.deepEqual(recorded.receivables,baseline.receivables);
        assert.equal((await detail()).hasPendingReceipts,true);
        await call(409,manager,"/sales/"+sale.id+"/cancel","POST",{reason:"Pending"});
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT reject_post CHECK(action<>'payment.confirmed') NOT VALID");
        try { await call(500,operator,"/payments/"+first.id+"/confirm","POST",{}); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT reject_post"); }
        await stock(sale,"RESERVED");
        assert.deepEqual(await schedule(sale.id),[]);
        assert.equal(await cash(),"0.00");
        assert.equal(await row("SELECT FROM payment_allocations WHERE sale_id=$1",[sale.id]),undefined);
        assert.deepEqual(await entries(first.id),[]);
        await pool.query("ALTER TABLE bonus_entries ADD CONSTRAINT fail_earning CHECK(false) NOT VALID");
        try { await call(500,operator,"/payments/"+first.id+"/confirm","POST",{}); }
        finally { await pool.query("ALTER TABLE bonus_entries DROP CONSTRAINT fail_earning"); }
        assert.equal(await cash(),"0.00");
        assert.deepEqual(await schedule(sale.id),[]);
        await Promise.all([confirm(first),confirm(first)]);
        assert.equal((await row("SELECT count(*)::int AS n FROM payment_allocations WHERE payment_id=$1",[first.id])).n,2);
        assert.deepEqual(await entries(first.id),[{employee_id:recoveryAgentId,assignment_revision:"1",
            basis:"31.01",amount:"10.00"}]);
        await stock(sale,"SOLD");
        const lines=await schedule(sale.id);
        assert.equal(lines.length,7);
        const partial=await detail();
        assert.equal(partial.effectiveDownPayment,"30.01");
        assert.equal(partial.installments[0].paid,"1.00");
        assert.equal(partial.outstanding,"88.99");
        assert.equal(await cash(),"31.01");
        const posted=await dashboard(manager);
        assert.deepEqual(posted.sales,recorded.sales);
        assert.equal(delta(posted.collections.todayAmount,recorded.collections.todayAmount),3101n);
        assert.equal(delta(posted.receivables.outstandingAmount,recorded.receivables.outstandingAmount),8899n);
        const personal=await dashboard(operator);
        assert.equal(personal.collections.todayAmount,"31.01");
        assert.equal(personal.cashCustody.operatorAmount,"31.01");
        assert.equal(personal.sales.todayAmount,undefined);
        const organization=await dashboard(owner);
        assert.deepEqual(organization.branches.find(b=>b.branchId===manager.branchId).sales,posted.sales);
        await reverse(first,409);
        const last=await record("88.99");
        const replacement=await row(`INSERT INTO employees(tenant_id,branch_id,name,role,designation_id)
            SELECT tenant_id,$2,'Replacement','agent',id FROM employee_designations
            WHERE tenant_id=$1 AND system_code='RECOVERY_AGENT' RETURNING id`,[tenant,manager.branchId]);
        const agents=await call(200,manager,"/recovery-agents");
        assert.ok(agents.some(e=>e.id===replacement.id));
        await call(403,operator,"/recovery-agents");
        const assign=(expectedRevision,id)=>call(200,manager,"/sales/"+sale.id+"/reassign","POST",
            {expectedRevision,recoveryAgentId:id,reason:"Coverage change"});
        await assign(1,replacement.id);
        const reassigned=await dashboard(manager);
        assert.ok(reassigned.recovery.some(r=>r.employeeId===replacement.id && r.activeSalesCount===1));
        const {saleService}=await import("../src/modules/sales/sale/sale.module.js");
        const clock=saleService.read.clock;
        try {
            saleService.read.clock=()=>new Date(lines[0].due+"T19:00:00Z");
            const late=await call(200,manager,"/recovery-agents/overdue-installments?recoveryAgentId="+replacement.id);
            assert.equal(late.length,1);
            assert.equal(late[0].saleId,sale.id);
        } finally { saleService.read.clock=clock; }
        await confirm(last);
        const original={employee_id:replacement.id,assignment_revision:"2",basis:"88.99",amount:"10.00"};
        assert.deepEqual(await entries(last.id),[original]);
        assert.equal((await detail()).status,"completed");
        assert.equal(await cash(),"120.00");
        assert.equal(await row("SELECT FROM sale_installments WHERE sale_id=$1 AND status<>'paid'",[sale.id]),undefined);
        await pool.query("UPDATE employees SET employment_status='inactive' WHERE id=$1",[replacement.id]);
        assert.equal((await detail()).recoveryAgentId,null);
        assert.equal(delta((await dashboard(manager)).collections.todayAmount,posted.collections.todayAmount),8899n);
        await reverse(last,200);
        const reopened=await dashboard(manager);
        assert.deepEqual(reopened.collections,posted.collections);
        assert.ok(!reopened.recovery.some(r=>r.employeeId===replacement.id));
        assert.deepEqual(reopened.receivables,posted.receivables);
        assert.deepEqual(await entries(last.id),[original,{...original,amount:"-10.00"}]);
        assert.equal((await detail()).outstanding,"88.99");
        assert.equal((await row("SELECT status FROM sales WHERE id=$1",[sale.id])).status,"approved");
        assert.equal(await cash(),"31.01");
        assert.deepEqual(await schedule(sale.id),lines);
        const unassigned=await record("1.00");
        await confirm(unassigned);
        assert.deepEqual(await entries(unassigned.id),[]);
        await assign(3,recoveryAgentId);
        assert.deepEqual(await entries(unassigned.id),[]);
        await reverse(unassigned,200);
        const cashPath="/cash-handovers";
        const request=()=>call(201,manager,cashPath+"/requests","POST",{operatorId:operator.employeeId,amount:"2.00"});
        const withdrawn=await request();
        await call(200,manager,cashPath+"/"+withdrawn.id+"/withdraw","POST",{});
        assert.equal(await cash(),"31.01");
        const pending=await request();
        const path=cashPath+"/"+pending.id;
        await call(409,manager,path+"/decide","POST",{countedAmount:"2.00"});
        await call(200,operator,path+"/hand-over","POST",{});
        await call(409,manager,path+"/withdraw","POST",{});
        for(let i=0;i<2;i++) await call(200,manager,path+"/decide","POST",{countedAmount:"2.00"});
        assert.equal(await cash(),"29.01");
    });
    await t.test("referral cancellation reverses the original sale",async()=>{
        const sale=await approve("0.00",1,"installment",operator.employeeId);
        await call(200,manager,"/sales/"+sale.id+"/cancel","POST",{reason:"Changed plans"});
        const result=await pool.query("SELECT id,amount,reversal_of FROM bonus_entries WHERE sale_id=$1 ORDER BY created_at",[sale.id]);
        assert.deepEqual(result.rows.map(e=>e.amount),["6.00","-6.00"]);
        assert.equal(result.rows[1].reversal_of,result.rows[0].id);
    });
    await t.test("cash settles on confirmation and zero upfront requires explicit delivery",async()=>{
        for (const mode of ["cash","installment"]) {
            const initial=await dashboard(manager);
            const sale=await approve("0.00",1,mode);
            const input={saleId:sale.id,amount:sale.totalAmount};
            if (mode==="installment") {
                await call(409,operator,"/payments","POST",input);
                await call(200,operator,"/sales/"+sale.id+"/deliver","POST",{});
            }
            const p=await call(201,operator,"/payments","POST",input);
            await call(200,operator,"/payments/"+p.id+"/confirm","POST",{});
            const detail=await call(200,manager,"/sales/"+sale.id);
            const settled=await dashboard(manager);
            for (const key of ["sales","collections"]) {
                assert.equal(delta(settled[key].todayAmount,initial[key].todayAmount),delta(sale.totalAmount,"0.00"));
            }
            assert.equal(detail.lifecycle,"settled");
            assert.equal(detail.installments.length,mode==="cash" ? 0 : 7);
            await stock(sale,"SOLD");
        }
    });
}
