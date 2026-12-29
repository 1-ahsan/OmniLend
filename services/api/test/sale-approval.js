import { changeDuringWrite } from "./platform-authorization.js";
import { PostgresSaleDraftRepository } from "../src/modules/sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js";
import { assertCapacity } from "../src/modules/sales/sale-draft/domain/ParticipationCapacity.js";
import { deliveryTests } from "./sale-delivery.js";
import { runner } from "node-pg-migrate";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { identityToken } from "./identity-token.js";

export async function saleApprovalTests(t,{pool,row,migration,base,owner,manager,peer,foreign,operator,tenant,uow}) {
    const options = {...migration,ignorePattern:"(016|055|056)_.*"};
    await runner({...options,direction:"up"});
    // The prior authorization fixture deliberately revoked this grant.
    await pool.query(`INSERT INTO role_permissions(role_id,permission_id)
        SELECT role_id,p.id FROM users CROSS JOIN permissions p WHERE users.id=$1 AND p.code='guarantor:establish'
        ON CONFLICT DO NOTHING`,[manager.id]);
    async function send(actor,path,method="GET",body,key=randomUUID()) {
        const response = await fetch(base+path,{method,headers:{Authorization:"Bearer "+identityToken(actor),
            "Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)});
        return {status:response.status,...response.status===204 ? {} : await response.json()};
    }
    async function call(status,...args) {
        const r = await send(...args);
        assert.equal(r.status,status,args[1]+" "+(r.message ?? r.status));
        return r.data;
    }
    const policy="/policies/sale-approval", commercial="/organization-policies/";
    const pricing={minimumCashMarkupPercent:10,minimumInstallmentMarkupPercent:20,minimumDownPaymentPercent:0};
    let prices=await call(201,owner,commercial+"commercial-pricing","POST",pricing);
    await call(201,owner,commercial+"installment-duration","POST",{minimumMonths:2,maximumMonths:12});
    const limitPath=commercial+"participation-limits";
    const limits=(await call(200,owner,limitPath+"/effective")).policy;
    await call(limits.id ? 200 : 201,owner,limits.id ? limitPath+"/"+limits.id : limitPath,limits.id ? "PUT" : "POST",
        {maxCustomerParticipation:1,maxGuarantorParticipation:1,maxCombinedParticipation:1});
    const product=await row("INSERT INTO products(tenant_id,name,company,model) VALUES($1,'Approval','Sale','C') RETURNING id",[tenant]);
    const purchase=await call(201,manager,"/purchases","POST",{
        vendor:{name:"Sale supplier",phone:"03001234567",contactPerson:"Sale",address:"City"},
        items:[{productId:product.id,quantity:1,unitCost:"100.00",units:[{serialNumber:"sale-approval-c"}]}]});
    const unit=await row('SELECT id AS "inventoryUnitId",product_id AS "productId" FROM inventory_units WHERE purchase_id=$1',[purchase.id]);
    async function stock(status,quantity) {
        assert.deepEqual(await row(`SELECT u.status,b.quantity::int FROM inventory_units u
            JOIN branch_inventory b USING(tenant_id,branch_id,product_id) WHERE u.id=$1`,[unit.inventoryUnitId]),{status,quantity});
    }
    const profile=cnic=>({cnic,name:"Test buyer",address:"City",phone:"03001234567"});
    const buyer=profile("9234567811111"),guarantor=profile("9234567811112");
    const drafts="/sale-drafts";
    const draft=await call(201,manager,drafts,"POST",{buyer,guarantors:[guarantor]});
    const path=drafts+"/"+draft.id;
    const lookups=(await pool.query(`SELECT cnic_lookup FROM sale_draft_participants
        WHERE tenant_id=$1 AND draft_id=$2 ORDER BY position`,[tenant,draft.id])).rows.map(r=>r.cnic_lookup);
    assert.equal(lookups.length,2);
    const roles=new Map(lookups.map((lookup,i)=>[lookup.toString("hex"),{customer:1-i,guarantor:i}]));
    const counts=(actor,source=null)=>new PostgresSaleDraftRepository(actor,pool).counts(lookups,source);
    async function checkRoles(expected) {
        assert.deepEqual(await counts(manager),expected);
        assert.deepEqual(await counts(peer),expected);
        assert.deepEqual(await counts(foreign),new Map());
    }
    await t.test("draft roles span branches but exclude the source and other tenants",async()=>{
        await checkRoles(roles);
        assert.deepEqual(await counts(peer,draft.id),new Map());
        const partial=await call(201,peer,drafts,"POST",{guarantors:[profile("9234567811113")]});
        const {cnic_lookup:lookup}=await row("SELECT cnic_lookup FROM sale_draft_participants WHERE draft_id=$1",[partial.id]);
        const repo=new PostgresSaleDraftRepository(manager,pool);
        assert.deepEqual(await repo.counts([lookup],null),new Map([[lookup.toString("hex"),{customer:0,guarantor:1}]]));
        await call(204,peer,drafts+"/"+partial.id,"DELETE",{version:1});
        assert.deepEqual(await repo.counts([lookup],null),new Map());
    });
    const terms={version:1,mode:"installment",months:6,downPayment:"30.00",items:[unit]};
    await call(200,manager,path+"/commercial","PUT",terms);
    await t.test("063 through 074 replay with held draft and no stock mutation",async()=>{
        await runner({...options,direction:"down",count:12});
        await stock("RESERVED",0);
        await runner({...options,direction:"up"});
        await stock("RESERVED",0);
    });
    const {id:recoveryAgentId}=await row(`INSERT INTO employees(tenant_id,branch_id,name,role,designation_id)
        SELECT tenant_id,$2,'Recovery','agent',id FROM employee_designations
        WHERE tenant_id=$1 AND system_code='RECOVERY_AGENT' RETURNING id`,[tenant,manager.branchId]);
    await call(400,manager,path+"/approve","POST",{version:2});
    const approve=()=>send(manager,path+"/approve","POST",{version:2,recoveryAgentId});
    await call(403,operator,path+"/approve","POST",{version:2});
    await call(404,foreign,path+"/approve","POST",{version:2});
    await call(404,peer,path+"/approve","POST",{version:2});
    await call(409,manager,path+"/approve","POST",{version:1});
    await call(200,owner,policy,"PUT",{minimumGuarantors:2,dueDay:31});
    await call(409,manager,path+"/approve","POST",{version:2,recoveryAgentId});
    await call(200,owner,policy,"PUT",{minimumGuarantors:1,dueDay:31});
    await t.test("approval rechecks reduced capacity without charging the source twice",async()=>{
        async function publish(value) {
            const current=(await call(200,owner,limitPath+"/effective")).policy;
            await call(200,owner,limitPath+"/"+current.id,"PUT",
                {maxCustomerParticipation:value,maxGuarantorParticipation:1,maxCombinedParticipation:1});
        }
        await publish(0);
        const denied=await approve();
        assert.equal(denied.status,409);
        assert.equal(denied.code,"PARTICIPATION_LIMIT_EXCEEDED");
        await publish(1);
    });
    await t.test("changed pricing blocks approval without losing the existing hold",async()=>{
        const replace = data=>call(200,owner,commercial+"commercial-pricing/"+prices.id,"PUT",data);
        prices=await replace({...pricing,minimumInstallmentMarkupPercent:25});
        await call(409,manager,path+"/approve","POST",{version:2,recoveryAgentId});
        await stock("RESERVED",0);
        prices=await replace(pricing);
    });
    await t.test("audit failure rolls back identity, sale and reservation handoff",async()=>{
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT reject_sale CHECK(action<>'sale.approved') NOT VALID");
        try { await call(500,manager,path+"/approve","POST",{version:2,recoveryAgentId}); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT reject_sale"); }
        await stock("RESERVED",0);
        assert.ok(await row("SELECT FROM sale_drafts WHERE id=$1",[draft.id]));
        assert.equal(await row("SELECT FROM sales WHERE source_draft_id=$1",[draft.id]),undefined);
    });
    // A release/re-reserve implementation would fail this assertion inside the transaction.
    await pool.query(`ALTER TABLE branch_inventory ADD CONSTRAINT no_bounce
        CHECK(product_id<>'${product.id}' OR quantity=0) NOT VALID`);
    let sale;
    try {
        const results=await Promise.all([approve(),approve()]);
        assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify(results));
        sale=results.find(r=>r.status===200).data;
    } finally { await pool.query("ALTER TABLE branch_inventory DROP CONSTRAINT no_bounce"); }
    const url="/sales/"+sale.id;
    await t.test("071 grants read only, rolls back and reapplies independently",async()=>{
        const reads=await import("../../database/migrations/071_sale_read_permissions.js");
        await reads.down({sql:sql=>pool.query(sql)});
        await call(403,operator,url);
        await call(403,owner,url);
        await call(200,manager,url);
        await reads.up({sql:sql=>pool.query(sql)});
        const revoked=await changeDuringWrite(pool,operator.id,()=>send(operator,url),"sale:view");
        assert.equal(revoked.status,403);
        for (const actor of [owner,operator]) {
            const detail=await call(200,actor,url);
            assert.equal(detail.outstanding,"120.00");
            assert.equal(detail.awaitingDownPayment,true);
            assert.equal(detail.awaitingDelivery,true);
            for (const field of ["customerId","sourceDraftId","cancellationReason","deliveredBy"])
                assert.ok(!(field in detail));
            assert.equal(detail.policySnapshot.pricing,undefined);
            await call(403,actor,url+"/cancel","POST",{reason:"Denied"});
            await call(403,actor,path+"/approve","POST",{version:2});
        }
        for (const actor of [peer,foreign]) {
            await call(404,actor,url);
            assert.deepEqual(await call(200,actor,"/sales"),[]);
        }
        await call(403,operator,"/sales?branchId="+peer.branchId);
        await call(404,owner,"/sales?branchId="+foreign.branchId);
        assert.deepEqual(await call(200,owner,"/sales?branchId="+peer.branchId),[]);
        assert.equal((await call(200,owner,"/sales?branchId="+manager.branchId))[0].id,sale.id);
        for (const filter of ["awaiting_payment","awaiting_delivery"]) {
            assert.equal((await call(200,manager,"/sales?lifecycle="+filter))[0].id,sale.id);
        }
        for (const query of ["limit=101","limit=1.5","page=0","overdue=yes","lifecycle=bad","tenantId="+tenant])
            await call(400,manager,"/sales?"+query);
    });
    await t.test("self approval consumes draft once and preserves immutable prices, terms and capacity",async()=>{
        await stock("RESERVED",0);
        assert.equal(sale.awaitingDownPayment,true);
        assert.equal(sale.awaitingDelivery,true);
        assert.equal(sale.totalAmount,"120.00");
        await checkRoles(roles);
        const approved=await counts(peer,draft.id);
        assert.deepEqual(approved,roles);
        for (const [i,category] of ["customer","guarantor"].entries()) {
            const participant={position:i,lookup:lookups[i]};
            const separate={maxCustomerParticipation:1,maxGuarantorParticipation:1,maxCombinedParticipation:null};
            assert.throws(()=>assertCapacity(separate,approved,[],[participant],true),{category,statusCode:409});
            const swapped={...participant,position:1-i};
            assertCapacity(separate,approved,[],[swapped],true);
            assert.throws(()=>assertCapacity({...separate,maxCombinedParticipation:1},approved,[],[swapped],true),
                {category:"combined",statusCode:409});
        }
        assert.equal(sale.downPaymentDue,"30.00");
        assert.equal(sale.policySnapshot.pricing.id,prices.id);
        await call(200,owner,policy,"PUT",{minimumGuarantors:0,dueDay:1});
        assert.equal((await call(200,manager,url)).policySnapshot.approval.dueDay,31);
        await call(404,peer,url);
        await call(404,foreign,url);
        await call(404,manager,path,"PUT",{version:2,buyer});
        await call(409,manager,path,"DELETE",{version:2});
        await call(409,peer,drafts,"POST",{buyer});
        await call(409,peer,drafts,"POST",{buyer:guarantor});
        await assert.rejects(pool.query("UPDATE sales SET policy_snapshot='{}' WHERE id=$1",[sale.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE sale_items SET unit_price=1 WHERE sale_id=$1",[sale.id]),{code:"23514"});
        for (const table of ["payments","sale_installments"])
            assert.equal(await row("SELECT FROM "+table+" WHERE sale_id=$1",[sale.id]),undefined);
        const reservations=await import("../../database/migrations/064_sale_reservations.js");
        await assert.rejects(uow.execute(c=>reservations.down({sql:sql=>c.query(sql)})),/Preserve sale reservation history/);
        await assert.rejects(runner({...options,direction:"down",count:3}),/Preserve recovery history/);
        await runner({...options,direction:"up"});
        await stock("RESERVED",0);
    });
    const {saleService,createSaleService}=await import("../src/modules/sales/sale/sale.module.js");
    await t.test("Collections lock, pending and unavailable evidence",async()=>{
        const {CancelSale}=await import("../src/modules/sales/sale/application/CancelSale.js");
        const {display}=await import("../src/modules/sales/sale/domain/Sale.js");
        const delivered=display({...sale,items:[{status:"SOLD",released:false}]},
            {hasPendingReceipts:false,effectiveTotal:"0.00",effectiveDownPayment:"0.00"});
        await assert.rejects(new CancelSale().execute({},delivered,{reason:"After delivery"}),{statusCode:409});
        await assert.rejects(saleService.lockReceivable(manager,sale.id,pool),{statusCode:400});
        const txn=fn=>uow.execute(client=>fn(manager,sale.id,client));
        assert.equal((await txn(saleService.lockReceivable.bind(saleService))).outstanding,"120.00");
        const state={allocations:[],hasPendingReceipts:true,effectiveTotal:"0.00",effectiveDownPayment:"0.00"};
        const integrated=createSaleService({read:async(actor,doc,client)=>{
            assert.equal(doc.id,sale.id);
            assert.equal(client.getTransactionStatus(),"T");
            return state;
        }});
        const cancel=()=>integrated.execute(manager,"cancel",sale.id,{reason:"Test"});
        await assert.rejects(cancel(),/pending receipts/);
        await call(409,operator,url+"/deliver","POST",{});
        await assert.rejects(uow.execute(async client=>{
            await client.query("INSERT INTO payments(tenant_id,sale_id,amount,received_by,request_key) VALUES($1,$2,30,$3,gen_random_uuid())",
                [tenant,sale.id,manager.employeeId]);
            assert.equal((await saleService.lockReceivable(manager,sale.id,client)).hasPendingReceipts,true);
            const unavailable=createSaleService({read:async()=>null});
            await unavailable.syncCollectionState(manager,sale.id,client);
        }),{statusCode:503});
        await stock("RESERVED",0);
    });
    await t.test("competing cancellations release once and preserve history",async()=>{
        await call(400,manager,url+"/cancel","POST",{reason:" "});
        await call(403,operator,url+"/cancel","POST",{reason:"wrong role"});
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT reject_cancel CHECK(action<>'sale.cancelled') NOT VALID");
        try { await call(500,manager,url+"/cancel","POST",{reason:"Audit failure"}); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT reject_cancel"); }
        await stock("RESERVED",0);
        assert.equal((await call(200,manager,url)).status,"approved");
        const cancel=()=>send(manager,url+"/cancel","POST",{reason:"Customer declined"});
        const results=await Promise.all([cancel(),cancel()]);
        assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify(results));
        await stock("AVAILABLE",1);
        assert.equal((await call(200,manager,url)).cancellationReason,"Customer declined");
        await checkRoles(new Map());
        assert.equal((await row("SELECT count(*) FROM audit_logs WHERE action='sale.cancelled' AND entity_id=$1",[sale.id])).count,"1");
    });
    await t.test("operator draft, reviewed existing buyer, pending correction and zero upfront cancellation",async()=>{
        const personId=(await row("SELECT person_id FROM customers WHERE id=$1",[sale.customerId])).person_id;
        const other=await call(201,operator,drafts,"POST",{buyer:{personId}});
        const p=drafts+"/"+other.id;
        await call(200,operator,p+"/commercial","PUT",{...terms,downPayment:"0.00"});
        const approveExisting=(status,v)=>call(status,manager,p+"/approve","POST",{version:2,recoveryAgentId,reviewedVersions:{[personId]:v}});
        await approveExisting(409,2);
        const correction=await call(201,operator,"/person-corrections","POST",{personId,personVersion:1,changes:{name:"Updated"}});
        await approveExisting(409,1);
        await call(200,operator,"/person-corrections/"+correction.id+"/withdraw","POST",{version:1});
        const zero=await approveExisting(200,1);
        assert.equal(zero.awaitingDownPayment,false);
        assert.equal(zero.awaitingDelivery,true);
        await call(200,manager,"/sales/"+zero.id+"/cancel","POST",{reason:"No longer required"});
        await stock("AVAILABLE",1);
    });
    await t.test("cash and full upfront contracts retain their price and require collection before delivery",async()=>{
        for (const [mode,amount] of [["cash","110.00"],["installment","120.00"]]) {
            const saved=await call(201,manager,drafts,"POST",{});
            const root=drafts+"/"+saved.id;
            const selection=mode==="cash" ? {mode,items:[unit],version:1} : {...terms,downPayment:amount};
            await call(200,manager,root+"/commercial","PUT",selection);
            await call(409,manager,root+"/approve","POST",{version:2});
            const newBuyer=profile(mode==="cash" ? "9234567811113" : "9234567811114");
            await call(200,manager,root,"PUT",{version:2,buyer:newBuyer});
            const result=await call(200,manager,root+"/approve","POST",{version:3,...mode==="installment"?{recoveryAgentId}:{}});
            assert.equal(result.downPaymentDue,amount);
            assert.equal(result.outstanding,amount);
            assert.ok(result.awaitingDelivery && result.awaitingDownPayment);
            await call(200,manager,"/sales/"+result.id+"/cancel","POST",{reason:"Change of plans"});
            await stock("AVAILABLE",1);
        }
    });
    await t.test("owner sees both branches, staff cannot cross branches, financial and delivery flags are separate",async()=>{
        const receipt=await call(201,peer,"/purchases","POST",{
            vendor:{name:"Other branch supplier",phone:"03001234999",contactPerson:"Other",address:"City"},
            items:[{productId:product.id,quantity:1,unitCost:"100.00",units:[{serialNumber:"sale-lifecycle-peer"}]}]});
        const otherUnit=await row('SELECT id AS "inventoryUnitId",product_id AS "productId" FROM inventory_units WHERE purchase_id=$1',[receipt.id]);
        const saved=await call(201,peer,drafts,"POST",{buyer:profile("9234567811199")});
        const root=drafts+"/"+saved.id;
        await call(200,peer,root+"/commercial","PUT",{mode:"cash",items:[otherUnit],version:1});
        const approved=await call(200,peer,root+"/approve","POST",{version:2});
        const detail="/sales/"+approved.id;
        for (const actor of [manager,operator,foreign]) await call(404,actor,detail);
        assert.equal((await call(200,owner,detail)).id,approved.id);
        const results=await call(200,owner,"/sales");
        assert.ok(results.some(s=>s.id===sale.id) && results.some(s=>s.id===approved.id));
        assert.deepEqual((await call(200,owner,"/sales?branchId="+peer.branchId)).map(s=>s.id),[approved.id]);
        const preview=createSaleService({read:async()=>({hasPendingReceipts:false,allocations:[],
            effectiveTotal:approved.totalAmount,effectiveDownPayment:approved.totalAmount})});
        const paid=await preview.execute(peer,"view",approved.id);
        assert.equal(paid.settled,true);
        assert.equal(paid.awaitingDelivery,true);
        assert.equal(paid.deliveredAt,null);
        assert.equal((await call(200,peer,detail)).settled,false);
        await call(200,peer,detail+"/cancel","POST",{reason:"Fixture cancellation"});
    });
    await deliveryTests(t,{recoveryAgentId,pool,row,manager,operator,owner,profile,call,send,tenant,uow,options,createSaleService});
}
