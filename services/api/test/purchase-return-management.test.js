import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {returnConcurrency} from "./purchase-return-concurrency.js";

// Run inside purchase-management's private PostgreSQL cluster and HTTP server.
export async function returnTests(t,ctx) {
    const {api,row,pool,tenant,branch,manager,operator,owner,outsider,secondManager,old,create,body,product}=ctx;
    const path="/../purchase-returns",payments="/../vendor-payments",inventory="/../inventory";
    const request=(p,...units)=>({purchaseId:p.id,reason:"Wrong model",units:units.map(u=>typeof u==="string"?{serialNumber:u}:u)});
    const submit=async (data,actor=operator,key)=>(await api(actor,path,"POST",data,201,key)).data;
    const decide=(r,action="approve",status=200)=>api(manager,path+"/"+r.id+"/"+action,"POST",
        {version:r.version,...(action==="reject"?{reason:"Check serial"}:{})},status);
    const pay=async (p,amount)=>(await api(manager,payments,"POST",{vendorId:old.id,amount,paymentMethod:"cash",
        allocations:[{purchaseId:p.id,amount}]},201)).data;
    const stock=async()=>Number((await api(owner,inventory+"?productId="+product.id+"&branchId="+branch)).data[0].availableQuantity);

    await t.test("return selection, branch scope, claims, rejection, revision, resubmission and immutable history",async()=>{
        const input=body("return-first"),imei="353234567891023";
        input.items[0].units[0].imeis=[imei,"353234567891024"];
        input.items[0].quantity=2;
        input.items[0].units.push({serialNumber:"return-second"});
        const p=(await api(manager,"","POST",input,201)).data;
        const available=path+"/eligible-units?purchaseId="+p.id;
        await api(operator,"/"+p.id,"GET",undefined,404);
        assert.equal((await api(operator,available+"&q="+imei)).pagination.total,1);
        assert.equal((await api(secondManager,available)).pagination.total,0);
        const data=request(p,{imei});
        await api(owner,path,"POST",data,403);
        await api(secondManager,path,"POST",data,404);
        await api(operator,path,"POST",{...data,reason:" "},400);
        await api(operator,path,"POST",{...data,totalAmount:"1.00"},400);
        await api(operator,path,"POST",request(p,{imei},"return-first"),409);
        const before=await stock(),key=randomUUID();
        const r=await submit(data,operator,key);
        const badge=async()=> (await api(manager,path+"?actionable=true&limit=1")).pagination.total;
        const scoped=path+"?branchId="+branch+"&purchaseId="+p.id+"&limit=1";
        assert.equal((await api(owner,scoped)).data[0].id,r.id);
        assert.equal((await api(manager,scoped)).pagination.total,1);
        assert.equal((await api(outsider,scoped)).pagination.total,0);
        await api(secondManager,scoped,"GET",undefined,403);
        await api(owner,path+"?branchId=invalid","GET",undefined,400);
        assert.equal(await badge(),1);
        assert.equal((await api(secondManager,path+"?actionable=true&limit=1")).pagination.total,0);
        await api(operator,path+"?actionable=true","GET",undefined,403);
        assert.equal((await submit(data,operator,key)).id,r.id);
        await api(operator,path,"POST",request(p,"return-second"),409,key);
        assert.equal(await stock(),before-1);
        assert.equal((await api(operator,available)).pagination.total,1);
        const unit=inventory+"/units/"+r.units[0].inventoryUnitId;
        assert.equal((await api(manager,unit)).data.pendingReturn,true);
        assert.equal((await api(manager,inventory+"/units?status=AVAILABLE&q="+imei)).pagination.total,0);
        await api(manager,path,"POST",data,409);
        await api(manager,"/"+p.id+"/corrections","POST",{version:p.version,reason:"cost",
            items:[{purchaseItemId:p.items[0].id,unitCost:"0.15"}]},409);
        const url=path+"/"+r.id;
        await api(operator,url+"/approve","POST",{version:r.version},403);
        await api(outsider,url,"GET",undefined,404);
        await api(secondManager,url,"GET",undefined,404);
        const rejected=(await decide(r,"reject")).data;
        assert.equal(await badge(),0);
        assert.equal(await stock(),before);
        const edit=(await api(operator,url,"PATCH",{version:rejected.version,reason:"Confirmed serial"})).data;
        const again=(await api(operator,url+"/submit","POST",{version:edit.version})).data;
        assert.equal(await badge(),1);
        assert.equal(await stock(),before-1);
        const done=(await decide(again)).data;
        assert.equal(await badge(),0);
        assert.equal(await stock(),before-1);
        assert.equal(done.reconciliation.outstanding,"0.10");
        assert.equal((await api(manager,unit)).data.status,"RETURNED_TO_VENDOR");
        assert.equal((await api(manager,unit+"/movements")).pagination.total,2);
        assert.equal((await api(manager,unit+"/movements?movementType=RETURNED_TO_VENDOR")).data[0].referenceId,r.id);
        assert.equal((await api(owner,url+"/history")).pagination.total,6);
        assert.equal((await api(owner,path+"?purchaseId="+p.id)).pagination.total,1);
        await api(operator,url+"/reconciliation","GET",undefined,403);
        await decide(again,"approve",409);
        await api(manager,path,"POST",data,409);
        await assert.rejects(pool.query("UPDATE purchase_returns SET reason='changed' WHERE id=$1",[r.id]),{code:"23514"});
        await assert.rejects(pool.query(`INSERT INTO purchase_return_units(tenant_id,purchase_return_id,return_version,
            purchase_id,inventory_unit_id,purchase_item_id,product_id,unit_cost)
            SELECT tenant_id,$1,$2,purchase_id,id,purchase_item_id,product_id,0.10 FROM inventory_units
            WHERE purchase_id=$3 AND status='AVAILABLE'`,[r.id,done.version,p.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE purchase_items SET unit_cost=2 WHERE purchase_id=$1",[p.id]),{code:"23514"});
        const partial=(await api(owner,"/"+p.id)).data;
        assert.equal(partial.returnState,"PARTIALLY_RETURNED");
        assert.equal(partial.totalAmount,"0.20");
        assert.equal(partial.receivedQuantity,2);
        const auto=await submit(request(p,"return-second"),manager);
        assert.equal(auto.approvalMode,"automatic");
        assert.equal((await api(owner,"/"+p.id)).data.returnState,"FULLY_RETURNED");
        assert.equal(await stock(),before-2);
        const notices=await pool.query("SELECT type,metadata FROM notifications WHERE entity_id=$1 AND recipient_user_id=$2",[r.id,owner.id]);
        assert.equal(notices.rowCount,5);
        assert.ok(notices.rows.some(n=>n.type==="purchase_return.approved" && n.metadata.important));
    });

    await t.test("newest-first release across payments, partial replacement and inactive vendor",async()=>{
        const input=body("return-paid");
        input.items[0].quantity=2;
        input.items[0].units.push({serialNumber:"return-paid-2"});
        const p=(await api(manager,"","POST",input,201)).data;
        const first=await pay(p,"0.14"),last=await pay(p,"0.06");
        await pool.query("UPDATE vendors SET is_active=false WHERE id=$1",[old.id]);
        let result;
        try { result=await submit(request(p,"return-paid"),manager); }
        finally { await pool.query("UPDATE vendors SET is_active=true WHERE id=$1",[old.id]); }
        const rec=(await api(owner,path+"/"+result.id+"/reconciliation")).data;
        assert.equal(rec.releasedAdvance,"0.10");
        assert.deepEqual(rec.changes.map(c=>c.paymentId),[last.id,first.id]);
        assert.equal(rec.changes[1].newAmount,"0.10");
        for (const [pmt,amount] of [[first,"0.04"],[last,"0.06"]]) {
            const current=(await api(manager,payments+"/"+pmt.id)).data;
            assert.equal(current.availableAdvance,amount);
            assert.equal(current.version,pmt.version+1);
            assert.equal(current.amount,pmt.amount);
            await api(manager,payments+"/"+pmt.id+"/corrections","POST",{version:pmt.version,reason:"stale",amount:"0.21"},409);
        }
        assert.deepEqual(await row("SELECT count(*)::int n,sum(debit) debit FROM vendor_ledger_entries WHERE purchase_return_id=$1",[result.id]),
            {n:1,debit:"0.10"});
        const ledger=(await api(owner,"/../vendors/"+old.id+"/ledger?entryType=purchase_return")).data;
        assert.ok(ledger.some(l=>l.purchaseReturnId===result.id));
        const final=await submit(request(p,"return-paid-2"),manager);
        assert.equal(final.reconciliation.releasedAdvance,"0.10");
        assert.equal((await api(manager,payments+"/"+first.id)).data.availableAdvance,"0.14");
    });

    await t.test("partial return reverses only excess and preserves the other purchase allocation",async()=>{
        const input=body("split-a");
        input.items[0].quantity=2;
        input.items[0].units.push({serialNumber:"split-b"});
        const p=(await api(manager,"","POST",input,201)).data;
        const other=await create("split-other",manager);
        const payment=(await api(manager,payments,"POST",{vendorId:old.id,amount:"0.25",paymentMethod:"cash",
            allocations:[{purchaseId:p.id,amount:"0.15"},{purchaseId:other.id,amount:"0.10"}]},201)).data;
        const pending=await submit(request(p,"split-a"));
        await pool.query("ALTER TABLE vendor_payment_allocations ADD CONSTRAINT fail_replacement CHECK(reversal_of IS NOT NULL) NOT VALID");
        try { await decide(pending,"approve",409); }
        finally { await pool.query("ALTER TABLE vendor_payment_allocations DROP CONSTRAINT fail_replacement"); }
        const url=payments+"/"+payment.id;
        assert.equal((await api(manager,url)).data.version,payment.version);
        const completed=(await decide(pending)).data;
        assert.equal(completed.reconciliation.releasedAdvance,"0.05");
        const updated=(await api(manager,url)).data;
        assert.equal(updated.allocations.find(a=>a.purchaseId===other.id).amount,"0.10");
        assert.equal(updated.availableAdvance,"0.05");
        const target=await create("split-target",manager);
        const applied=(await api(manager,url+"/allocations","POST",{version:updated.version,
            allocations:[{purchaseId:target.id,amount:"0.05"}]})).data;
        assert.equal(applied.availableAdvance,"0.00");
        const history=(await api(manager,url+"/allocations")).data;
        assert.equal(history.filter(a=>a.purchaseReturnId===pending.id).length,2);
        const summary=(await api(owner,"/../vendors/"+old.id+"/balance")).data;
        assert.equal(summary.totalPurchases,summary.grossPurchases);
        assert.ok(Number(summary.totalReturns)>0);
    });

    await t.test("corrected authoritative costs, approved immutability and lost approval permission",async()=>{
        const p=await create("ret-cost",manager);
        const corrected=(await api(manager,"/"+p.id+"/corrections","POST",{version:p.version,reason:"invoice",
            items:[{purchaseItemId:p.items[0].id,unitCost:"1.23"}]})).data;
        const data=request(p,"ret-cost");
        const grant=await row(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
            AND permission_id=(SELECT id FROM permissions WHERE code='purchase_return:approve') RETURNING role_id,permission_id`);
        try {
            await api(manager,path+"?actionable=true","GET",undefined,403);
            await api(manager,path,"POST",data,403);
            await api(operator,path,"POST",data,409);
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",[grant.role_id,grant.permission_id]);
        }
        const approved=await submit(data,manager);
        assert.equal(approved.totalAmount,"1.23");
        assert.equal(approved.reconciliation.releasedAdvance,"0.00");
        await api(manager,"/"+p.id+"/corrections","POST",{version:corrected.version,reason:"invoice",
            items:[{purchaseItemId:p.items[0].id,unitCost:"1.24"}]},409);
        await assert.rejects(pool.query("DELETE FROM purchase_return_unit_claims WHERE purchase_return_id=$1",[approved.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE purchase_return_events SET event_type='changed' WHERE purchase_return_id=$1",[approved.id]),{code:"23514"});
        await assert.rejects(pool.query("DELETE FROM inventory_movements WHERE reference_id=$1",[approved.id]),{code:"23514"});
    });

    await t.test("mandatory return writes roll back inventory, allocations, versions and history",async()=>{
        const p=await create("return-fault",manager),payment=await pay(p,"0.10");
        const data=request(p,"return-fault");
        const before=await stock();
        await pool.query("ALTER TABLE branch_inventory ADD CONSTRAINT fail_claim CHECK(false) NOT VALID");
        try { await api(operator,path,"POST",data,409); }
        finally { await pool.query("ALTER TABLE branch_inventory DROP CONSTRAINT fail_claim"); }
        assert.equal(await stock(),before);
        const r=await submit(data);
        const snapshot=()=>row(`SELECT (SELECT count(*) FROM audit_logs) logs,(SELECT count(*) FROM notifications) notices,
            (SELECT count(*) FROM purchase_return_events) events,(SELECT count(*) FROM inventory_movements) movements,
            (SELECT count(*) FROM vendor_payment_allocations) allocations,(SELECT count(*) FROM vendor_ledger_entries) ledger,
            (SELECT to_jsonb(v) FROM vendor_payments v WHERE id=$1) payment,(SELECT status FROM inventory_units WHERE id=$2) unit,
            (SELECT to_jsonb(r) FROM purchase_returns r WHERE id=$3) doc,(SELECT count(*) FROM purchase_return_unit_claims) claims`,
            [payment.id,r.units[0].inventoryUnitId,r.id]);
        const original=await snapshot();
        for(const table of ["inventory_units","inventory_movements","vendor_payment_allocations","vendor_ledger_entries",
            "purchase_return_events","audit_logs","notifications"]) {
            await pool.query("ALTER TABLE "+table+" ADD CONSTRAINT fail_return CHECK(false) NOT VALID");
            try {
                await decide(r,"approve",409);
                assert.deepEqual(await snapshot(),original);
                assert.equal(await stock(),before-1);
            } finally { await pool.query("ALTER TABLE "+table+" DROP CONSTRAINT fail_return"); }
        }
        await decide(r);
    });
    await returnConcurrency(t,{...ctx,path,request,submit,decide,pay,payments});
}
