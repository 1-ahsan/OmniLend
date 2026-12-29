import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {PostgresUnitOfWork} from "../src/config/PostgresUnitOfWork.js";
import {PaymentService} from "../src/modules/collections/application/PaymentService.js";
import {HandoverService} from "../src/modules/collections/application/HandoverService.js";
import {SaleService} from "../src/modules/sales/sale/application/SaleService.js";
import {ReadSales} from "../src/modules/sales/sale/application/ReadSales.js";
import {ApproveSale} from "../src/modules/sales/sale/application/ApproveSale.js";

const manager={id:randomUUID(),role:"MANAGER",tenantId:randomUUID(),branchId:randomUUID(),employeeId:randomUUID()};
const operator={...manager,id:randomUUID(),role:"DATA_OPERATOR",employeeId:randomUUID()};
const saleId=randomUUID(),agent=randomUUID(),paymentId=randomUUID();
const client={getTransactionStatus:()=>"T"};

test("approval requires recovery and validates the optional referrer before consumption",async()=>{
    const terms={mode:"installment",items:[{inventoryUnitId:randomUUID(),sellingPrice:"10.00"}],minimumDownPayment:null};
    const approve=new ApproveSale({drafts:()=>({find:()=>({version:1}),participants:()=>[{position:0}],commercial:()=>terms}),
        approvalPolicy:{current:()=>({minimumGuarantors:0})},capacity(){},policies:{required(){}},
        quotation:{prepareDraftEdit:()=>terms}});
    const repo={lockUnits(){},validateAgent:id=>assert.equal(id,agent),
        validateReferrer(){throw Object.assign(Error("Unavailable"),{statusCode:404});}};
    const run=body=>approve.execute({actor:manager,client,repo},saleId,{version:1,...body});
    await assert.rejects(run({}),{statusCode:400});
    await assert.rejects(run({recoveryAgentId:agent,referringEmployeeId:randomUUID()}),{statusCode:404});
    terms.mode="cash";
    await assert.rejects(run({recoveryAgentId:agent}),{statusCode:400});
});

test("sales calls use the same sale, employee, gross amount and client",async()=>{
    const sale={id:saleId,totalAmount:"100.00",referringEmployeeId:operator.employeeId};
    const calls=[];
    const capture=(data,c)=>{ assert.equal(c,client); calls.push(data); };
    const service=new SaleService({compensation:{recordSalesBonus:capture,reverseSalesBonus:capture}});
    for (const op of ["recordSalesBonus","reverseSalesBonus"]) await service.salesBonus(op,{actor:manager,client},sale);
    assert.equal(calls.length,2);
    for (const call of calls) {
        assert.equal(call.saleId,saleId);
        assert.equal(call.employeeId,operator.employeeId);
        assert.equal(call.amount,"100.00");
    }
});

function paymentFixture(assignment,compensation) {
    const commands=[];
    const connection={...client,query:sql=>commands.push(sql),release(){}};
    const receipt={id:paymentId,sale_id:saleId,amount:"30.00",received_by:operator.employeeId,status:"recorded"};
    const repo={branch:()=>({status:"active"}),lockCash(){},own:()=>({...receipt}),balances:()=>[],custody(){},
        confirm(before,splits){
            assert.equal(splits[0].kind,"down_payment");
            assert.equal(splits[1].amount,"10.00");
            return {...receipt,status:"confirmed"};
        },reversalTarget:()=>({...receipt,status:"confirmed"}),reverse:()=>({...receipt,status:"reversed"})};
    const service=new PaymentService({unitOfWork:new PostgresUnitOfWork({connect:()=>connection}),compensation,
        authorization:{authorizeWrite(){}},repository:()=>repo,audit:{log(){}},ownerRecipientIds:()=>[],
        sales:{lockReceivable:()=>({saleId,branchId:manager.branchId,status:"approved",totalAmount:"100.00",
            requiredDownPayment:"20.00",installments:[{id:randomUUID(),amount:"80.00",dueDate:"2030-01-01"}]}),
            syncCollectionState:()=>({assignment})}});
    return {service,commands,connection};
}

test("mixed down payment credits full receipt once and reversal references original payment",async()=>{
    const calls=[];
    const capture=(data,c)=>{assert.equal(c,connection); calls.push(data);};
    const assignment={employeeId:agent,assignmentRevision:2};
    const {service,connection}=paymentFixture(assignment,{recordRecoveryBonus:capture,reverseRecoveryBonus:capture});
    await service.confirm(operator,paymentId);
    assignment.employeeId=randomUUID();
    await service.reverse(manager,paymentId,"correction");
    assert.equal(calls.length,2);
    assert.equal(calls[0].employeeId,agent);
    assert.equal(calls[0].assignmentRevision,2);
    assert.equal(calls[0].amount,"30.00");
    assert.equal(calls[1].paymentId,paymentId);
    assert.equal(calls[1].employeeId,undefined);
});

test("legacy collection succeeds without attribution while provider failure rolls back",async()=>{
    const legacy=paymentFixture({employeeId:null,assignmentRevision:0});
    await legacy.service.confirm(operator,paymentId);
    assert.deepEqual(legacy.commands,["BEGIN","COMMIT"]);
    const broken=paymentFixture({employeeId:agent,assignmentRevision:1},{recordRecoveryBonus(){throw Error("ledger failure");}});
    await assert.rejects(broken.service.confirm(operator,paymentId),/ledger failure/);
    assert.deepEqual(broken.commands,["BEGIN","ROLLBACK"]);
    await assert.rejects(paymentFixture({employeeId:agent}).service.confirm(operator,paymentId),{statusCode:503});
});

