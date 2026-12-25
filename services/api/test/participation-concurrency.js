import assert from "node:assert/strict";
import { waitForBlock } from "./purchase-concurrency.js";

export async function participationRaces(t,ctx) {
    const {pool,row,manager,peer,tenant,owner,foreign,profile,limits,policy,drafts,send,call,create,
        discard,publish,current,closureManager,approveFixture,first} = ctx;
    const post = (actor,buyer,guarantors=[]) => () => send(actor,drafts,"POST",{buyer,guarantors});
    const replace = (p,data) => () => send(owner,policy+"/"+p.id,"PUT",data);
    // Queue independent HTTP transactions behind a third connection. Observe every waiter
    // in PostgreSQL before releasing the gate, including waiters behind another waiter.
    async function race(operations,prepare=async()=>{},release="COMMIT") {
        const gate = await pool.connect();
        const pending = [];
        try {
            await gate.query("BEGIN");
            await gate.query("SELECT FROM tenants WHERE id=$1 FOR UPDATE",[tenant]);
            await prepare(gate);
            for (const operation of operations) {
                pending.push(operation());
                await waitForBlock(gate);
                const deadline = Date.now()+5000;
                while (true) {
                    const blocked = await gate.query(`SELECT DISTINCT pid FROM pg_locks
                        WHERE NOT granted AND cardinality(pg_blocking_pids(pid))>0`);
                    if (blocked.rowCount>=pending.length) break;
                    assert.ok(Date.now()<deadline,"Every competing transaction must wait");
                    await new Promise(resolve=>setTimeout(resolve,10));
                }
            }
            const {rows:[{boundary}]} = await gate.query("SELECT clock_timestamp()::text AS boundary");
            await gate.query(release);
            return {results:await Promise.all(pending),boundary};
        } finally {
            await gate.query("ROLLBACK");
            gate.release();
            await Promise.allSettled(pending);
        }
    }
    await t.test("blocked publications use lock-time clock, stale replacements lose and waiting drafts see latest policy",async()=>{
        const previous = await current();
        const a = profile(10);
        const {results:[winner,loser,draft],boundary} = await race([
            replace(previous,limits(0)),replace(previous,limits()),post(manager,a)
        ]);
        assert.equal(winner.status,200);
        assert.equal(loser.code,"STALE_PARTICIPATION_POLICY");
        assert.equal(draft.code,"PARTICIPATION_LIMIT_EXCEEDED");
        assert.ok((await row("SELECT $1::timestamptz >= $2::timestamptz AS valid",[winner.data.effectiveFrom,boundary])).valid);
        assert.equal((await current()).id,winner.data.id);
    });
    await t.test("cross-branch buyer, combined roles, replacements and independent tenants",async()=>{
        await publish(limits(1,1,1));
        const a = profile(11), b = profile(12);
        const {results:[one,two]} = await race([post(manager,a),post(peer,a)]);
        assert.equal(one.status,201);
        assert.equal(two.category,"customer");
        const edited = await create(manager,b);
        const {results:[removed,updated,denied]} = await race([
            ()=>send(manager,drafts+"/"+one.data.id,"DELETE",{version:1}),
            ()=>send(manager,drafts+"/"+edited.id,"PUT",{version:1,buyer:a}),
            post(peer,b,[a])
        ]);
        assert.equal(removed.status,204);
        assert.equal(updated.status,200);
        assert.equal(denied.category,"combined");
        await discard(manager,updated.data);
        const {results:[buyer,guarantor]} = await race([post(peer,a),post(manager,b,[a])],async()=>{
            const elsewhere = await create(foreign,a);
            await discard(foreign,elsewhere);
        });
        assert.equal(buyer.status,201);
        assert.equal(guarantor.category,"combined");
        const {results:[discarded,acquired]} = await race([
            ()=>send(peer,drafts+"/"+buyer.data.id,"DELETE",{version:1}),post(manager,a)
        ]);
        assert.equal(discarded.status,204);
        assert.equal(acquired.status,201);
        await discard(manager,acquired.data);
    });
    await t.test("provisional rows share capacity with permanent lookups and rollback restores the source",async()=>{
        const a = profile(15);
        const provisional = await create(manager,a);
        const person = await approveFixture(manager,a);
        const existing = {personId:person.personId};
        const {results:[blocked]} = await race([post(peer,existing)],client=>client.query(
            "DELETE FROM sale_drafts WHERE tenant_id=$1 AND id=$2",[tenant,provisional.id]),"ROLLBACK");
        assert.equal(blocked.category,"customer");
        assert.equal((await row("SELECT person_id FROM sale_draft_participants WHERE draft_id=$1",[provisional.id])).person_id,null);
        const {results:[changed,rejected]} = await race([
            ()=>send(manager,drafts+"/"+provisional.id,"PUT",{version:1,buyer:existing}),post(peer,a)
        ]);
        assert.equal(changed.status,200);
        assert.equal(rejected.category,"customer");
        await discard(manager,changed.data);
    });
    await t.test("branch closure races, atomic cleanup, inactive participation and isolated release",async subtest =>{
        const actor = closureManager;
        const branch = actor.branchId;
        const path = "/branch/"+branch;
        const a = profile(20);
        const mine = await create(actor,a);
        const more = await create(actor,profile(21),[{personId:first.personId}]);
        const distant = await create(peer,profile(22));
        const other = await create(foreign,a);
        const counter = async () => (await row("SELECT last_number FROM sale_draft_counters WHERE tenant_id=$1",[tenant])).last_number;
        const before = await counter();
        const snapshot = async () => Promise.all(["sale_drafts","sale_draft_participants","sale_draft_audit","sale_draft_requests"]
            .map(async table => (await pool.query(`SELECT * FROM ${table} WHERE ${table==="sale_drafts"?"id":"draft_id"}
                = ANY($1::uuid[]) ORDER BY 1,2,3`,[[mine.id,more.id]])).rows));
        const saved = await snapshot();
        await subtest.test("failed Sales cleanup rolls back branch deletion and draft cascades", async () => {
            await pool.query(`
                CREATE FUNCTION fail_draft_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN RAISE EXCEPTION 'draft cleanup failure'; END $$;
                CREATE TRIGGER fail_draft_cleanup AFTER DELETE ON sale_drafts
                    FOR EACH ROW EXECUTE FUNCTION fail_draft_cleanup()`);
            try {
                await call(500, owner, path, "DELETE");
                assert.deepEqual(await snapshot(), saved);
                assert.equal((await row("SELECT deleted_at FROM branches WHERE id=$1", [branch])).deleted_at, null);
            } finally {
                await pool.query("DROP TRIGGER fail_draft_cleanup ON sale_drafts; DROP FUNCTION fail_draft_cleanup()");
            }
        });
        const permanent = async () => Promise.all(["persons","customers","guarantors"].map(async table =>
            (await pool.query("SELECT * FROM "+table+" ORDER BY id")).rows));
        const identities = await permanent();
        const suspend = client => client.query("UPDATE employees SET employment_status='inactive' WHERE id=$1",[actor.employeeId]);
        await call(403,owner,drafts+"/"+mine.id,"DELETE",{version:1});
        await call(409,owner,path,"DELETE");
        assert.deepEqual(await snapshot(),saved);
        const {results:[closed,edit]} = await race([
            ()=>send(owner,path+"/inactive","PATCH"),()=>send(actor,drafts+"/"+mine.id,"PUT",{version:1,buyer:a})
        ],suspend);
        assert.equal(closed.status,200);
        assert.equal(edit.status,403);
        assert.deepEqual(await snapshot(),saved);
        await call(409,peer,drafts,"POST",{buyer:a});
        await call(200,owner,path+"/active","PATCH");
        await pool.query("UPDATE employees SET employment_status='active' WHERE id=$1",[actor.employeeId]);
        actor.token_version = (await row("SELECT token_version FROM users WHERE id=$1",[actor.id])).token_version;
        const restored = await call(200,actor,drafts+"/"+mine.id);
        assert.equal(restored.version,1);
        const restoredState = await snapshot();
        await pool.query("ALTER TABLE audit_logs ADD CONSTRAINT fail_branch CHECK(action<>'branch.deleted') NOT VALID");
        try {
            const {results:[failed,stillBlocked]} = await race([()=>send(owner,path,"DELETE"),post(peer,a)],suspend);
            assert.equal(failed.status,500);
            assert.equal(stillBlocked.status,409);
            assert.deepEqual(await snapshot(),restoredState);
        } finally { await pool.query("ALTER TABLE audit_logs DROP CONSTRAINT fail_branch"); }
        await pool.query("UPDATE employees SET employment_status='active' WHERE id=$1",[actor.employeeId]);
        actor.token_version = (await row("SELECT token_version FROM users WHERE id=$1",[actor.id])).token_version;
        const {results:[deleted,refused,released]} = await race([
            ()=>send(owner,path,"DELETE"),post(actor,profile(23)),post(peer,a)
        ],suspend);
        assert.equal(deleted.status,200);
        assert.equal(refused.status,403);
        assert.equal(released.status,201);
        assert.deepEqual(await snapshot(),[[],[],[],[]]);
        assert.equal(Number(await counter()),Number(before)+1);
        assert.deepEqual(await permanent(),identities);
        assert.equal((await row("SELECT metadata FROM audit_logs WHERE entity_id=$1 AND action='branch.deleted'",[branch])).metadata.discardedDrafts,2);
        await call(200,peer,drafts+"/"+distant.id);
        await call(200,foreign,drafts+"/"+other.id);
        await discard(peer,distant);
        await discard(peer,released.data);
        await discard(foreign,other);
    });
}
