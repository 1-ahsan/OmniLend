import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { waitForBlock } from "./purchase-concurrency.js";

export async function tenantWriteAuthorization(t, {
    pool, row, uow, api, owner, manager, operator, tenant, input, first, customerService
}) {
    const { guarantorService } = await import("../src/modules/identity/guarantor/guarantor.module.js");
    const { personCorrectionService } = await import("../src/modules/identity/person/person.module.js");
    const revoke = async (client, actor, code) => {
        const { rows } = await client.query(`DELETE FROM role_permissions
            WHERE role_id=(SELECT role_id FROM users WHERE id=$1)
            AND permission_id=(SELECT id FROM permissions WHERE code=$2)
            RETURNING role_id,permission_id`, [actor.id,code]);
        assert.equal(rows.length, 1, code);
        return rows[0];
    };
    const counts = () => row(`SELECT (SELECT count(*) FROM persons) people,
        (SELECT count(*) FROM customers) customers, (SELECT count(*) FROM guarantors) guarantors,
        (SELECT count(*) FROM sale_drafts) drafts, (SELECT count(*) FROM person_correction_requests) corrections,
        (SELECT count(*) FROM vendors) vendors, (SELECT count(*) FROM employee_designations) designations,
        (SELECT count(*) FROM audit_logs) audits, (SELECT count(*) FROM notifications) notices`);

    await t.test("in-flight vendor, policy, draft and correction writes reject stale sessions and grants", async () => {
        const before = await counts();
        const policies = "/organization-policies/";
        for (const [actor,path,body,grant] of [
            [owner,"/vendors",{name:"Blocked vendor"},"vendor:create"],
            [manager,policies+"designations",{name:"Blocked designation"},"designation:create"],
            [owner,policies+"salary-policies",{minSalary:1,maxSalary:20},"salary-policy:manage"],
            [owner,policies+"participation-limits",{maxCombinedParticipation:3},"participation-limit:manage"],
            [operator,"/sale-drafts",{buyer:input},"person:lookup"],
            [operator,"/person-corrections",{personId:first.personId,personVersion:1,changes:{name:"Blocked"}},"person:view"]
        ]) {
            for (const status of [401,403]) {
                const blocker = await pool.connect();
                let pending, removed;
                try {
                    await blocker.query("BEGIN");
                    await blocker.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE", [tenant]);
                    pending = api(actor,path,"POST",body,status);
                    pending.catch(() => {});
                    try { await waitForBlock(blocker); }
                    catch (error) { throw new Error(path + " did not reach transaction lock", { cause:error }); }
                    if (status===403) removed = await revoke(blocker,actor,grant);
                    else await blocker.query("UPDATE users SET token_version=token_version+1 WHERE id=$1", [actor.id]);
                    await blocker.query("COMMIT");
                    await pending;
                } finally {
                    if (blocker.getTransactionStatus()!=="I") await blocker.query("ROLLBACK");
                    blocker.release();
                    if (pending) await Promise.allSettled([pending]);
                    if (removed) await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2) ON CONFLICT DO NOTHING",
                        [removed.role_id,removed.permission_id]);
                    actor.token_version = (await row("SELECT token_version FROM users WHERE id=$1", [actor.id])).token_version;
                }
            }
        }
        assert.deepEqual(await counts(), before);
    });

    await t.test("customer and correction eligibility use the caller session and hold grants until rollback", async () => {
        const before = await counts();
        const stale = { ...manager, token_version:manager.token_version+1 };
        await assert.rejects(uow.execute(tx => customerService.forSaleApproval(stale,input,randomUUID(),tx)), {statusCode:401});
        await assert.rejects(uow.execute(tx => personCorrectionService.assertSaleApprovalEligible(stale,[first.personId],tx)),
            {statusCode:401});
        const failure = new Error("Rollback after eligibility check");
        await assert.rejects(uow.execute(async tx => {
            await personCorrectionService.assertSaleApprovalEligible(manager,[first.personId],tx);
            for (const code of ["person:lookup","customer:view","person_correction:status"]) {
                await assert.rejects(pool.query(`SELECT rp.role_id FROM role_permissions rp
                    JOIN permissions p ON p.id=rp.permission_id JOIN users u ON u.role_id=rp.role_id
                    WHERE u.id=$1 AND p.code=$2 FOR UPDATE OF rp NOWAIT`, [manager.id,code]), {code:"55P03"});
            }
            throw failure;
        }), error => error === failure);
        assert.deepEqual(await counts(), before);
    });

    await t.test("lost guarantor grant rolls back prior Person and customer establishment", async () => {
        // The preceding guarantor suite intentionally leaves this grant revoked.
        assert.equal(await row(`SELECT 1 FROM role_permissions rp JOIN users u ON u.role_id=rp.role_id
            JOIN permissions p ON p.id=rp.permission_id WHERE u.id=$1 AND p.code='guarantor:establish'`,
            [manager.id]), undefined);
        const before = await counts();
        let established = false;
        await assert.rejects(uow.execute(async tx => {
            const saleId = randomUUID();
            const buyer = await customerService.forSaleApproval(manager,{...input,cnic:"9876543210123"},saleId,tx);
            established = Boolean(buyer.customerId);
            await guarantorService.forSaleApproval(manager,[],saleId,buyer.customerId,tx);
        }), {statusCode:403});
        assert.ok(established);
        assert.deepEqual(await counts(), before);
    });
}
