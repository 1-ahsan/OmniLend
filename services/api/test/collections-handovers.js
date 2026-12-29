import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { identityToken } from "./identity-token.js";
import { waitForBlock } from "./purchase-concurrency.js";

export async function handoverTests(t,context,payments) {
    const {pool,tenantId,branchId,operator,peer,manager,owner,otherManager,otherOwner,sale}=context;
    const {default:app}=await import("../src/app.js");
    const {handoverService:service,receiptService}=await import("../src/modules/collections/collections.module.js");
    const server=app.listen(0,"127.0.0.1");
    await once(server,"listening");
    t.after(()=>server.close());
    const base="/api/cash-handovers";
    async function call(status,actor,path="",body,key) {
        const headers={"Content-Type":"application/json"};
        if (actor) headers.Authorization="Bearer "+identityToken({...actor,purpose:"access"});
        if (key) headers["Idempotency-Key"]=key;
        const response=await fetch("http://127.0.0.1:"+server.address().port+(path.startsWith("/api/") ? path : base+path),{
            method:body===undefined ? "GET" : "POST",headers,body:JSON.stringify(body)
        });
        const result=await response.json();
        assert.equal(response.status,status,path+" "+JSON.stringify(result));
        assert.equal(response.headers.get("cache-control"),"no-store");
        return result.data;
    }
    const managerId=manager.employeeId;
    async function refreshManager() {
        manager.token_version=(await pool.query("SELECT token_version FROM users WHERE id=$1",[manager.id])).rows[0].token_version;
    }
    const initiate=(amount,requestKey=randomUUID(),actor=peer)=>service.initiate(actor,{amount,managerId,requestKey});
    const balance=()=>service.balances(peer);
    const audit=async id=>(await pool.query("SELECT action,actor_user_id,metadata FROM audit_logs WHERE entity_id=$1 ORDER BY action",[id])).rows;
    const original=await balance();
    assert.equal(original.custody,"8500.01");
    await t.test("partial reservation, scope, replay and audited cancellation without a reason",async()=>{
        const body={amount:"2500.01",managerId}, key=randomUUID();
        await call(401,null);
        await call(403,manager,"",body,key);
        await call(400,peer,"",body);
        await call(400,peer,"",{...body,amount:"0"},key);
        await call(400,peer,"",{...body,amount:"1.001"},key);
        await call(404,peer,"",{...body,managerId:otherManager.employeeId},key);
        const row=await call(201,peer,"",body,key);
        assert.equal((await call(201,peer,"",body,key)).id,row.id);
        await call(409,peer,"",{...body,amount:"1"},key);
        assert.deepEqual(await call(200,peer,"/balances"),{...original,reserved:"2500.01",available:"6000.00"});
        assert.equal((await call(200,manager,"/balances?operatorId="+peer.employeeId)).available,"6000.00");
        assert.equal((await call(200,manager,"/balances")).custody,"0.00");
        assert.equal((await call(200,owner,"/balances?branchId="+branchId+"&operatorId="+peer.employeeId)).reserved,"2500.01");
        for (const actor of [operator,otherOwner,otherManager]) {
            await call(404,actor,"/"+row.id);
            assert.deepEqual(await call(200,actor),[]);
        }
        await call(404,otherManager,"/"+row.id+"/decide",{countedAmount:body.amount});
        await call(404,operator,"/"+row.id+"/cancel",{});
        await call(403,peer,"/"+row.id+"/decide",{countedAmount:body.amount});
        await call(404,manager,"/"+row.id+"/receipt");
        for (let n=0;n<2;n++) assert.equal((await call(200,peer,"/"+row.id+"/cancel",{})).status,"cancelled");
        await call(409,manager,"/"+row.id+"/decide",{countedAmount:body.amount});
        assert.deepEqual(await balance(),original);
        const events=await audit(row.id);
        assert.deepEqual(events.map(x=>x.action),["cash_handover.cancelled","cash_handover.pending"]);
        assert.ok(events.every(x=>x.actor_user_id===peer.id && x.metadata.important));
        assert.equal((await pool.query("SELECT FROM notifications WHERE entity_id=$1",[row.id])).rowCount,2);
    });

    await t.test("mismatches commit rejection and release without moving cash",async()=>{
        for (const amount of ["0.00","9.99","10.01"]) {
            const row=await initiate("10");
            const path="/"+row.id+"/decide";
            await call(400,manager,path,{countedAmount:"-1"});
            const rejected=await call(200,manager,path,{countedAmount:amount});
            assert.equal(rejected.status,"rejected");
            assert.equal(rejected.countedAmount,amount);
            await call(409,manager,path,{countedAmount:"10"});
            assert.deepEqual(await balance(),original);
            assert.equal((await service.balances(manager)).custody,"0.00");
        }
    });

    await t.test("competing reservations and future reversal cannot consume held cash",async()=>{
        const results=await Promise.allSettled([initiate("6000"),initiate("6000")]);
        assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
        assert.equal(results.find(x=>x.status==="rejected").reason.statusCode,409);
        assert.equal((await balance()).available,"2500.01");
        await assert.rejects(pool.query(`UPDATE payments SET status='reversed',closed_at=clock_timestamp(),
            closed_by=$1,close_reason='test' WHERE received_by=$2 AND status='confirmed'`,
            [managerId,peer.employeeId]),{constraint:"cash_available"});
        await assert.rejects(pool.query(`INSERT INTO cash_handovers(tenant_id,branch_id,operator_id,manager_id,request_key,amount)
            VALUES ($1,$2,$3,$4,$5,2500.02)`,[tenantId,branchId,peer.employeeId,managerId,randomUUID()]),
            {constraint:"cash_available"});
        await service.cancel(peer,results.find(x=>x.value).value.id);
    });

    await t.test("audit failure rolls back decisions, duplicate confirmation transfers once, receipt reads are inert",async()=>{
        const row=await initiate("123.45");
        const decide=()=>service.decide(manager,row.id,"123.45");
        const pending=await balance();
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT reject_cash CHECK(action<>'cash_handover.confirmed') NOT VALID");
        try { await assert.rejects(decide(),{constraint:"reject_cash"}); }
        finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT reject_cash"); }
        assert.deepEqual(await balance(),pending);
        assert.equal((await service.balances(manager)).custody,"0.00");
        const [a,b]=await Promise.all([decide(),decide()]);
        assert.deepEqual(a,b);
        assert.equal(a.status,"confirmed");
        assert.equal((await audit(row.id)).length,2);
        const after={...original,custody:"8376.56",available:"8376.56"};
        for (const actor of [peer,manager,owner]) {
            const receipt=await call(200,actor,"/"+row.id+"/receipt");
            assert.equal(receipt.amount,"123.45");
            assert.equal(receipt.receivedBy,managerId);
            assert.equal((await receiptService.get(actor,"cash_handover",row.id)).transactionId,row.id);
        }
        await call(404,operator,"/"+row.id+"/receipt");
        assert.deepEqual(await balance(),after);
        assert.equal((await call(200,peer,"/api/payments/balance")).amount,after.custody);
        assert.equal((await service.balances(manager)).custody,"123.45");
        assert.equal((await audit(row.id)).length,2);
        await assert.rejects(pool.query("DELETE FROM cash_handovers WHERE id=$1",[row.id]),{code:"23514"});
    });

    await t.test("cancellation versus exact confirmation has a single winner",async()=>{
        const row=await initiate("1.01");
        const results=await Promise.allSettled([service.cancel(peer,row.id),service.decide(manager,row.id,"1.01")]);
        assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
        assert.equal(results.find(x=>x.status==="rejected").reason.statusCode,409);
        const op=await balance(), mgr=await service.balances(manager);
        assert.equal(op.reserved,"0.00");
        assert.equal(BigInt(op.custody.replace(".",""))+BigInt(mgr.custody.replace(".","")),850001n);
    });

    await t.test("same Operator payment and reservation wait while a peer proceeds",async()=>{
        const p=await payments.record(peer,{saleId:await sale(),amount:"1000",requestKey:randomUUID()});
        const c=await pool.connect();
        let confirm,reserve;
        try {
            await c.query("BEGIN");
            await c.query("SELECT lock_cash_operator($1,$2)",[tenantId,peer.employeeId]);
            confirm=payments.confirm(peer,p.id);
            await waitForBlock(c);
            reserve=initiate("5");
            const different=await initiate("2",randomUUID(),operator);
            await service.cancel(operator,different.id);
            const deadline=Date.now()+5000;
            let waiting=0;
            while (Date.now()<deadline) {
                waiting=(await c.query(`SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted
                    AND pg_backend_pid()=ANY(pg_blocking_pids(pid))`)).rowCount;
                if (waiting===2) break;
                await new Promise(resolve=>setTimeout(resolve,10));
            }
            assert.equal(waiting,2);
        } finally { await c.query("ROLLBACK"); c.release(); }
        const [posted,held]=await Promise.all([confirm,reserve]);
        assert.equal(posted.status,"confirmed");
        assert.equal((await balance()).reserved,"5.00");
        await service.cancel(peer,held.id);
    });
    await t.test("Manager reassignment retains branch history and allows Operator cancellation",async()=>{
        const row=await initiate("1");
        const previous=await service.balances(manager);
        const destination=otherManager.branchId;
        const move=branch=>pool.query("UPDATE employees SET branch_id=$1 WHERE tenant_id=$2 AND id=$3",
            [branch,tenantId,managerId]);
        await move(destination);
        try {
            await call(401,manager,"/"+row.id+"/decide",{countedAmount:"1"});
            await refreshManager();
            await call(404,manager,"/"+row.id+"/decide",{countedAmount:"1"});
            const retained=await call(200,owner,"/balances?branchId="+branchId+"&managerId="+managerId);
            assert.deepEqual(retained,previous);
            assert.equal((await call(200,manager,"/balances")).custody,"0.00");
            assert.equal((await call(200,peer,"/"+row.id+"/cancel",{})).status,"cancelled");
        } finally { await move(branchId); await refreshManager(); }
    });

    await t.test("cash access waits on branch lifecycle changes and rechecks authority",async()=>{
        const client=await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query("SELECT FROM branches WHERE id=$1 FOR UPDATE",[branchId]);
            const attempt=initiate("1");
            await waitForBlock(client);
            await client.query("UPDATE employees SET employment_status='inactive' WHERE id=$1",[managerId]);
            await client.query("COMMIT");
            await assert.rejects(attempt,{statusCode:404});
        } finally {
            if (client.getTransactionStatus()!=="I") await client.query("ROLLBACK");
            client.release();
            await pool.query("UPDATE employees SET employment_status='active' WHERE id=$1",[managerId]);
            await refreshManager();
        }
    });

    await t.test("HTTP confirmation, history pagination, permission revocation and rollback guard",async()=>{
        const row=await initiate("0.01");
        const path="/"+row.id+"/decide";
        const pair=await Promise.all([call(200,manager,path,{countedAmount:0.01}),call(200,manager,path,{countedAmount:"0.01"})]);
        assert.equal(pair[0].status,"confirmed");
        assert.deepEqual(pair[0],pair[1]);
        assert.equal((await call(200,manager,"?limit=1"))[0].id,row.id);
        assert.equal((await call(200,owner,"/"+row.id)).status,"confirmed");
        await call(400,manager,"?limit=101");
        const {rows:[grant]}=await pool.query(`DELETE FROM role_permissions WHERE role_id=(SELECT id FROM roles WHERE name='MANAGER')
            AND permission_id=(SELECT id FROM permissions WHERE code='cash_handover:view') RETURNING *`);
        try {
            await call(403,manager,"/"+row.id);
            await assert.rejects(receiptService.get(manager,"cash_handover",row.id),{statusCode:403});
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",[grant.role_id,grant.permission_id]);
        }
        const migration=await import("../../database/migrations/068_cash_handovers.js");
        const client=await pool.connect();
        try {
            await client.query("BEGIN");
            await assert.rejects(migration.down({sql:sql=>client.query(sql)}),/Cannot discard handover history/);
        } finally { await client.query("ROLLBACK"); client.release(); }
    });
}
