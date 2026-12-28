import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { waitForBlock } from "./purchase-concurrency.js";

export async function financialAuthorization(t, { pool, row, api, tenant, second, manager, body, product, vendorId }) {
    const actor = { ...manager };
    const serialNumber = "auth-return";
    const receipt = (await api(actor, "", "POST", body(serialNumber), 201)).data;
    const grant = `SELECT rp.role_id, rp.permission_id FROM role_permissions rp
        JOIN roles r ON r.id=rp.role_id JOIN permissions p ON p.id=rp.permission_id
        WHERE r.name='MANAGER' AND p.code=$1`;
    const snapshot = () => row(`SELECT
        (SELECT count(*) FROM purchases) purchases, (SELECT count(*) FROM vendors) vendors,
        (SELECT count(*) FROM vendor_payments) payments, (SELECT count(*) FROM purchase_returns) returns,
        (SELECT count(*) FROM vendor_payment_allocations) allocations,
        (SELECT count(*) FROM vendor_ledger_entries) ledger,
        (SELECT count(*) FROM stock_transfers) transfers,
        (SELECT count(*) FROM stock_transfer_idempotency) transfer_keys,
        (SELECT count(*) FROM inventory_movements) movements,
        (SELECT jsonb_agg(to_jsonb(u) ORDER BY id) FROM inventory_units u) units,
        (SELECT count(*) FROM audit_logs) audits, (SELECT count(*) FROM notifications) notices`);

    // Hold the tenant before authorization, or a business row after authorization.
    async function blocked(table, id, send, inspect) {
        const blocker = await pool.connect();
        let pending;
        try {
            await blocker.query("BEGIN");
            await blocker.query("SELECT id FROM " + table + " WHERE id=$1 FOR UPDATE", [id]);
            pending = send();
            pending.catch(() => {});
            await waitForBlock(blocker);
            await inspect(blocker);
            await blocker.query("COMMIT");
        } finally {
            if (blocker.getTransactionStatus() !== "I") await blocker.query("ROLLBACK");
            blocker.release();
            if (pending) await pending;
        }
        return pending;
    }

    async function revoke(permission, send) {
        const key = await row(grant, [permission]);
        const ids = [key.role_id, key.permission_id];
        try {
            await blocked("tenants", tenant, send, db => db.query(
                "DELETE FROM role_permissions WHERE role_id=$1 AND permission_id=$2", ids));
        } finally {
            await pool.query("INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2) ON CONFLICT DO NOTHING", ids);
        }
    }

    const cases = [
        ["purchase", "", body("auth-purchase"), "vendors", vendorId, ["purchase:approve", "vendor:view"]],
        ["vendor_payment", "/../vendor-payments", { vendorId, amount:"0.10", paymentMethod:"cash", allocations:[] },
            "vendors", vendorId, ["vendor_payment:approve", "vendor:view"]],
        ["purchase_return", "/../purchase-returns", { purchaseId:receipt.id, reason:"Wrong item", units:[{serialNumber}] },
            "purchases", receipt.id, ["purchase_return:approve"]],
        ["stock_transfer", "/../stock-transfers", { sourceBranchId:second, items:[{productId:product.id, quantity:1}] },
            "products", product.id, []]
    ];
    for (const [domain, path, input, table, id, extra] of cases) {
        await t.test(domain + " checks the original session, holds grants and reauthorizes retries", async () => {
            const key = randomUUID();
            const send = status => api(actor, path, "POST", input, status, key);
            const before = await snapshot();
            await blocked("tenants", tenant, () => send(401), async db => {
                const { rows } = await db.query(
                    "UPDATE users SET token_version=token_version+1 WHERE id=$1 RETURNING token_version", [actor.id]);
                actor.token_version = rows[0].token_version;
            });
            const permissions = [domain + ":create", ...extra];
            for (const permission of permissions) await revoke(permission, () => send(403));
            assert.deepEqual(await snapshot(), before);

            const result = await blocked(table, id, () => send(201), async () => {
                for (const permission of permissions) {
                    await assert.rejects(pool.query(grant + " FOR UPDATE OF rp NOWAIT", [permission]), {code:"55P03"});
                }
            });
            const committed = await snapshot();
            await revoke(extra[0] ?? permissions[0], () => send(403));
            assert.equal((await send(201)).data.id, result.data.id);
            assert.deepEqual(await snapshot(), committed);
        });
    }
    await t.test("revoked inline vendor creation leaves no purchase, vendor or inventory", async () => {
        const before = await snapshot();
        const input = { vendor:{name:"New shop",phone:"03001234567",contactPerson:"Manager",address:"City"},
            items:body("auth-inline").items };
        await revoke("vendor:create", () => api(actor, "", "POST", input, 403));
        assert.deepEqual(await snapshot(), before);
    });
}
