import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

// Use the existing private employee-account fixture and real authentication middleware.
export async function transactionalAuthorization(t, { pool, login, owner, manager, operator, other, second, branch }) {
    const { authenticate } = await import("../src/system-foundations/authentication/index.js");
    const { authorizationService: auth } = await import("../src/system-foundations/authorization/index.js");
    const work = new PostgresUnitOfWork(pool);
    const permission = "product:create";
    async function authenticated(token) {
        const req = { headers: { authorization: "Bearer " + token } };
        await authenticate(req, { status: () => assert.fail("Expected valid session") }, () => {});
        assert.ok(req.user.exp > Date.now() / 1000);
        return req.user;
    }
    const refresh = async () => authenticated((await login()).accessToken);
    const admin = await authenticated(owner);
    const peer = await authenticated(operator);
    const original = await refresh();
    assert.equal(original.employeeId, manager.id);
    const guard = (actor, client) => auth.authorizeWrite(actor, permission, client);
    const protect = actor => work.execute(client => guard(actor, client));
    const unauthorized = { statusCode: 401, message: "Invalid or expired access token." };
    const forbidden = { statusCode: 403, message: "You don't have permission" };
    const invalidate = "UPDATE users SET token_version=token_version+1 WHERE id=$1";
    const revoke = `DELETE FROM role_permissions WHERE role_id=(SELECT role_id FROM users WHERE id=$1)
        AND permission_id=(SELECT id FROM permissions WHERE code=$2) RETURNING *`;

    async function waitForBlock(blocker, waiter) {
        for (let i = 0; i < 200; i++) {
            const result = await pool.query("SELECT $1::int = ANY(pg_blocking_pids($2)) AS waiting",
                [blocker.processID, waiter.processID]);
            if (result.rows[0].waiting) return;
            await delay(10);
        }
        assert.fail("No transaction lock contention observed");
    }

    await t.test("write guard requires a live transaction and original authenticated tenant scope", async () => {
        await assert.rejects(guard(original, pool), /active transaction/);
        const idle = await pool.connect();
        try { await assert.rejects(guard(original, idle), /active transaction/); }
        finally { idle.release(); }
        for (const actor of [original, admin, peer]) assert.equal(await protect(actor), true);
        for (const change of [{ tenantId: other }, { branchId: second }, { employeeId: peer.employeeId },
            { role: "OWNER" }, { accountType: "tenant_owner" }, { mustChangePassword: true },
            { token_version: undefined }, { exp: undefined }, { exp: 1 }]) {
            await assert.rejects(protect({ ...original, ...change }), unauthorized);
        }
        await assert.rejects(work.execute(c => auth.authorizeWrite(peer, "product:delete", c)), forbidden);
    });

    await t.test("committed grant removal wins while the guard waits", async () => {
        const writer = await pool.connect();
        const revoker = await pool.connect();
        let pending, grant;
        try {
            await writer.query("BEGIN");
            await revoker.query("BEGIN");
            const removed = await revoker.query(revoke, [original.id, permission]);
            assert.equal(removed.rowCount, 1);
            pending = assert.rejects(guard(original, writer), forbidden);
            await waitForBlock(revoker, writer);
            await revoker.query("COMMIT");
            grant = removed.rows[0];
            await pending;
        } finally {
            await revoker.query("ROLLBACK");
            await writer.query("ROLLBACK");
            writer.release();
            revoker.release();
            if (grant) await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2)",
                [grant.role_id, grant.permission_id]);
        }
    });

    await t.test("authorization first holds grant, account and assignment until rollback", async () => {
        await assert.rejects(work.execute(async client => {
            await guard(original, client);
            await client.query("UPDATE branches SET branch_name='Rollback' WHERE id=$1", [branch]);
            for (const [sql, args] of [[revoke, [original.id, permission]], [invalidate, [original.id]],
                ["UPDATE employees SET branch_id=$1 WHERE id=$2", [second, manager.id]]]) {
                await assert.rejects(work.execute(async competing => {
                    await competing.query("SET LOCAL lock_timeout='150ms'");
                    await competing.query(sql, args);
                }), { code: "55P03" });
            }
            await work.execute(async otherClient => {
                await otherClient.query("SET LOCAL lock_timeout='1s'");
                await guard(peer, otherClient);
                await otherClient.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [peer.id]);
            });
            throw new Error("Simulated write failure");
        }), /Simulated write failure/);
        assert.equal((await pool.query("SELECT branch_name FROM branches WHERE id=$1", [branch])).rows[0].branch_name, "First");
        await work.execute(async c => {
            await c.query("SET LOCAL lock_timeout='1s'");
            await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [original.id]);
        });
        assert.equal(await protect(original), true);
    });

    await t.test("authorization first allows commit before invalidation, then rejects old session", async () => {
        const revoker = await pool.connect();
        let pending;
        try {
            await work.execute(async writer => {
                await guard(original, writer);
                pending = revoker.query(invalidate, [original.id]);
                await waitForBlock(writer, revoker);
            });
            assert.equal((await pending).rowCount, 1);
            await assert.rejects(protect(original), unauthorized);
        } finally {
            revoker.release();
        }
    });

    await t.test("expiry is checked after waiting for authorization locks", async t => {
        const actor = await refresh();
        const blocker = await pool.connect();
        const writer = await pool.connect();
        try {
            await blocker.query("BEGIN");
            await writer.query("BEGIN");
            await blocker.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [actor.id]);
            const pending = assert.rejects(guard(actor, writer), unauthorized);
            await waitForBlock(blocker, writer);
            t.mock.method(Date, "now", () => actor.exp * 1000);
            await blocker.query("COMMIT");
            await pending;
        } finally {
            await blocker.query("ROLLBACK");
            await writer.query("ROLLBACK");
            blocker.release();
            writer.release();
        }
    });

    await t.test("lifecycle changes committed first invalidate the original actor", async () => {
        for (const [change, restore] of [
            ["status='inactive'", "status='active'"],
            ["status='locked'", "status='active'"],
            ["role_id=(SELECT id FROM roles WHERE name='DATA_OPERATOR')", "role_id=(SELECT id FROM roles WHERE name='MANAGER')"],
            ["must_change_password=true,temporary_password_expires_at=now()+interval '1 hour'",
                "must_change_password=false,temporary_password_expires_at=NULL"]
        ]) {
            const actor = await refresh();
            await pool.query("UPDATE users SET " + change + " WHERE id=$1", [actor.id]);
            try { await assert.rejects(protect(actor), unauthorized); }
            finally { await pool.query("UPDATE users SET " + restore + " WHERE id=$1", [actor.id]); }
            await assert.rejects(protect(actor), unauthorized);
        }
        const actor = await refresh();
        await pool.query("UPDATE tenants SET status='suspended',suspended_at=now(),suspension_reason='Test' WHERE id=$1", [actor.tenantId]);
        try { await assert.rejects(protect(actor), unauthorized); }
        finally { await pool.query("UPDATE tenants SET status='active',suspended_at=NULL,suspension_reason=NULL WHERE id=$1", [actor.tenantId]); }
        await pool.query("UPDATE employees SET branch_id=$1 WHERE id=$2", [second, manager.id]);
        await assert.rejects(protect(actor), unauthorized);
        const moved = await refresh();
        assert.equal(moved.branchId, second);
        assert.equal(await protect(moved), true);
    });

    await t.test("due scheduled transfer blocks a previously authenticated manager", async () => {
        const actor = await refresh();
        await pool.query(`INSERT INTO employee_transfers(tenant_id,employee_id,source_branch_id,destination_branch_id,
            source_designation_id,destination_designation_id,effective_at,requested_at,reason,requested_by)
            SELECT tenant_id,id,branch_id,$2,designation_id,designation_id,now()-interval '1 minute',
                now()-interval '2 minutes','Test',$3 FROM employees WHERE id=$1`, [manager.id, branch, admin.id]);
        await assert.rejects(protect(actor), unauthorized);
    });
}
