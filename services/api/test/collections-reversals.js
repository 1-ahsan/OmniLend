import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { identityToken } from "./identity-token.js";
import { waitForBlock } from "./purchase-concurrency.js";

export async function reversalTests(t, context, sales) {
    const {pool,sale,tenantId,branchId,operator,peer,owner,otherOwner,manager,otherManager}=context;
    const {default:app}=await import("../src/app.js");
    const {authenticate}=await import("../src/system-foundations/authentication/index.js");
    const {createCollectionsRoutes,createPaymentService,handoverService:cash}=await import(
        "../src/modules/collections/collections.module.js");
    const {transferProcessor}=await import("../src/modules/organization-management/employee/index.js");
    const rows=async (sql,params=[]) => (await pool.query(sql,params)).rows;
    const row=async (...args)=>(await rows(...args))[0];
    const states=new Map(), clients=new Map();
    let delivered=false;
    const adapter={
        async lockReceivable(scope,c) {
            const locked=await sales.lockReceivable(scope,c);
            clients.set(scope.saleId,c);
            return {...locked,delivered,businessDate:"2027-01-20"};
        },
        async syncCollectionState(state,c) {
            assert.equal(clients.get(state.saleId),c);
            assert.equal(c.getTransactionStatus(),"T");
            await sales.syncCollectionState(state,c);
            const status=state.outstanding==="0.00" ? "completed" : "approved";
            await c.query("UPDATE sales SET status=$1 WHERE tenant_id=$2 AND id=$3",[status,tenantId,state.saleId]);
            clients.set(state.paymentId,c);
            states.set(state.saleId,state);
            return {status};
        }
    };
    const compensation={reverseRecoveryBonus({actor,client},event){
        assert.equal(actor.role,"MANAGER");
        assert.equal(clients.get(event.paymentId),client);
        assert.ok(event.paymentId);
    }};
    const service=createPaymentService(adapter,compensation);
    const api=express();
    api.use("/test",express.json(),authenticate,createCollectionsRoutes(adapter,compensation));
    api.use(app);
    api.use((error,req,res,next)=>res.status(error.statusCode || 500).json({message:error.message}));
    const server=api.listen(0,"127.0.0.1");
    await once(server,"listening");
    t.after(()=>server.close());
    async function http(status,actor,path,body,method="POST") {
        const response=await fetch("http://127.0.0.1:"+server.address().port+path,{
            method,headers:{Authorization:"Bearer "+identityToken({...actor,purpose:"access"}),
                "Content-Type":"application/json","Idempotency-Key":randomUUID()},body:JSON.stringify(body)
        });
        const result=await response.json();
        assert.equal(response.status,status,path+" "+JSON.stringify(result));
        return result;
    }
    const record=(saleId,amount)=>service.record(operator,{saleId,amount,requestKey:randomUUID()});
    const pay=async (id,amount)=>service.confirm(operator,(await record(id,amount)).id);
    const reserve=amount=>cash.initiate(operator,{amount,managerId:manager.employeeId,requestKey:randomUUID()});
    const reverse=(p,reason="Incorrect receipt")=>service.reverse(manager,p.id,reason);
    const balance=()=>cash.balances(operator);
    const allocations=p=>rows("SELECT * FROM payment_allocations WHERE payment_id=$1 ORDER BY id",[p.id]);
    const status=p=>row("SELECT status,closed_by,close_reason FROM payments WHERE id=$1",[p.id]);
    const reason={reason:"Incorrect receipt"};

    await t.test("branch Manager only, delivered and dependent checks, immutable history and exact reopening",async()=>{
        const id=await sale();
        const down=await pay(id,"1000");
        const first=await pay(id,"7500.01");
        const last=await pay(id,"2499.99");
        const splits=await allocations(last);
        const endpoint="/test/"+last.id+"/reverse";
        for (const user of [operator,peer,owner,otherOwner]) await http(403,user,endpoint,reason);
        await http(404,otherManager,endpoint,reason);
        for (const value of [undefined,null,"","   ","a".repeat(501),4])
            await http(400,manager,endpoint,{reason:value});
        await http(404,manager,"/api/payments/"+last.id+"/reverse",reason);
        const grant=await row(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
            AND permission_id=(SELECT id FROM permissions WHERE code='payment:reverse') RETURNING *`);
        try {
            await http(403,manager,endpoint,reason);
            await assert.rejects(reverse(last),{statusCode:403});
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",[grant.role_id,grant.permission_id]);
        }
        await assert.rejects(reverse(down),/dependent receipts/);
        const before=await balance();
        const [a,b]=await Promise.all([http(200,manager,endpoint,reason),http(200,manager,endpoint,reason)]);
        assert.deepEqual(a,b);
        assert.equal(a.data.status,"reversed");
        assert.equal(a.data.closedBy,manager.employeeId);
        assert.equal(a.data.closeReason,reason.reason);
        assert.equal(a.data.confirmedAt,last.confirmedAt.toISOString());
        assert.equal(BigInt(before.custody.replace(".",""))-BigInt((await balance()).custody.replace(".","")),249999n);
        assert.deepEqual(await allocations(last),splits);
        assert.equal(states.get(id).outstanding,"2499.99");
        assert.equal(states.get(id).installments[1].paid,"2500.01");
        assert.equal(states.get(id).installments[1].status,"partial");
        assert.equal((await row("SELECT status FROM sales WHERE id=$1",[id])).status,"approved");
        const details=(await http(200,manager,"/api/payments/"+last.id,undefined,"GET")).data;
        assert.equal(details.status,"reversed");
        assert.equal(details.allocations[0].amount,"2499.99");
        await http(404,operator,"/api/payments/"+last.id+"/receipt",undefined,"GET");
        await http(409,manager,endpoint,{reason:"Another reason"});
        const events=await rows("SELECT * FROM audit_logs WHERE entity_id=$1 AND action='payment.reversed'",[last.id]);
        assert.equal(events.length,1);
        assert.equal(events[0].new_values.closeReason,reason.reason);
        assert.equal(events[0].actor_user_id,manager.id);
        assert.equal((await rows("SELECT FROM notifications WHERE entity_id=$1 AND type='payment.reversed'",[last.id])).length,1);
        await reverse(first);
        assert.deepEqual(states.get(id).installments.map(x=>x.status),["overdue","pending"]);
        for (delivered of [true,undefined]) await assert.rejects(reverse(down),/undelivered/);
        delivered=false;
        await reverse(down,"x".repeat(500));
        assert.equal(states.get(id).outstanding,"11000.00");
        assert.equal(states.get(id).downPaid,"0.00");
        assert.deepEqual(await rows("SELECT amount,due_date::text FROM sale_installments WHERE sale_id=$1 ORDER BY installment_no",[id]),
            [{amount:"5000.00",due_date:"2027-01-01"},{amount:"5000.00",due_date:"2027-02-01"}]);
        await assert.rejects(record(id,"999.99"),{statusCode:409});
    });

    await t.test("audit and notification failures roll back reversal, custody and Sales writes",async()=>{
        const id=await sale(), p=await pay(id,"11000");
        const before=await balance();
        for (const [table,field] of [["audit_logs","action"],["notifications","type"]]) {
            await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT fail_correction CHECK(${field}<>'payment.reversed') NOT VALID`);
            try { await assert.rejects(reverse(p),{constraint:"fail_correction"}); }
            finally { await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT fail_correction`); }
            assert.equal((await status(p)).status,"confirmed");
            assert.equal((await row("SELECT status FROM sales WHERE id=$1",[id])).status,"completed");
            assert.equal((await rows("SELECT FROM sale_installments WHERE sale_id=$1 AND status='paid'",[id])).length,2);
            assert.deepEqual(await balance(),before);
            assert.equal((await rows("SELECT FROM audit_logs WHERE entity_id=$1 AND action='payment.reversed'",[p.id])).length,0);
        }
        await reverse(p);
    });

    await t.test("reversal and reservation share the same custodian lock and cannot overspend",async()=>{
        const p=await pay(await sale(),"1000");
        const before=await balance();
        const c=await pool.connect();
        let held,attempt;
        try {
            await c.query("BEGIN");
            await c.query("SELECT lock_cash_operator($1,$2)",[tenantId,operator.employeeId]);
            held=reserve(before.available);
            await waitForBlock(c);
            attempt=reverse(p);
            const deadline=Date.now()+5000;
            while ((await c.query("SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))")).rowCount<2) {
                assert.ok(Date.now()<deadline);
                await new Promise(resolve=>setTimeout(resolve,10));
            }
        } finally { await c.query("ROLLBACK"); c.release(); }
        const [reservation,reversal]=await Promise.allSettled([held,attempt]);
        assert.equal(reservation.status,"fulfilled");
        assert.equal(reversal.reason.statusCode,409);
        assert.equal((await balance()).available,"0.00");
        assert.equal((await status(p)).status,"confirmed");
        await cash.cancel(operator,reservation.value.id);
        await reverse(p);
    });

    await t.test("departure and closure return 409 while Operator custody remains",async()=>{
        const employee="/api/employees/"+operator.employeeId;
        for (const path of ["deactivate","terminate"]) {
            const result=await http(409,owner,employee+"/"+path,{reason:"Departure"},"PATCH");
            assert.match(result.message,/custody/);
        }
        await http(409,owner,employee+"/transfers",{destinationBranchId:otherManager.branchId,reason:"Rotation"});
        for (const [path,method] of [["/inactive","PATCH"],["","DELETE"]])
            await http(409,owner,"/api/branch/"+branchId+path,{} ,method);
        await assert.rejects(pool.query("UPDATE employees SET branch_id=$1 WHERE id=$2",
            [otherManager.branchId,operator.employeeId]),{constraint:"unsettled_operator_cash"});
    });

    await t.test("due transfer blocks new cash, allows pending settlement, then releases the transfer",async()=>{
        const clear=await reserve((await balance()).available);
        await cash.decide(manager,clear.id,clear.amount);
        assert.equal((await balance()).custody,"0.00");
        const saleId=await sale(), pending=await record(saleId,"1000");
        const secondary=await record(saleId,"1001");
        const transfer=await row(`INSERT INTO employee_transfers(tenant_id,employee_id,source_branch_id,
            destination_branch_id,source_designation_id,destination_designation_id,effective_at,reason,requested_by)
            SELECT tenant_id,id,branch_id,$2,designation_id,designation_id,clock_timestamp()+interval '2 seconds',
                'Rotation',$3 FROM employees WHERE id=$1 RETURNING id`,[operator.employeeId,otherManager.branchId,owner.id]);
        await service.confirm(operator,pending.id);
        const first=await reserve("300"), second=await reserve("700");
        await pool.query("SELECT pg_sleep(greatest(0,extract(epoch FROM effective_at-clock_timestamp()))) FROM employee_transfers WHERE id=$1",[transfer.id]);
        const base="/api/cash-handovers/";
        await http(409,operator,"/api/payments",{saleId,amount:"100"});
        await http(409,operator,"/api/payments/"+secondary.id+"/confirm",{});
        await assert.rejects(service.confirm(operator,secondary.id),{statusCode:409});
        await assert.rejects(pool.query("UPDATE payments SET status='confirmed',confirmed_at=clock_timestamp() WHERE id=$1",
            [secondary.id]),{constraint:"operator_transfer_due"});
        await http(401,operator,"/api/payments",undefined,"GET");
        await http(401,operator,"/api/cash-handovers",{amount:"1",managerId:manager.employeeId});
        await assert.rejects(pool.query("UPDATE employees SET branch_id=$1 WHERE id=$2",
            [otherManager.branchId,operator.employeeId]),{constraint:"unsettled_operator_cash"});
        const worker=await transferProcessor.runOnce();
        assert.equal(worker.find(x=>x.id===transfer.id).status,"pending");
        await http(200,operator,base+first.id+"/cancel",{});
        await http(200,manager,base+second.id+"/decide",{countedAmount:"700"});
        assert.equal((await cash.balances(manager,{operatorId:operator.employeeId})).custody,"300.00");
        await http(409,owner,"/api/employees/"+operator.employeeId+"/deactivate",{},"PATCH");
        await http(200,owner,"/api/employees/"+operator.employeeId+"/transfers/"+transfer.id+"/cancel",{},"PATCH");
        const final=await reserve("300");
        await cash.decide(manager,final.id,"300");
        assert.equal((await balance()).custody,"0.00");
        const next=await row(`INSERT INTO employee_transfers(tenant_id,employee_id,source_branch_id,
            destination_branch_id,source_designation_id,destination_designation_id,requested_at,effective_at,reason,requested_by)
            SELECT tenant_id,id,branch_id,$2,designation_id,designation_id,now()-interval '1 second',now(),
            'After clearance',$3 FROM employees WHERE id=$1 RETURNING id`,[operator.employeeId,otherManager.branchId,owner.id]);
        const completed=await transferProcessor.runOnce();
        assert.equal(completed.find(x=>x.id===next.id).status,"completed");
        assert.equal((await row("SELECT branch_id FROM employees WHERE id=$1",[operator.employeeId])).branch_id,
            otherManager.branchId);
        await http(200,owner,"/api/employees/"+operator.employeeId+"/deactivate",{},"PATCH");
    });
}
