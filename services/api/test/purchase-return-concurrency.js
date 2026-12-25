import assert from "node:assert/strict";
import {waitForBlock} from "./purchase-concurrency.js";

export async function returnConcurrency(t,{api,pool,row,tenant,branch,body,manager,operator,owner,old,create,path,
    request,submit,decide,pay,payments}) {
    await t.test("duplicate claims and competing manager decisions serialize",async()=>{
        const p=await create("ret-race",manager),data=request(p,"ret-race");
        const post=()=>api(operator,path,"POST",data,null);
        assert.deepEqual((await Promise.all([post(),post()])).sort(),[201,409]);
        const [r]=(await api(manager,path+"?purchaseId="+p.id)).data;
        const actions=await Promise.all(["approve","approve","reject"].map(a=>decide(r,a,null)));
        assert.deepEqual(actions.sort(),[200,409,409]);
        const approved=(await api(manager,path+"/"+r.id)).data.status==="approved";
        assert.equal((await row("SELECT count(*)::int n FROM vendor_ledger_entries WHERE purchase_return_id=$1",[r.id])).n,Number(approved));
    });

    await t.test("parallel partial approvals release one shared payment without losing versions",async()=>{
        const input=body("ret-one");
        input.items[0].units.push({serialNumber:"ret-two"});
        input.items[0].quantity=2;
        const p=(await api(manager,"","POST",input,201)).data;
        const payment=await pay(p,"0.20");
        const returns=await Promise.all(["ret-one","ret-two"].map(s=>submit(request(p,s))));
        const results=await Promise.all(returns.map(r=>decide(r)));
        assert.deepEqual(results.map(x=>x.data.reconciliation.releasedAdvance),["0.10","0.10"]);
        const current=(await api(manager,payments+"/"+payment.id)).data;
        assert.equal(current.version,payment.version+2);
        assert.equal(current.availableAdvance,"0.20");
        assert.equal(current.allocations.length,0);
        assert.equal((await api(owner,"/"+p.id)).data.effectiveObligation,"0.00");
    });

    await t.test("branch deactivation or deletion winning tenant lock prevents return submission",async()=>{
        const p=await create("ret-closed",manager);
        const client=await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                const employees=await client.query(`UPDATE employees SET employment_status='inactive' WHERE tenant_id=$1
                    AND branch_id=$2 AND employment_status='active' RETURNING id`,[tenant,branch]);
                await client.query("UPDATE branches SET "+change+" WHERE tenant_id=$1 AND id=$2",[tenant,branch]);
                const attempt=api(operator,path,"POST",request(p,"ret-closed"),null);
                await waitForBlock(client);
                await client.query("COMMIT");
                const status=await attempt;
                await client.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[branch]);
                await client.query("UPDATE employees SET employment_status='active' WHERE id=ANY($1::uuid[])",[employees.rows.map(e=>e.id)]);
                for (const account of [operator,manager]) {
                    account.token_version=(await row("SELECT token_version FROM users WHERE id=$1",[account.id])).token_version;
                }
                assert.ok([403,409].includes(status));
                assert.equal((await api(owner,path+"?purchaseId="+p.id)).pagination.total,0);
            }
        } finally { await client.query("ROLLBACK"); client.release(); }
    });

    await t.test("payment approval, correction and allocation compete with full returns",async()=>{
        for (const action of ["approve","corrections","allocations"]) {
            const name="ret-"+action,p=await create(name,manager);
            const allocations=[{purchaseId:p.id,amount:"0.10"}];
            const payment=action==="corrections"?await pay(p,"0.10"):
                (await api(action==="approve"?operator:manager,payments,"POST",{vendorId:old.id,amount:"0.10",
                    paymentMethod:"cash",allocations:action==="approve"?allocations:[]},201)).data;
            const r=await submit(request(p,name));
            const [result,response]=await Promise.all([api(manager,payments+"/"+payment.id+"/"+action,"POST",
                {version:payment.version,...(action==="corrections"?{reason:"bank",amount:"0.11"}:action==="allocations"?{allocations}:{})},null),
                decide(r)]);
            assert.ok([200,409].includes(result));
            assert.equal(response.data.reconciliation.newObligation,"0.00");
            assert.equal((await row("SELECT outstanding FROM vendor_purchase_balances WHERE id=$1",[p.id])).outstanding,"0.00");
            if(action==="approve" && result===409) await api(manager,payments+"/"+payment.id+"/reject","POST",{version:payment.version,reason:"returned"});
        }
    });

    await t.test("simulated sale and transfer SQL contend with real PostgreSQL return locks",async()=>{
        for(const status of ["SOLD","IN_TRANSIT"]) {
            const p=await create("ret-"+status,manager),r=await submit(request(p,"ret-"+status));
            const client=await pool.connect(),id=r.units[0].inventoryUnitId;
            try {
                await client.query("BEGIN");
                await client.query("SELECT FROM inventory_units WHERE id=$1 FOR UPDATE",[id]);
                const approval=decide(r);
                await waitForBlock(client);
                await assert.rejects(client.query("UPDATE inventory_units SET status=$2 WHERE id=$1",[id,status]),{code:"23514"});
                await client.query("ROLLBACK");
                await approval;
                await assert.rejects(pool.query("UPDATE inventory_units SET status=$2 WHERE id=$1",[id,status]),{code:"23514"});
            } finally { await client.query("ROLLBACK"); client.release(); }
        }
    });

    await t.test("branch lifecycle requests wait on the tenant and reject unresolved obligations",async()=>{
        const p=await create("ret-lifecycle",manager),r=await submit(request(p,"ret-lifecycle"));
        const client=await pool.connect();
        try {
            for (const deletion of [false,true]) {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                const change=api(owner,"/../branch/"+branch+(deletion?"":"/inactive"),deletion?"DELETE":"PATCH",undefined,409);
                await waitForBlock(client);
                await client.query("COMMIT");
                await change;
            }
            await decide(r);
        } finally { await client.query("ROLLBACK"); client.release(); }
    });
}
