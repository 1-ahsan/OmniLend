import assert from "node:assert/strict";
import { waitForBlock } from "./purchase-concurrency.js";

export async function branchCorrectionTests(t,ctx) {
    const {pool,row,tenant,manager,operators,operator,owner,api,first} = ctx;
    const branch = manager.branchId;
    const root = "/person-corrections";
    const [author] = operators;
    const records = (await pool.query("SELECT id,version FROM persons WHERE tenant_id=$1 ORDER BY id",[tenant])).rows;
    const [a,b] = records.filter(r=>r.id!==first.personId);
    const main = records.find(r=>r.id===first.personId);
    const submit = async (actor,p) => (await api(actor,root,"POST",{
        personId:p.id,personVersion:p.version,changes:{name:"Branch proposal"}
    },201)).data;
    const checkState = async (r,expected,cause) => {
        const result = await row(`SELECT status,version,resolved_by,resolved_at,
            EXISTS (SELECT FROM person_correction_payloads WHERE request_id=$1) AS payload
            FROM person_correction_requests WHERE id=$1`,[r.id]);
        assert.equal(result.status,expected);
        assert.equal(result.payload,expected==="pending");
        assert.equal(result.version,expected==="pending" ? 1 : 2);
        const logs = (await pool.query("SELECT * FROM audit_logs WHERE action='person.correction_auto_withdrawn' AND entity_id=$1",[r.id])).rows;
        assert.equal(logs.length,cause ? 1 : 0);
        if (cause) {
            assert.equal(result.resolved_by,owner.id);
            assert.ok(result.resolved_at);
            assert.equal(logs[0].actor_user_id,owner.id);
            assert.equal(logs[0].metadata.cause,cause);
            assert.ok(!JSON.stringify(logs).includes("Branch proposal"));
            assert.equal((await api(owner,"/persons/"+r.personId+"/correction-status")).data.saleApprovalEligible,true);
        }
    };
    const url = "/branch/"+branch;
    const employees = async (db,id) => (await db.query(`UPDATE employees SET employment_status='inactive'
        WHERE tenant_id=$1 AND branch_id=$2 AND employment_status='active' RETURNING id`,[tenant,id])).rows;
    const restore = async rows => {
        await api(owner,url+"/active","PATCH");
        await pool.query("UPDATE employees SET employment_status='active' WHERE id=ANY($1::uuid[])",[rows.map(e=>e.id)]);
        for (const actor of [manager,...operators])
            actor.token_version = (await row("SELECT token_version FROM users WHERE id=$1",[actor.id])).token_version;
    };
    const before = (await pool.query("SELECT * FROM persons ORDER BY id")).rows;
    const distant = await submit(operator,main);
    await t.test("branch rejection, cleanup failure and audit failure preserve requests and branch",async () => {
        const requests = [await submit(author,a),await submit(author,b)];
        const close = code => api(owner,url+"/inactive","PATCH",{reason:"Test closure"},code);
        await close(409);
        for (const r of requests) await checkState(r,"pending");
        const rows = await employees(pool,branch);
        await pool.query(`CREATE FUNCTION fail_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'Injected failure'; END $$;
            CREATE TRIGGER test_cleanup BEFORE DELETE ON person_correction_payloads
            FOR EACH ROW EXECUTE FUNCTION fail_cleanup()`);
        try {
            await close(500);
        } finally {
            await pool.query("DROP TRIGGER test_cleanup ON person_correction_payloads; DROP FUNCTION fail_cleanup()");
        }
        for (const r of requests) await checkState(r,"pending");
        for (const event of ["person.correction_auto_withdrawn","branch.deactivated"]) {
            await pool.query(`ALTER TABLE audit_logs ADD CONSTRAINT fail_close CHECK(action<>'${event}') NOT VALID`);
            try {
                await close(500);
            } finally {
                await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_close");
            }
            for (const r of requests) await checkState(r,"pending");
            assert.equal((await row("SELECT status FROM branches WHERE id=$1",[branch])).status,"active");
        }
        await close(200);
        for (const r of requests) await checkState(r,"withdrawn","deactivated");
        await checkState(distant,"pending");
        await restore(rows);
        for (const r of requests) await checkState(r,"withdrawn","deactivated");
    });

    for (const action of ["approve","withdraw"]) {
        await t.test("automatic branch withdrawal wins against concurrent "+action,async () => {
            const r = await submit(author,a);
            const path = root+"/"+r.id;
            await api(manager,path);
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                await client.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
                const rows = await employees(client,branch);
                const closing = api(owner,url+"/inactive","PATCH",{reason:"Race"});
                await waitForBlock(client);
                // Both actors authenticate before the status changes become visible.
                const competing = api(action==="approve"?manager:author,path+"/"+action,"POST",{version:1},403);
                const deadline = Date.now()+5000;
                for (;;) {
                    const waiting = await client.query(`SELECT DISTINCT pid FROM pg_locks
                        WHERE NOT granted AND cardinality(pg_blocking_pids(pid))>0`);
                    if (waiting.rowCount>=2) break;
                    assert.ok(Date.now()<deadline,"Both competing transactions must block");
                    await new Promise(resolve=>setTimeout(resolve,10));
                }
                await client.query("COMMIT");
                await Promise.all([closing,competing]);
                await checkState(r,"withdrawn","deactivated");
                await restore(rows);
            } finally {
                await client.query("ROLLBACK");
                client.release();
            }
        });
    }
    await t.test("soft deletion withdraws only its own pending proposals and retains canonical profiles",async () => {
        await employees(pool,distant.branchId);
        const path = "/branch/"+distant.branchId;
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_delete CHECK(action<>'branch.deleted') NOT VALID");
        try {
            await api(owner,path,"DELETE",{reason:"Test delete"},500);
        } finally {
            await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_delete");
        }
        await checkState(distant,"pending");
        assert.equal((await row("SELECT deleted_at FROM branches WHERE id=$1",[distant.branchId])).deleted_at,null);
        await api(owner,path,"DELETE",{reason:"Test delete"});
        await checkState(distant,"withdrawn","deleted");
        assert.ok((await row("SELECT deleted_at FROM branches WHERE id=$1",[distant.branchId])).deleted_at);
        assert.deepEqual((await pool.query("SELECT * FROM persons ORDER BY id")).rows,before);
    });
}
