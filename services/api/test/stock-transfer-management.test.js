import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {waitForBlock} from "./purchase-concurrency.js";

// Reuse the purchase suite's private PostgreSQL cluster and authenticated HTTP fixture.
export async function transferTests(t,ctx) {
    const {api,row,pool,tenant,branch,second,manager,operator,owner,outsider,secondManager,body,product,create}=ctx;
    const base="/../stock-transfers";
    const request=(quantity=1,sourceBranchId=branch)=>({sourceBranchId,items:[{productId:product.id,quantity}]});
    const start=async(q=1)=> (await api(secondManager,base,"POST",request(q),201)).data;
    const post=(actor,d,action,data={},status=200,key)=>api(actor,base+"/"+d.id+"/"+action,"POST",
        {version:d.version,...data},status,key);
    const select=(doc,ids)=>({items:[{transferItemId:doc.items[0].id,unitIds:ids}]});
    const find=async (d,q)=>(await api(manager,base+"/"+d.id+"/eligible-units?q="+q)).data;
    const stock=async b=>Number((await row("SELECT quantity FROM branch_inventory WHERE branch_id=$1 AND product_id=$2",[b,product.id]))?.quantity??0);
    const unit=id=>row("SELECT * FROM inventory_units WHERE id=$1",[id]);
    const financial=async()=>Promise.all(["purchase_items","vendor_ledger_entries","vendor_payment_allocations","vendor_payments"]
        .map(table=>row("SELECT jsonb_agg(to_jsonb(x) ORDER BY id) state FROM "+table+" x")));

    await t.test("transfer scope, idempotency, competing reservations, cancellation and exact receipt",async()=>{
        const input=body("st-one"),imei="333333333333333";
        input.items[0].units[0].imeis=[imei];
        const purchase=(await api(manager,"","POST",input,201)).data;
        const before=await stock(branch),dest=await stock(second),money=await financial();
        await api(operator,base,"POST",request(),403);
        await api(owner,base,"POST",request(),403);
        await api(manager,base,"POST",request(),400);
        await api(secondManager,base,"POST",request(1,randomUUID()),404);
        assert.ok((await api(secondManager,base+"/source-branches")).data.some(b=>b.id===branch));
        const key=randomUUID();
        const send=()=>api(secondManager,base,"POST",request(),201,key);
        const [a,b]=await Promise.all([send(),send()]);
        assert.equal(a.data.id,b.data.id);
        await api(secondManager,base,"POST",request(2),409,key);
        const d=a.data,other=await start();
        await api(ctx.unrelated,base+"/"+d.id,"GET",undefined,404);
        await api(outsider,base+"/"+d.id,"GET",undefined,404);
        await api(secondManager,base+"/"+d.id+"/eligible-units","GET",undefined,403);
        assert.equal((await api(owner,base+"?status=pending_approval")).pagination.total,2);
        assert.equal((await api(ctx.unrelated,base)).pagination.total,0);
        const [selected]=await find(d,imei),id=selected.id,original=await unit(id);
        await post(secondManager,d,"approve",select(d,[id]),403);
        await post(manager,d,"approve",select(d,[randomUUID()]),409);
        await post(manager,d,"approve",{version:0,...select(d,[id])},409);
        await post(manager,d,"approve",select(d,[id,id]),409);
        const race=await Promise.all([d,other].map(x=>post(manager,x,"approve",select(x,[id]),null)));
        assert.deepEqual([...race].sort(),[200,409]);
        const [winner,loser]=race[0]===200?[d,other]:[other,d];
        assert.equal(await stock(branch),before-1);
        await api(operator,"/../purchase-returns","POST",{purchaseId:purchase.id,reason:"return",units:[{serialNumber:"st-one"}]},409);
        await post(manager,loser,"reject",{reason:"Unavailable"});
        await post(secondManager,{...winner,version:2},"cancel",{reason:"Changed demand"});
        assert.equal(await stock(branch),before);
        const fresh=await start();
        const approved=(await post(manager,fresh,"approve",select(fresh,[id]))).data;
        const dispatched=(await post(manager,approved,"dispatch")).data;
        assert.equal(await stock(branch),before-1);
        assert.equal((await unit(id)).status,"IN_TRANSIT");
        await post(manager,dispatched,"cancel",{reason:"Too late"},409);
        await post(manager,dispatched,"receive",{units:[]},403);
        const bad=(await post(secondManager,dispatched,"receive",{units:[{serialNumber:"st-one"}]})).data;
        assert.equal(bad.status,"discrepancy");
        assert.equal(await stock(second),dest);
        await post(owner,bad,"resolve",{verified:true,reason:"Mismatch",attemptId:bad.receipt.attemptId,units:[]},409);
        const receive=()=>post(secondManager,bad,"receive",{units:[{serialNumber:"st-one",imeis:[imei]}]},null);
        assert.deepEqual((await Promise.all([receive(),receive()])).sort(),[200,409]);
        assert.equal(await stock(second),dest+1);
        const final=await unit(id);
        assert.deepEqual(final,{...original,branch_id:second,updated_at:final.updated_at});
        assert.deepEqual(await financial(),money);
        assert.equal((await api(owner,base+"/"+fresh.id+"/history")).pagination.total,5);
        assert.equal((await api(owner,base+"/"+fresh.id+"/receipt-attempts")).pagination.total,2);
        assert.equal((await api(operator,"/../inventory/movements?q="+imei+"&movementType=TRANSFER_RECEIVED&branchId="+branch)).pagination.total,1);
        await assert.rejects(pool.query("UPDATE stock_transfers SET transfer_number='X' WHERE id=$1",[fresh.id]));
        await assert.rejects(pool.query(`INSERT INTO inventory_unit_identifiers(tenant_id,inventory_unit_id,identifier_type,identifier_value)
            VALUES($1,$2,'IMEI','333333333333334')`,[tenant,id]),{code:"23514"});
        await assert.rejects(pool.query("DELETE FROM stock_transfer_events WHERE stock_transfer_id=$1",[fresh.id]));
    });

    await t.test("owner resolution uses latest immutable inspection and rolls back notifications and stock together",async()=>{
        const input=body("st-mixed-a");
        input.items[0].quantity=3;
        input.items[0].units.push({serialNumber:"st-mixed-b"},{serialNumber:"st-mixed-c"});
        await api(manager,"","POST",input,201);
        const d=await start(3),units=(await find(d,"st-mixed")).sort((a,b)=>a.serialNumber.localeCompare(b.serialNumber));
        const money=await financial(),before=await stock(second);
        const approved=(await post(manager,d,"approve",select(d,units.map(u=>u.id)))).data;
        const dispatched=(await post(manager,approved,"dispatch")).data;
        const observations={units:[{serialNumber:"st-mixed-a"},{serialNumber:"st-mixed-b",damaged:true}]};
        const unknown=(await post(secondManager,dispatched,"receive",{units:[{serialNumber:"unknown"}]})).data;
        assert.deepEqual(unknown.receipt.unexpected,["unknown"]);
        await post(secondManager,unknown,"receive",{units:[{serialNumber:"ABC"},{serialNumber:"ABC"}]},400);
        const issue=(await post(secondManager,unknown,"receive",observations)).data;
        const latest=(await post(secondManager,issue,"receive",observations)).data;
        const resolution={reason:"Verified inspection report",verified:true,attemptId:latest.receipt.attemptId,
            units:units.map((u,i)=>({inventoryUnitId:u.id,evidence:"Report line "+i,disposition:["AVAILABLE","DAMAGED","LOST"][i]}))};
        await post(manager,latest,"resolve",resolution,403);
        await post(owner,latest,"resolve",{...resolution,attemptId:issue.receipt.attemptId},409);
        await post(owner,latest,"resolve",{...resolution,units:resolution.units.slice(1)},409);
        await post(owner,latest,"resolve",{...resolution,reason:" "},400);
        await post(owner,latest,"resolve",{...resolution,units:resolution.units.map(u=>({...u,disposition:"AVAILABLE"}))},409);
        assert.ok(await row("SELECT FROM notifications WHERE entity_id=$1 AND recipient_user_id=$2 AND metadata->>'important'='true' AND type='stock_transfer.discrepancy_reported'",[d.id,owner.id]));
        for (const id of [branch,second]) {
            await api(owner,"/../branch/"+id+"/inactive","PATCH",undefined,409);
            await api(owner,"/../branch/"+id,"DELETE",undefined,409);
        }
        const key=randomUUID();
        await pool.query("ALTER TABLE notifications ADD CONSTRAINT transfer_failure CHECK(type<>'stock_transfer.resolved')");
        try {
            await post(owner,latest,"resolve",resolution,409,key);
            assert.equal(await stock(second),before);
            for (const u of units) assert.equal((await unit(u.id)).status,"IN_TRANSIT");
            assert.equal(await row("SELECT FROM audit_logs WHERE entity_id=$1 AND action='stock_transfer.resolved'",[d.id]),undefined);
        } finally { await pool.query("ALTER TABLE notifications DROP CONSTRAINT transfer_failure"); }
        for (let i=0;i<2;i++) assert.equal((await post(owner,latest,"resolve",resolution,200,key)).data.status,"resolved");
        for (const [i,u] of units.entries()) {
            const current=await unit(u.id);
            assert.equal(current.status,resolution.units[i].disposition);
            assert.equal(current.branch_id,i===2?branch:second);
        }
        assert.equal(await stock(second),before+1);
        assert.deepEqual(await financial(),money);
        assert.match((await api(owner,"/../branch/"+second,"DELETE",undefined,409)).message,/physical inventory/);
    });

    await t.test("reassigned requester cannot approve, audit failure reverses reservation, dispatch competes with cancellation",async()=>{
        await create("st-reassign",manager);
        const d=await start(),[u]=await find(d,"st-reassign"),selection=select(d,[u.id]);
        const move=async id=>{
            await pool.query("UPDATE employees SET branch_id=$1 WHERE id=(SELECT employee_id FROM users WHERE id=$2)",[id,secondManager.id]);
            secondManager.token_version=(await row("SELECT token_version FROM users WHERE id=$1",[secondManager.id])).token_version;
        };
        await move(branch);
        try {
            const badge=await api(secondManager,base+"?actionable=true&q="+encodeURIComponent(d.transferNumber));
            assert.equal(badge.pagination.total,0);
            const result=await post(secondManager,d,"approve",selection,403);
            assert.match(result.message,/Requester/);
        } finally { await move(second); }
        const before=await stock(branch);
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_transfer CHECK(action<>'stock_transfer.approved') NOT VALID");
        try {
            await post(manager,d,"approve",selection,409);
            assert.equal(await stock(branch),before);
            assert.equal((await unit(u.id)).status,"AVAILABLE");
            assert.equal(await row("SELECT FROM stock_transfer_units WHERE stock_transfer_id=$1",[d.id]),undefined);
            assert.equal(await row("SELECT FROM inventory_movements WHERE reference_id=$1",[d.id]),undefined);
        } finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_transfer"); }
        const approved=(await post(manager,d,"approve",selection)).data;
        const race=await Promise.all([post(manager,approved,"dispatch",{},null),
            post(secondManager,approved,"cancel",{reason:"Recalled"},null)]);
        assert.deepEqual([...race].sort(),[200,409]);
        const state=(await api(owner,base+"/"+d.id)).data;
        if (state.status==="in_transit") await post(secondManager,state,"receive",{units:[{serialNumber:"st-reassign"}]});
        else assert.equal(state.status,"cancelled");
    });

    await t.test("transfer back restores return eligibility without replacing the unit",async()=>{
        const d=(await api(manager,base,"POST",request(1,second),201)).data;
        const [u]=(await api(secondManager,base+"/"+d.id+"/eligible-units?q=st-one")).data;
        const approved=(await post(secondManager,d,"approve",select(d,[u.id]))).data;
        const dispatched=(await post(secondManager,approved,"dispatch")).data;
        const observed={units:[{serialNumber:u.serialNumber,imeis:u.imeis}]};
        const key=randomUUID();
        const confirm=()=>post(manager,dispatched,"receive",observed,200,key);
        const [a,b]=await Promise.all([confirm(),confirm()]);
        assert.deepEqual(a,b);
        const result=(await api(manager,"/../inventory/units/"+u.id)).data;
        assert.equal(result.returnable,true);
        assert.equal(result.originBranchId,branch);
        assert.equal((await row("SELECT count(*)::int n FROM inventory_movements WHERE inventory_unit_id=$1 AND movement_type='TRANSFER_RECEIVED'",[u.id])).n,2);
    });

    await t.test("destination lifecycle requests wait for transfer lock and see open requests",async()=>{
        const d=await start(),c=await pool.connect();
        try {
            for (const deletion of [false,true]) {
                await c.query("BEGIN");
                await c.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                await c.query("SELECT FROM branches WHERE tenant_id=$1 AND id IN ($2,$3) ORDER BY id FOR SHARE",[tenant,branch,second]);
                const attempt=api(owner,"/../branch/"+second+(deletion?"":"/inactive"),deletion?"DELETE":"PATCH",undefined,409);
                await waitForBlock(c);
                await c.query("COMMIT");
                assert.match((await attempt).message,/open stock transfers/);
            }
        } finally { await c.query("ROLLBACK"); c.release(); }
        await post(secondManager,d,"cancel",{reason:"Test completed"});
    });

    await t.test("return claim and approval serialize, branch lifecycle winning lock blocks new request",async()=>{
        const p=await create("st-race",manager),d=await start(),[u]=await find(d,"st-race");
        const race=await Promise.all([post(manager,d,"approve",select(d,[u.id]),null),
            api(operator,"/../purchase-returns","POST",{purchaseId:p.id,reason:"Return",units:[{serialNumber:"st-race"}]},null)]);
        assert.ok([[200,409],[409,201]].some(r=>r.join()===race.join()));
        const c=await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await c.query("BEGIN");
                await c.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                await c.query("UPDATE branches SET "+change+" WHERE id=$1",[ctx.third]);
                const attempt=api(secondManager,base,"POST",request(1,ctx.third),null);
                await waitForBlock(c);
                await c.query("COMMIT");
                assert.equal(await attempt,409);
                await c.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[ctx.third]);
            }
        } finally { await c.query("ROLLBACK"); c.release(); }
    });
    await t.test("transfer directory filters, badge counts and access",async()=>{
        const list=(actor,query="",status=200)=>api(actor,base+"?"+query,"GET",undefined,status);
        const extra=await row(`INSERT INTO products(tenant_id,name,company,model)
            VALUES($1,'Phone %_','Example','Search') RETURNING id`,[tenant]);
        const before=(await list(manager,"direction=outgoing&status=pending_approval")).pagination.total;
        const doc=(await api(secondManager,base,"POST",{sourceBranchId:branch,
            items:[...request().items,{productId:extra.id,quantity:1}]},201)).data;
        await start();
        const badge="actionable=true&limit=1";
        const total=before+2,ids=new Set();
        for (let page=1;page<=total;page++) {
            const result=await list(manager,page===1?badge:badge+"&page="+page);
            assert.deepEqual(result.pagination,{page,limit:1,total,totalPages:total});
            assert.equal(result.data.length,1);
            ids.add(result.data[0].id);
        }
        assert.equal(ids.size,total);
        assert.ok(ids.has(doc.id));
        const ref="q="+encodeURIComponent(doc.transferNumber.toLowerCase());
        for (const [actor,query] of [[manager,"direction=incoming"],[secondManager,"direction=outgoing"],
            [secondManager,badge],[ctx.unrelated,"direction=all"],[outsider,""],[manager,badge+"&direction=incoming"],
            [manager,badge+"&status=approved"]]) {
            const result=await list(actor,ref+"&"+query);
            assert.equal(result.pagination.total,0);
            assert.deepEqual(result.data,[]);
        }
        for (const [actor,query] of [[manager,"direction=outgoing"],[secondManager,"direction=incoming"],
            [owner,"direction=all&actionable=false"],[manager,badge]]) {
            assert.equal((await list(actor,ref+"&"+query)).pagination.total,1);
        }
        const combined="direction=incoming&status=pending_approval&q=";
        for (const term of ["pHoNe","sTOck"]) {
            const result=await list(secondManager,combined+term);
            assert.equal(result.pagination.total,total);
            assert.equal(result.data.filter(x=>x.id===doc.id).length,1);
        }
        assert.equal((await list(secondManager,combined+"%25_")).pagination.total,1);
        for (const query of ["direction=other","actionable=1","q=a&q=b","direction=all&direction=incoming"])
            await list(manager,query,400);
        await list(owner,badge,403);
        await list(owner,"direction=incoming",403);
        await list(operator,badge,403);
        const permission=await row(`DELETE FROM role_permissions rp USING roles r,permissions p
            WHERE rp.role_id=r.id AND rp.permission_id=p.id AND r.name='MANAGER'
            AND p.code='stock_transfer:approve' RETURNING rp.*`);
        try {
            await list(manager,ref);
            await list(manager,badge,403);
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)",
                [permission.role_id,permission.permission_id]);
        }
        // Branch lifecycle constraints require moving the active employee first.
        const moveReceiver=id=>pool.query("UPDATE employees SET branch_id=$1 WHERE id=(SELECT employee_id FROM users WHERE id=$2)",
            [id,secondManager.id]);
        await moveReceiver(ctx.third);
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await pool.query("UPDATE branches SET "+change+" WHERE id=$1",[second]);
                try {
                    assert.equal((await list(manager,badge+"&"+ref)).pagination.total,0);
                    assert.equal((await list(manager,ref)).pagination.total,1);
                } finally {
                    await pool.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[second]);
                }
            }
        } finally { await moveReceiver(second); }
    });
}
