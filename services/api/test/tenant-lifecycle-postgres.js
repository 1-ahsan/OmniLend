import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";
import Products from "../src/modules/product-installment/infrastructure/repositories/PostgresProductRepository.js";
import CreateProduct from "../src/modules/product-installment/application/usecases/product/CreateProduct.js";
import Transfers from "../src/modules/organization-management/employee/infrastructure/repositories/PostgresTransferRepository.js";

export async function tenantLifecycle(t, { pool, one, query, send, base, admin }) {
    const profile = { businessName: "Shop", ownerName: "Test Owner", ownerPhone: "03000000000",
        email: "lifecycle@example.test", ownerCnic: "45678-1234567-1", headOfficeAddress: "City",
        packageType: "BASIC", subscriptionDue: "2031-01-01" };
    const created = await send("", profile, undefined, "POST");
    assert.equal(created.status, 201);
    const id = created.body.data.id;
    const path = "/" + id;
    const remove = () => send(path, undefined, undefined, "DELETE");
    const get = suffix => send(suffix, undefined, undefined, "GET");
    const suspend = () => send(path + "/suspend", { reason: "Fixture suspension" });
    await t.test("admin panel profile, lifecycle and bodyless DELETE contracts", async () => {
        const { body: { data } } = await get(path);
        assert.equal(data.status, "active");
        assert.equal(data.packageType, "BASIC");
        assert.ok((await get("")).body.data.some(row => row.id === id));
        const edit = { ...profile, ownerName: "Changed Owner", addonModules: data.addonModules,
            subscriptionDue: data.subscriptionDue.slice(0, 10) };
        assert.equal((await send(path, edit, undefined, "PUT")).body.data.ownerName, edit.ownerName);
        assert.equal((await remove()).status, 409);
        assert.equal((await suspend()).body.data.status, "suspended");
        assert.equal((await send(path + "/activate")).body.data.status, "active");
    });

    const owner = await one(`UPDATE users SET must_change_password=false, temporary_password_expires_at=null
        WHERE tenant_id=$1 RETURNING id`, [id]);
    const source = randomUUID(), destination = randomUUID();
    await query(`INSERT INTO branches(id,tenant_id,branch_name,code)
        VALUES ($1,$3,'First','A'),($2,$3,'Second','B')`, [source,destination,id]);
    for (const [role, type, code] of [["manager","tenant_manager","BRANCH_MANAGER"],
        ["operator","tenant_user","DATA_OPERATOR"]]) {
        const email = role + "@example.test";
        const employee = await one(`INSERT INTO employees(tenant_id,branch_id,name,role,designation_id,email)
            SELECT $1,$2,'Fixture',$3,id,$4 FROM employee_designations
            WHERE tenant_id=$1 AND system_code=$5 RETURNING id`, [id,source,role,email,code]);
        await query(`INSERT INTO users(tenant_id,employee_id,email,password_hash,account_type,role_id)
            SELECT $1,$2,$3,'fixture',$4,id FROM roles WHERE name=$5`,
            [id,employee.id,email,type,role === "manager" ? "MANAGER" : code]);
    }
    const accounts = async () => (await query(`SELECT id,account_type,token_version,status,password_hash
        FROM users WHERE tenant_id=$1 ORDER BY id`, [id])).rows;
    const before = await accounts();
    assert.equal(before.length, 3);
    const tokens = before.map(u => new TokenService().generateAccessToken({ id:u.id, tenantId:id,
        accountType:u.account_type, token_version:u.token_version, purpose:"access" }));
    const sessions = async () => Promise.all(tokens.map(async token => {
        const response = await fetch(new URL("/api/auth/me", base), { headers: { Authorization:"Bearer " + token } });
        await response.text();
        return response.status;
    }));
    assert.deepEqual(await sessions(), [200,200,200]);
    const transfer = await one(`INSERT INTO employee_transfers(tenant_id,employee_id,source_branch_id,
        destination_branch_id,source_designation_id,destination_designation_id,requested_by,reason,requested_at,effective_at)
        SELECT tenant_id,id,branch_id,$2,designation_id,designation_id,$3,'fixture',now()-interval '2 days',now()-interval '1 day'
        FROM employees WHERE tenant_id=$1 AND role='operator' RETURNING id`, [id,destination,owner.id]);
    const transfers = new Transfers(pool);
    const key = (await transfers.due()).find(k => k.id === transfer.id);
    assert.ok(key);

    const { transferProcessor } = await import("../src/modules/organization-management/employee/index.js");
    const { organizationPolicyService } = await import("../src/modules/organization-policies/index.js");
    const { installmentPlanService } = await import("../src/modules/product-installment/index.js");
    const uow = new PostgresUnitOfWork(pool);
    const { authorizationService } = await import("../src/system-foundations/authorization/index.js");
    const actor = { tenantId:id, id:owner.id, role:"OWNER", accountType:"tenant_owner",
        employeeId:null, branchId:null, mustChangePassword:false, exp:Date.now()/1000+600,
        token_version:before.find(u => u.id === owner.id).token_version };
    const product = new CreateProduct({ authorizationService, productRepository: new Products(pool), unitOfWork: uow });
    const checkWorker = async () => {
        assert.ok(!(await transfers.due()).some(k => k.id === transfer.id));
        await uow.execute(client => transferProcessor.process(key, client));
        assert.equal((await one("SELECT status FROM employee_transfers WHERE id=$1",[transfer.id])).status,"pending");
    };
    await t.test("in-flight mutations recheck eligibility after waiting on the tenant lock", async () => {
        const barrier = await pool.connect();
        let writes;
        try {
            await barrier.query("BEGIN");
            await barrier.query("SELECT id FROM tenants WHERE id=$1 FOR UPDATE", [id]);
            writes = Promise.allSettled([
                uow.execute(client => organizationPolicyService.lockTenant(id,client)),
                product.execute({actor,productData:{name:"Blocked"}}),
                installmentPlanService.execute("create",{user:actor,id:randomUUID()}),
                uow.execute(client => transferProcessor.process(key,client))
            ]);
            const deadline = Date.now()+5000;
            while (true) {
                const { n } = await one(`SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE wait_event_type='Lock' AND query ILIKE '%FROM tenants%'`);
                if (n === 4) break;
                assert.ok(Date.now()<deadline,"All writes must wait for the eligibility lock");
                await delay(10);
            }
            await barrier.query(`UPDATE tenants SET status='suspended',suspension_reason='Fixture suspension',
                suspended_at=clock_timestamp() WHERE id=$1`,[id]);
            await barrier.query("COMMIT");
        } finally {
            if (barrier.getTransactionStatus() !== "I") await barrier.query("ROLLBACK");
            barrier.release();
        }
        const results = await writes;
        assert.deepEqual(results.slice(0,3).map(result => result.reason?.statusCode), [403,401,401]);
        assert.equal(results[3].status,"fulfilled");
    });
    await t.test("suspended tenant skips a transfer selected before suspension", checkWorker);
    await t.test("failed deletion audit restores the tenant and all session versions", async () => {
        await query("ALTER TABLE audit_logs ADD CONSTRAINT fail_delete CHECK (action <> 'tenant.deleted') NOT VALID");
        try {
            assert.equal((await remove()).status, 500);
            assert.equal((await get(path)).body.data.suspensionReason, "Fixture suspension");
            assert.deepEqual(await accounts(), before);
        } finally {
            await query("ALTER TABLE audit_logs DROP CONSTRAINT fail_delete");
        }
    });

    await t.test("concurrent deletion revokes all three accounts exactly once and retains history", async () => {
        const results = await Promise.all([remove(),remove()]);
        assert.deepEqual(results.map(r => r.status).sort(), [200,404]);
        assert.deepEqual(results.find(r => r.status === 200).body, { success:true, message:"Tenant deleted successfully" });
        assert.deepEqual(await accounts(), before.map(u => ({ ...u, token_version: u.token_version + 1 })));
        assert.deepEqual(await sessions(), [401,401,401]);
        assert.equal((await get(path)).status,404);
        assert.ok(!(await get("")).body.data.some(row => row.id === id));
        const events = await query("SELECT * FROM audit_logs WHERE tenant_id=$1 AND action='tenant.deleted'",[id]);
        assert.equal(events.rowCount,1);
        assert.equal(events.rows[0].actor_user_id,admin);
        assert.equal(events.rows[0].metadata.revokedAccountCount,3);
        assert.equal((await one("SELECT suspension_reason FROM tenants WHERE id=$1",[id])).suspension_reason,"Fixture suspension");
    });
    await t.test("deleted tenant blocks worker, policy, product and plan writes", async () => {
        await checkWorker();
        await assert.rejects(uow.execute(client => organizationPolicyService.lockTenant(id,client)), {statusCode:403});
        await assert.rejects(product.execute({actor,productData:{name:"Blocked"}}), {statusCode:401});
        await assert.rejects(installmentPlanService.execute("create",{user:actor,id:randomUUID()}),
            {statusCode:401});
    });
}
