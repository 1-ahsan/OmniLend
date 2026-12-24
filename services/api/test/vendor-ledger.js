import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { waitForBlock } from "./purchase-concurrency.js";
import { up } from "../../database/migrations/040_vendor_ledger_reconciliation.js";

export async function ledgerTests(t,{api,row,pool,tenant,branch,second,manager,operator,owner,outsider,
    secondManager,old,create,legacy,product,auto}) {
    const vendorId=old.id;
    const path="/../vendor-payments";
    const vendor="/../vendors/"+vendorId+"/";
    const input=(amount,allocations=[])=>({vendorId,amount,paymentMethod:"cash",allocations});
    const item=(p,amount)=>({purchaseId:p.id,amount});
    const pay=async (body,actor=manager,key)=> (await api(actor,path,"POST",body,201,key)).data;
    const act=(actor,p,action,body,status=200)=>api(actor,path+"/"+p.id+"/"+action,"POST",{version:p.version,...body},status);
    const count=async id=>(await row("SELECT count(*)::int n FROM vendor_ledger_entries WHERE vendor_payment_id=$1",[id])).n;
    const race=async (...requests)=>assert.deepEqual((await Promise.all(requests)).sort(),[200,409]);

    await t.test("cutover stops on ambiguous rows and backfills verified receipts exactly once",async()=>{
        const client=await pool.connect();
        const reconcile=()=>up({sql:sql=>client.query(sql)});
        try {
            await client.query("BEGIN");
            await client.query("SAVEPOINT original");
            await client.query(`INSERT INTO vendor_payments(tenant_id,vendor_id,branch_id,received_by,amount,status)
                VALUES($1,$2,$3,$4,1,'legacy')`,[tenant,vendorId,branch,legacy.manager]);
            await assert.rejects(reconcile(),/historical vendor payments/);
            await client.query("ROLLBACK TO original");
            const {rows:[p]}=await client.query(`INSERT INTO purchases(tenant_id,branch_id,vendor_id,operator_id,status,total_amount)
                VALUES($1,$2,$3,$4,'received',5) RETURNING id`,[tenant,branch,vendorId,legacy.operator]);
            await client.query("SAVEPOINT incomplete");
            await assert.rejects(reconcile(),/ambiguous purchase/);
            await client.query("ROLLBACK TO incomplete");
            await client.query("UPDATE purchases SET received_at=now() WHERE id=$1",[p.id]);
            await client.query(`WITH line AS (INSERT INTO purchase_items(tenant_id,purchase_id,product_id,quantity,unit_cost)
                VALUES($1,$2,$3,1,5) RETURNING id)
                INSERT INTO inventory_units(tenant_id,branch_id,product_id,source_type,origin_branch_id,purchase_id,
                    purchase_item_id,purchased_quantity,line_position,created_by)
                SELECT $1,$4,$3,'PURCHASE',$4,$2,id,1,1,$5 FROM line`,[tenant,p.id,product.id,branch,manager.id]);
            await client.query(`INSERT INTO inventory_unit_identifiers(tenant_id,inventory_unit_id,identifier_type,identifier_value)
                SELECT tenant_id,id,'SERIAL','cutover-fixture' FROM inventory_units WHERE purchase_id=$1`,[p.id]);
            await reconcile();
            await reconcile();
            await client.query("SET CONSTRAINTS ALL IMMEDIATE");
            const result=await client.query("SELECT credit,created_by FROM vendor_ledger_entries WHERE purchase_id=$1",[p.id]);
            assert.deepEqual(result.rows,[{credit:"5.00",created_by:null}]);
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });

    await t.test("receipt waits for reconciliation and posts only once",async()=>{
        const client=await pool.connect();
        try {
            await client.query("BEGIN");
            await up({sql:sql=>client.query(sql)});
            const request=create("during-reconciliation",manager);
            await waitForBlock(client);
            await client.query("COMMIT");
            const p=await request;
            assert.deepEqual(await row("SELECT count(*)::int n,sum(credit) total FROM vendor_ledger_entries WHERE purchase_id=$1",[p.id]),
                {n:1,total:"0.10"});
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });

    await t.test("operator submission, rejection, edit, resubmission, split approval and compensating corrections",async()=>{
        const a=await create("ledger-a",manager), b=await create("ledger-b",manager);
        const body=input("0.25",[item(a,"0.10"),item(b,"0.03")]);
        const pending=await pay(body,operator);
        const badge=async()=> (await api(manager,path+"?actionable=true&limit=1")).pagination.total;
        assert.equal(await badge(),1);
        assert.equal(await count(pending.id),0);
        await api(operator,vendor+"ledger","GET",undefined,403);
        await api(operator,vendor+"balance","GET",undefined,403);
        assert.ok((await api(operator,vendor+"outstanding-purchases")).data.some(r=>r.id===a.id));
        await api(outsider,vendor+"ledger","GET",undefined,404);
        await api(secondManager,path+"/"+pending.id,"GET",undefined,404);
        await api(manager,vendor+"ledger?branchId="+second,"GET",undefined,403);
        await act(operator,pending,"approve",{},403);
        const rejected=(await act(manager,pending,"reject",{reason:"Verify"})).data;
        assert.equal(await badge(),0);
        assert.equal(await count(rejected.id),0);
        const edited=(await api(operator,path+"/"+pending.id,"PATCH",{version:2,reason:"Checked",notes:"Verified"})).data;
        assert.ok(await row("SELECT FROM notifications WHERE entity_id=$1 AND recipient_user_id=$2 AND type='vendor_payment.updated'",[pending.id,owner.id]));
        const submitted=(await act(operator,edited,"submit")).data;
        assert.equal(await badge(),1);
        const approved=(await act(manager,submitted,"approve")).data;
        assert.equal(await badge(),0);
        assert.equal(approved.availableAdvance,"0.12");
        assert.equal(approved.allocatedAmount,"0.13");
        const applied=(await act(manager,approved,"allocations",{allocations:[item(b,"0.07")]})).data;
        assert.equal(applied.availableAdvance,"0.05");
        assert.equal(await count(pending.id),1);
        await act(manager,applied,"allocations",{allocations:[item(b,"0.01")]},409);
        await act(owner,applied,"corrections",{reason:"Too small",amount:"0.19"},409);
        const corrected=(await act(owner,applied,"corrections",{reason:"Bank receipt",amount:"0.21",
            allocations:[item(a,"0.10"),item(b,"0.09")]})).data;
        assert.equal(corrected.availableAdvance,"0.02");
        assert.equal(await count(pending.id),3);
        await assert.rejects(pool.query("UPDATE vendor_payments SET amount=3,version=version+1 WHERE id=$1",[pending.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE vendor_payments SET reference_number='changed',version=version+1 WHERE id=$1",[pending.id]),{code:"23514"});
        await assert.rejects(pool.query(`INSERT INTO vendor_ledger_entries(tenant_id,vendor_id,branch_id,vendor_payment_id,
            source_version,entry_type,debit,transaction_date,description)
            SELECT tenant_id,vendor_id,branch_id,id,version+1,'payment_approved',amount,now(),'duplicate'
            FROM vendor_payments WHERE id=$1`,[pending.id]),{code:"23505"});
        await assert.rejects(pool.query(`INSERT INTO vendor_ledger_entries(tenant_id,vendor_id,branch_id,vendor_payment_id,
            source_version,entry_type,credit,transaction_date,description,reversal_of)
            SELECT tenant_id,vendor_id,branch_id,vendor_payment_id,source_version+1,'payment_reversal',credit,now(),'duplicate',reversal_of
            FROM vendor_ledger_entries WHERE vendor_payment_id=$1 AND entry_type='payment_reversal'`,[pending.id]),{code:"23505"});
        await assert.rejects(pool.query(`INSERT INTO vendor_payment_allocations(tenant_id,vendor_id,branch_id,
            vendor_payment_id,purchase_id,amount,payment_version)
            SELECT tenant_id,vendor_id,branch_id,id,$2,1,version+1 FROM vendor_payments WHERE id=$1`,[pending.id,b.id]),{code:"23514"});
        assert.equal((await api(owner,path+"/"+pending.id+"/corrections")).pagination.total,1);
        assert.equal((await api(manager,path+"/"+pending.id+"/allocations")).pagination.total,8);
        assert.equal((await row("SELECT metadata FROM notifications WHERE entity_id=$1 AND type='vendor_payment.corrected'",[pending.id])).metadata.important,true);
        await assert.rejects(pool.query("DELETE FROM vendor_ledger_entries WHERE vendor_payment_id=$1",[pending.id]),{code:"23514"});
        await assert.rejects(pool.query("UPDATE vendor_ledger_entries SET debit=1 WHERE vendor_payment_id=$1",[pending.id]),{code:"23514"});
        const balance=(await api(owner,vendor+"balance")).data;
        assert.equal(balance.totalPayments,"0.31");
        const statement=await api(owner,vendor+"ledger?limit=1");
        assert.equal(statement.data[0].runningBalance,balance.netPayable);
        const empty=await api(owner,vendor+"ledger?page=100&limit=1");
        assert.equal(empty.pagination.total,statement.pagination.total);
        assert.deepEqual(empty.data,[]);
        assert.ok((await api(manager,vendor+"advances")).data.some(r=>r.id===pending.id));
        await api(operator,path+"/"+pending.id+"/corrections","GET",undefined,403);
        await api(operator,path+"?status=approved");
    });

    await t.test("invalid scope, exact amounts, idempotency and scoped bank references",async()=>{
        const p=await create("ledger-scope",manager);
        for (const amount of ["1.001","0.00",0.1,"-1","1e5"]) await api(manager,path,"POST",input(amount),400);
        await api(manager,path,"POST",input("1",[item(p,"0.05"),item(p,"0.05")]),400);
        await api(manager,path,"POST",input("1",[item(auto,"0.10")]),409);
        await api(secondManager,path,"POST",input("1",[item(p,"0.10")]),409);
        const key=randomUUID(), bank={...input("0.15"),paymentMethod:"bank_transfer",reference:"Bank-1"};
        const [a,b]=await Promise.all([pay(bank,manager,key),pay(bank,manager,key)]);
        assert.equal(a.id,b.id);
        assert.equal(await count(a.id),1);
        await api(operator,path+"/"+a.id,"GET",undefined,404);
        await api(manager,path,"POST",input("0.16"),409,key);
        await api(manager,path,"POST",{...bank,reference:" BANK-1 "},409);
        await pay(bank,secondManager);
        assert.equal((await api(owner,vendor+"balance")).data.branches.length,2);
        assert.equal((await api(manager,vendor+"balance")).data.branches.length,1);
    });

    await t.test("new vendors start at zero and concurrent branches reconcile independently",async()=>{
        const supplier=(await api(owner,"/../vendors","POST",{name:"Ledger",phone:"03001333333",contactPerson:"Supplier",address:"City"},201)).data;
        const url="/../vendors/"+supplier.id+"/balance";
        const opening=(await api(owner,url)).data;
        assert.equal(opening.netPayable,"0.00");
        assert.deepEqual(opening.branches,[]);
        const [a,b]=await Promise.all([pay({...input("1.01"),vendorId:supplier.id}),pay({...input("2.02"),vendorId:supplier.id},secondManager)]);
        assert.notEqual(a.referenceNumber,b.referenceNumber);
        const balance=(await api(owner,url)).data;
        assert.equal(balance.netPayable,"-3.03");
        assert.equal(balance.availableAdvance,"3.03");
        assert.equal((await api(manager,url)).data.netPayable,"-1.01");
        assert.equal((await api(secondManager,url)).data.netPayable,"-2.02");
    });

    await t.test("financial approval and correction failures roll back every participating table",async()=>{
        const p=await create("ledger-fault",manager);
        const pending=await pay(input("0.10",[item(p,"0.10")]),operator);
        const snapshot=()=>row(`SELECT (SELECT count(*) FROM audit_logs) audits,(SELECT count(*) FROM notifications) notices,
            (SELECT count(*) FROM vendor_ledger_entries) postings,(SELECT count(*) FROM vendor_payment_allocations) allocations,
            (SELECT count(*) FROM vendor_payment_corrections) corrections,(SELECT to_jsonb(v) FROM vendor_payments v WHERE id=$1) payment`,[pending.id]);
        for (const [action,tables] of [["approve",["vendor_ledger_entries","vendor_payment_allocations","audit_logs","notifications"]],
            ["corrections",["vendor_payment_corrections","notifications"]]]) {
            const current=(await api(manager,path+"/"+pending.id)).data;
            const before=await snapshot();
            for (const table of tables) {
                await pool.query("ALTER TABLE "+table+" ADD CONSTRAINT test_failure CHECK(false) NOT VALID");
                try {
                    await act(manager,current,action,action==="approve"?{}:{amount:"0.12",reason:"Bank"},409);
                    assert.deepEqual(await snapshot(),before);
                } finally { await pool.query("ALTER TABLE "+table+" DROP CONSTRAINT test_failure"); }
            }
            if (action==="approve") await act(manager,current,action);
        }
    });

    await t.test("competing approval, edit, correction and allocation serialize",async()=>{
        const p=await create("ledger-compete",manager);
        const body=input("0.10",[item(p,"0.10")]);
        const [a,b]=await Promise.all([pay(body,operator),pay(body,operator)]);
        const approve=p=>act(manager,p,"approve",{},null);
        await race(approve(a),approve(b));
        const pending=await pay(input("1"),operator);
        await race(approve(pending),approve(pending));
        const edit=await pay(input("1"),operator);
        await race(approve(edit),api(operator,path+"/"+edit.id,"PATCH",{reason:"Edit",version:1,notes:"new"},null));
        const reject=await pay(input("1"),operator);
        await race(approve(reject),act(manager,reject,"reject",{reason:"Reject"},null));
        const advance=await pay(input("0.10"));
        const assign=async (payment,serial)=>act(manager,payment,"allocations",{allocations:[item(await create(serial,manager),"0.10")]},null);
        await race(assign(advance,"ledger-1"),assign(advance,"ledger-2"));
        const next=await pay(input("0.10"));
        const correct=p=>act(owner,p,"corrections",{amount:"0.11",reason:"Bank"},null);
        await race(correct(next),assign(next,"ledger-3"));
        const another=await pay(input("0.10"));
        await race(correct(another),correct(another));
        const purchase=await create("ledger-correct",manager);
        const payment=await pay(input("0.10",[item(purchase,"0.10")]),operator);
        await race(approve(payment),api(owner,"/"+purchase.id+"/corrections","POST",{version:1,reason:"Cost",
            items:[{purchaseItemId:purchase.items[0].id,unitCost:"0.09"}]},null));
    });

    await t.test("pending payment blocks deactivation and deletion, branch lifecycle and vendor locks win races",async()=>{
        const p=await create("ledger-inactive",manager);
        const pending=await pay(input("0.10"),operator);
        const branchPath="/../branch/"+branch;
        assert.match((await api(owner,branchPath+"/inactive","PATCH",undefined,409)).message,/pending vendor payments/);
        await api(owner,branchPath,"DELETE",undefined,409);
        const client=await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                await client.query("UPDATE employees SET employment_status='inactive' WHERE branch_id=$1 AND employment_status='active'",[branch]);
                await client.query("UPDATE branches SET "+change+" WHERE id=$1",[branch]);
                const request=act(manager,pending,"approve",{},null);
                await waitForBlock(client);
                await client.query("COMMIT");
                assert.ok([403,409].includes(await request));
                await client.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[branch]);
                await client.query("UPDATE employees SET employment_status='active' WHERE id=ANY($1::uuid[])",[Object.values(legacy)]);
                for (const account of [operator,manager]) {
                    account.token_version=(await row("SELECT token_version FROM users WHERE id=$1",[account.id])).token_version;
                }
            }
            await client.query("BEGIN");
            await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            await client.query("UPDATE vendors SET is_active=false WHERE id=$1",[vendorId]);
            const attempt=api(manager,path,"POST",input("0.10"),null);
            await waitForBlock(client);
            await client.query("COMMIT");
            assert.equal(await attempt,409);
            await act(manager,pending,"approve",{},409);
            await pay(input("0.10",[item(p,"0.10")]));
        } finally {
            await client.query("ROLLBACK");
            await client.query("UPDATE vendors SET is_active=true WHERE id=$1",[vendorId]);
            client.release();
        }
        for (const payment of (await api(manager,path+"?status=pending_approval")).data) {
            await act(manager,payment,"reject",{reason:"Resolve test submission"});
        }
    });
}
