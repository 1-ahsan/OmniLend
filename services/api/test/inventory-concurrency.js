import assert from "node:assert/strict";

async function waitForBlock(client) {
    const deadline = Date.now()+5000;
    while (Date.now()<deadline) {
        const result = await client.query(`SELECT FROM pg_stat_activity
            WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))`);
        if (result.rowCount) return;
        await new Promise(resolve => setTimeout(resolve,10));
    }
    assert.fail("Expected a competing transaction waiting for a row lock");
}

export async function concurrency(t,{ pool,receive,batch,unit,tenant,second,product,api,owner,inventoryService,actor }) {
    await t.test("concurrent same-product receipts and competing identifiers", async () => {
        await Promise.all(["second","third"].map(s => receive(batch(unit(s)))));
        const imei = "000000000000013";
        for (const pair of [[unit("four"),unit(" FOUR ")],[unit("five",[imei]),unit("six",[imei])]]) {
            const results = await Promise.allSettled(pair.map(u => receive(batch(u))));
            assert.equal(results.filter(r => r.status === "fulfilled").length,1);
            assert.equal(results.find(r => r.status === "rejected").reason.statusCode,409);
        }
        const page = await api(owner,"/units?limit=2&page=2&status=AVAILABLE");
        assert.equal(page.data.length,2);
        assert.equal(page.pagination.total,5);
    });

    await t.test("branch lifecycle serializes with receipts and preserves history", async () => {
        const client = await pool.connect();
        try {
            for (const change of ["status='inactive'","deleted_at=now()"]) {
                await client.query("BEGIN");
                await client.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                await client.query("UPDATE branches SET "+change+" WHERE id=$1",[second]);
                const pending = assert.rejects(receive(batch(unit("blocked"))),{ statusCode:409 });
                await waitForBlock(client);
                await client.query("COMMIT");
                await pending;
                assert.equal((await api(owner,"?branchId="+second)).data[0].availableQuantity,5);
                await client.query("UPDATE branches SET status='active',deleted_at=NULL WHERE id=$1",[second]);
            }
            await client.query("BEGIN");
            await client.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            await client.query("SELECT id FROM branches WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenant,second]);
            await client.query("SELECT id FROM purchases WHERE tenant_id=$1 FOR SHARE",[tenant]);
            await inventoryService.receiveUnits(actor,batch(unit("temporary")),client);
            const compatible = await pool.connect();
            try {
                await compatible.query("SELECT id FROM purchases WHERE tenant_id=$1 FOR SHARE NOWAIT",[tenant]);
                await compatible.query("SELECT id FROM branches WHERE tenant_id=$1 FOR SHARE NOWAIT",[tenant]);
            } finally {
                compatible.release();
            }
            const deletion = assert.rejects(pool.query("DELETE FROM products WHERE id=$1",[product.id]),e => ["23001","23503"].includes(e.code) && e.constraint.includes("product"));
            await waitForBlock(client);
            await client.query("ROLLBACK");
            await deletion;
        } finally {
            await client.query("ROLLBACK");
            client.release();
        }
    });
}
