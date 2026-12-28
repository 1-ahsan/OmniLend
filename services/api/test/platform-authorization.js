import assert from "node:assert/strict";
import { waitForBlock } from "./purchase-concurrency.js";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

// Middleware uses plain reads. The write guard waits for this user lock.
export async function changeDuringWrite(pool, userId, send, permission) {
    const blocker = await pool.connect();
    let pending, removed;
    try {
        await blocker.query("BEGIN");
        await blocker.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId]);
        pending = send();
        pending.catch(() => {});
        await waitForBlock(blocker);
        if (permission) {
            const { rows } = await blocker.query(`DELETE FROM role_permissions
                WHERE role_id=(SELECT role_id FROM users WHERE id=$1)
                AND permission_id=(SELECT id FROM permissions WHERE code=$2)
                RETURNING role_id,permission_id`, [userId,permission]);
            assert.equal(rows.length, 1, permission);
            removed = rows[0];
        } else {
            await blocker.query("UPDATE users SET token_version=token_version+1 WHERE id=$1", [userId]);
        }
        await blocker.query("COMMIT");
        return await pending;
    } finally {
        if (blocker.getTransactionStatus() !== "I") await blocker.query("ROLLBACK");
        blocker.release();
        if (pending) await Promise.allSettled([pending]);
        if (removed) await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
            [removed.role_id, removed.permission_id]);
    }
}

export async function platformAuthorization(t, {pool, admin, target, send, pay, snapshot}) {
    const { authorizationService: auth } = await import("../src/system-foundations/authorization/index.js");
    const work = new PostgresUnitOfWork(pool);
    const actor = { id:admin, tenantId:null, branchId:null, employeeId:null, role:"SUPER_ADMIN",
        accountType:"platform_admin", token_version:0, mustChangePassword:false, exp:Date.now()/1000+300 };
    const permission = "tenant:payment";
    await t.test("platform authorization binds null scope and locks the live admin and exact grant", async () => {
        const denied = {statusCode:401};
        await assert.rejects(auth.authorizePlatformWrite(actor,permission,pool), /active transaction/);
        await work.execute(async client => {
            await assert.rejects(auth.authorizeWrite(actor,permission,client), denied);
            for (const change of [{tenantId:target},{branchId:target},{employeeId:target},{role:"OWNER"},
                {accountType:"tenant_owner"},{exp:1},{mustChangePassword:true},{token_version:1}]) {
                await assert.rejects(auth.authorizePlatformWrite({...actor,...change},permission,client), denied);
            }
            assert.equal(await auth.authorizePlatformWrite(actor,permission,client),true);
            await assert.rejects(pool.query("SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT",[admin]),{code:"55P03"});
            await assert.rejects(pool.query(`SELECT rp.role_id FROM role_permissions rp
                JOIN users u ON u.role_id=rp.role_id JOIN permissions p ON p.id=rp.permission_id
                WHERE u.id=$1 AND p.code=$2 FOR UPDATE OF rp NOWAIT`,[admin,permission]),{code:"55P03"});
        });
        assert.equal((await pool.query("SELECT id FROM users WHERE id=$1 FOR UPDATE NOWAIT",[admin])).rowCount,1);
    });

    await t.test("each tenant mutation fails after its exact grant is removed, including payment replay", async () => {
        const path = "/" + target;
        const profile = { businessName:"Shop", ownerName:"Test Owner", ownerPhone:"03000000000",
            email:"blocked@example.test", ownerCnic:"45678-1234567-1", headOfficeAddress:"City",
            packageType:"BASIC", subscriptionDue:"2031-01-01" };
        const before = await snapshot();
        const replay = () => pay("2030-03-01","one");
        const previous = await replay();
        assert.equal(previous.status,200);
        for (const [action, request] of [
            ["create", () => send("",profile,undefined,"POST")],
            ["update", () => send(path,{businessName:"Blocked"},undefined,"PUT")],
            ["suspend", () => send(path+"/suspend",{reason:"Blocked"})],
            ["activate", () => send(path+"/activate",{})],
            ["delete", () => send(path,undefined,undefined,"DELETE")],
            ["payment", () => pay("2030-05-01","denied")],
            ["payment", replay]
        ]) {
            const result = await changeDuringWrite(pool,admin,request,"tenant:"+action);
            assert.equal(result.status,403,action);
            assert.equal(result.body.data,undefined);
        }
        assert.deepEqual(await replay(),previous);
        assert.deepEqual(await snapshot(),before);
    });
}