test("assigned overdue rows change at Karachi midnight and exclude unassigned sales",async()=>{
    const line={id:randomUUID(),installmentNo:1,dueDate:"2026-01-01",amount:"50.00"};
    const sale={id:saleId,status:"approved",months:1,deliveredAt:"2025-12-01",totalAmount:"50.00",
        downPaymentDue:"0.00",recoveryAgentId:agent};
    const repo={readHeaders:()=>({sales:[sale]}),schedules:()=>new Map([[saleId,[line]]])};
    const state={effectiveTotal:"5.00",effectiveDownPayment:"0.00",hasPendingReceipts:false,
        allocations:[{installmentId:line.id,amount:"5.00",confirmedAt:"2026-01-01"}]};
    const read=new ReadSales({collections:{readMany:()=>new Map([[saleId,state]])}});
    const run=time=>{
        read.clock=()=>new Date("2026-01-01T"+time+"Z");
        return read.overdue(manager,repo,client,{limit:10,offset:0},agent);
    };
    assert.deepEqual(await run("18:59:59"),[]);
    assert.equal((await run("19:00:00"))[0].outstanding,"45.00");
    sale.recoveryAgentId=null;
    assert.deepEqual(await run("19:00:00"),[]);
});

test("Manager request enforces participant, acknowledgment, withdrawal and replay",async()=>{
    const id=randomUUID();
    let row={id,managerId:manager.employeeId,operatorId:operator.employeeId,managerInitiated:true,
        amount:"20.00",status:"pending",countedAmount:null};
    const repo={find:()=>row,acknowledge:()=>row={...row,handedOverAt:new Date()},
        finish:(_,status,countedAmount)=>row={...row,status,countedAmount}};
    const logs=[];
    const cash=new HandoverService({unitOfWork:{execute:fn=>fn(client)},authorization:{authorizeWrite(){}},
        repository:()=>({lockCash(){}}),handoverRepository:()=>repo,ownerRecipientIds:()=>[],audit:{log:e=>logs.push(e.action)}});
    assert.throws(()=>cash.handOver(manager,id),{statusCode:403});
    await assert.rejects(cash.handOver({...operator,employeeId:randomUUID()},id),{statusCode:404});
    await assert.rejects(cash.decide(manager,id,"20"),{statusCode:409});
    await cash.handOver(operator,id);
    await assert.rejects(cash.withdraw(manager,id),{statusCode:409});
    await cash.decide(manager,id,"20");
    await cash.decide(manager,id,"20");
    assert.deepEqual(logs,["cash_handover.handed_over","cash_handover.confirmed"]);
});

test("Manager replaces an unassigned sale with revision checking and no retroactive calls",async()=>{
    const sale={id:saleId,mode:"installment",status:"approved",recoveryAssignmentRevision:0,recoveryAgentId:null,
        totalAmount:"50.00",downPaymentDue:"0.00"};
    const repo={lockScope(){},lock:()=>({...sale}),validateAgent(){},owners:()=>[manager.id],
        assign(id,employeeId,revision){
            assert.equal(id,saleId);
            Object.assign(sale,{recoveryAgentId:employeeId,recoveryAssignmentRevision:revision});
        }};
    const events=[];
    const service=new SaleService({transactions:{execute:fn=>fn(client)},repository:()=>repo,clock:()=>new Date(),
        authorization:{authorizeWrite:(_,code)=>assert.equal(code,"sale:reassign")},
        collections:{read:()=>({hasPendingReceipts:false,effectiveTotal:"0.00",effectiveDownPayment:"0.00",allocations:[]})},
        audit:{log:e=>events.push(e)},notifications:{notifyMany:()=>[{}]}});
    const assign=(actor,recoveryAgentId,expectedRevision)=>service.execute(actor,"reassign",saleId,
        {recoveryAgentId,expectedRevision,reason:"New territory"});
    await assert.rejects(assign(operator,agent,0),{statusCode:403});
    assert.equal((await assign(manager,agent,0)).recoveryAssignmentRevision,1);
    const replacement=randomUUID();
    await assert.rejects(assign(manager,replacement,0),{statusCode:409});
    assert.equal((await assign(manager,replacement,1)).recoveryAgentId,replacement);
    assert.equal(events.length,2);
    assert.equal(events[1].oldValues.recoveryAgentId,agent);
    assert.equal(events[1].newValues.recoveryAssignmentRevision,2);
});

test("Manager reserves against the named Operator, retries once and withdraws before tender",async()=>{
    const input={operatorId:operator.employeeId,requestKey:randomUUID(),amount:"10.00"};
    let row,locks=0;
    const repo={manager:()=>true,operator:()=>true,replay:()=>row,find:()=>row,
        reserve:(operatorId,managerId,amount,key,managerInitiated)=>row={
            operatorId,managerId,amount,key,managerInitiated,id:randomUUID(),status:"pending"},
        finish:(_,status,countedAmount)=>row={...row,status,countedAmount}};
    const cash=new HandoverService({unitOfWork:{execute:fn=>fn(client)},authorization:{authorizeWrite(){}},
        repository:()=>({lockCash(){locks++;}}),handoverRepository:()=>repo,ownerRecipientIds:()=>[],audit:{log(){}}});
    const request=await cash.request(manager,input);
    assert.equal(request.managerId,manager.employeeId);
    assert.equal((await cash.request(manager,input)).id,request.id);
    await assert.rejects(cash.request(manager,{...input,operatorId:randomUUID()}),{statusCode:409});
    assert.equal((await cash.withdraw(manager,request.id)).status,"cancelled");
    assert.equal(locks,4);
});
