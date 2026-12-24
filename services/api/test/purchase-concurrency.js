import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function waitForBlock(client) {
    const deadline=Date.now()+5000;
    while (Date.now()<deadline) {
        const result=await client.query("SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))");
        if (result.rowCount) return;
        await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.fail("Competing transaction did not block");
}

export async function concurrency(t,{pool,tenant,branch,api,manager,operator,owner,create,body,row,old,product}) {
    const post=(path,data)=>api(manager,path,"POST",data,null);
    const compete=async (...operations)=>assert.deepEqual((await Promise.all(operations)).sort(),[200,409]);

    await t.test("concurrent submissions serialize references, retries and reservations",async()=>{
        const key=randomUUID();
        const retry=()=>api(operator,"","POST",body("retry"),201,key);
        const [a,b,c]=await Promise.all([retry(),retry(),create("distinct")]);
        assert.equal(a.data.id,b.data.id);
        assert.notEqual(a.data.referenceNumber,c.referenceNumber);
        await api(operator,"","POST",body("other"),409,key);
        for (const imei of [false,true]) {
            const requests=["left","right"].map(name=>{
                const data=body(imei ? name : "competing");
                if (imei) data.items[0].units[0].imeis=["000000000000001"];
                return api(operator,"","POST",data,null);
            });
            assert.deepEqual((await Promise.all(requests)).sort(),[201,409]);
        }
    });

    await t.test("approval races with another approval, rejection and edit",async()=>{
        for (const action of ["approve","reject","edit"]) {
            const p=await create("race-"+action);
            const path="/"+p.id;
            const second=action==="edit" ? api(operator,path,"PATCH",{version:1,reason:"Edit",notes:"test"},null)
                :post(path+"/"+action,action==="approve"?{version:1}:{version:1,reason:"Reject"});
            await compete(post(path+"/approve",{version:1}),second);
            const result=(await api(manager,path)).data;
            assert.equal(result.version,2);
            const count=await row("SELECT count(*)::int n FROM inventory_units WHERE purchase_id=$1",[p.id]);
            assert.equal(count.n,result.status==="received"?1:0);
            if (action==="approve") {
                assert.equal(count.n,1);
                const correct=notes=>post(path+"/corrections",{version:2,reason:"Correction",notes});
                await compete(correct("A"),correct("B"));
            }
        }
    });

    await t.test("deactivation and deletion both see pending reservations under tenant lock",async()=>{
        const client=await pool.connect();
        try {
            for (const deletion of [false,true]) {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                await client.query("SELECT FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,branch]);
                const request=api(owner,"/../branch/"+branch+(deletion?"":"/inactive"),deletion?"DELETE":"PATCH",undefined,409);
                await waitForBlock(client);
                await client.query("COMMIT");
                assert.match((await request).message,/pending purchases/);
            }
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });

    await t.test("approval waits for vendor deactivation and protects referenced products",async()=>{
        const p=await create("vendor-race");
        const client=await pool.connect();
        try {
            await client.query("BEGIN");
            await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            await client.query("UPDATE vendors SET is_active=false WHERE tenant_id=$1 AND id=$2",[tenant,old.id]);
            const request=post("/"+p.id+"/approve",{version:1});
            await waitForBlock(client);
            await client.query("COMMIT");
            assert.equal(await request,409);
            await client.query("UPDATE vendors SET is_active=true WHERE tenant_id=$1 AND id=$2",[tenant,old.id]);
            await client.query("BEGIN");
            await client.query("SELECT FROM products WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,product.id]);
            const deletion=assert.rejects(pool.query("DELETE FROM products WHERE tenant_id=$1 AND id=$2",[tenant,product.id]),
                error=>["23503","23001"].includes(error.code));
            await waitForBlock(client);
            await client.query("COMMIT");
            await deletion;
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
}
