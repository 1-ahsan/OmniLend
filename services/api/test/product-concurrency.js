import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

// Queue both HTTP transactions behind a held product lock before releasing them in order.
async function compete(pool, id, first, second) {
    const client = await pool.connect();
    const pending = [];
    try {
        await client.query("BEGIN");
        await client.query("SELECT id FROM products WHERE id=$1 FOR UPDATE", [id]);
        for (const start of [first, second]) {
            pending.push(start());
            const deadline = Date.now() + 8000;
            while (true) {
                const { rowCount } = await client.query(`SELECT pid FROM pg_stat_activity
                    WHERE datname=current_database() AND wait_event_type='Lock'
                    AND (query ILIKE '%products%' OR query ILIKE '%tenants%') AND pid<>pg_backend_pid()`);
                if (rowCount >= pending.length) break;
                assert.ok(Date.now() < deadline, "Expected product lock contention");
                await delay(15);
                await client.query("SELECT pg_stat_clear_snapshot()");
            }
        }
    } finally {
        await client.query("ROLLBACK");
        client.release();
    }
    return Promise.all(pending);
}

export async function productConcurrency(t, { pool, create, plan, purchase, api, owner, path }) {
    await t.test("partial updates merge after locking", async () => {
        const { id } = await create("Merge");
        const update = body => api(owner, path(id), "PUT", body, null);
        const results = await compete(pool, id, () => update({ isActive:false }), () => update({ model:"B" }));
        assert.deepEqual(results.map(r => r.status), [200,200]);
        const { data } = await api(owner, path(id));
        assert.equal(data.isActive, false);
        assert.equal(data.model, "B");
    });

    for (const dependent of [purchase, plan]) {
        for (const method of ["PUT","DELETE"]) {
            for (const parentFirst of [true,false]) {
                await t.test(`${method} racing ${dependent.name}, product first: ${parentFirst}`, async () => {
                    const { id } = await create("Race");
                    const change = () => api(owner, path(id), method,
                        method === "PUT" ? { isActive:false } : undefined, null);
                    const link = () => dependent(id);
                    const results = await compete(pool, id, ...(parentFirst ? [change,link] : [link,change]));
                    const [parent, child] = parentFirst ? results : results.reverse();
                    assert.equal(parent.status, 200, parent.message);
                    const removed = method === "DELETE" && parentFirst;
                    if (method === "DELETE") assert.equal(parent.outcome, removed ? "deleted" : "deactivated");
                    assert.equal(child.status, parentFirst ? (removed && dependent === plan ? 404 : 409) : 201, child.message);
                    if (removed) await api(owner, path(id), "GET", undefined, 404);
                    else assert.equal((await api(owner, path(id))).data.isActive, false);
                });
            }
        }
    }
}

