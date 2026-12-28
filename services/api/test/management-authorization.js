import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

export async function managementAuthorization(t, {
    pool, tenant, branch, second, manager, owner, ordinary, request, reset, current, managerToken
}) {
    const writes = [
        ["/branch/" + second, { branchName: "Updated branch" }, ["branch:update"], second],
        ["/employees/" + ordinary.id, { name: "Updated employee" }, ["employee:update"], ordinary.id],
        ["/manager/" + manager.id, { name: "Updated manager" }, ["employee:update", "manager:update"], manager.id]
    ];
    const grant = `SELECT rp.role_id, rp.permission_id FROM role_permissions rp
        JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id
        WHERE r.name='OWNER' AND p.code=$1`;

    // Block the HTTP transaction at the tenant (before authorization) or target (after it).
    async function blocked(lock, id, send, inspect) {
        const db = await pool.connect();
        let response;
        try {
            await db.query("BEGIN");
            await db.query(lock, [id]);
            response = send();
            response.catch(() => {});
            const deadline = Date.now() + 5000;
            while (true) {
                const waiting = await pool.query(
                    "SELECT pid FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))", [db.processID]);
                if (waiting.rowCount) break;
                assert.ok(Date.now() < deadline, "HTTP transaction did not reach the expected lock");
                await delay(10);
            }
            await inspect(db);
            await db.query("COMMIT");
        } finally {
            if (db.getTransactionStatus() !== "I") await db.query("ROLLBACK");
            db.release();
            if (response) await response;
        }
    }

    const tenantLock = "SELECT id FROM tenants WHERE id=$1 FOR UPDATE";
    const counts = async () => (await pool.query(`SELECT
        (SELECT count(*) FROM audit_logs WHERE tenant_id=$1) AS audits,
        (SELECT count(*) FROM notifications WHERE tenant_id=$1) AS notices`, [tenant])).rows[0];

    await t.test("branch, employee and both legacy manager grants are required after middleware", async () => {
        const before = await counts();
        for (const [path, body, permissions] of writes) {
            for (const permission of permissions) {
                const { rows: [key] } = await pool.query(grant, [permission]);
                const ids = [key.role_id, key.permission_id];
                try {
                    await blocked(tenantLock, tenant, () => request(path, owner, "PUT", body, 403),
                        db => db.query("DELETE FROM role_permissions WHERE role_id=$1 AND permission_id=$2", ids));
                } finally {
                    await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", ids);
                }
            }
        }
        assert.deepEqual(await counts(), before);
        assert.equal((await pool.query("SELECT branch_name FROM branches WHERE id=$1", [second])).rows[0].branch_name, "Second");
        assert.equal((await pool.query("SELECT count(*)::int AS n FROM employees WHERE id IN ($1,$2) AND name LIKE 'Updated%'",
            [ordinary.id, manager.id])).rows[0].n, 0);
    });

    await t.test("manager reassignment denies an in-flight operator reset without credential or audit changes", async () => {
        const before = await current();
        const events = await counts();
        const move = (db, id) => db.query("UPDATE employees SET branch_id=$1 WHERE id=$2", [id, manager.id]);
        try {
            await blocked(tenantLock, tenant, () => reset(managerToken, 401), db => move(db, second));
            const after = await current();
            assert.equal(after.token_version, before.token_version);
            assert.ok(after.password_hash === before.password_hash);
            assert.deepEqual(await counts(), events);
        } finally {
            await move(pool, branch);
        }
    });

    await t.test("authorized management writes hold all required grants through the target lock", async () => {
        for (const [path, body, permissions, id] of writes) {
            const lock = id === second ? "SELECT id FROM branches WHERE id=$1 FOR UPDATE"
                : "SELECT id FROM employees WHERE id=$1 FOR UPDATE";
            await blocked(lock, id, () => request(path, owner, "PUT", body), async () => {
                for (const permission of permissions) {
                    await assert.rejects(pool.query(grant + " FOR UPDATE OF rp NOWAIT", [permission]), { code: "55P03" });
                }
            });
            for (const permission of permissions) {
                assert.equal((await pool.query(grant + " FOR UPDATE OF rp NOWAIT", [permission])).rowCount, 1);
            }
        }
    });
}
