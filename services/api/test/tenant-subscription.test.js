import test from "node:test";
import { tenantLifecycle } from "./tenant-lifecycle-postgres.js";
import { changeDuringWrite, platformAuthorization } from "./platform-authorization.js";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { once } from "node:events";
import { resolve } from "node:path";
import { runner } from "node-pg-migrate";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { setTimeout as delay } from "node:timers/promises";

test("subscription ledger and tenant identifiers on private PostgreSQL", async t => {
    const root = realpathSync(".");
    const managed = process.env.REGRESSION_ROOT;
    assert.ok(root.startsWith("/home/ahsani/development/FYP/"));
    assert.ok(managed ? root === resolve(managed, "a") : root.endsWith("/services/api"));
    const dir = mkdtempSync(resolve(".tenant-pg-"));
    const cluster = dir + "/pg";
    const env = { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, LC_ALL: "C" };
    if (managed) Object.assign(env, { REGRESSION_ROOT: managed, REGRESSION_CTL: process.env.REGRESSION_CTL });
    const run = (bin, args) => execFileSync(bin, args, { env, cwd: dir });
    let started = false, server, pool;
    t.after(async () => {
        server?.close();
        await pool?.end();
        if (started) run("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
        rmSync(dir, { recursive: true });
    });
    run("initdb", ["-D", cluster, "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
    run("pg_ctl", ["-D", cluster, "-l", dir + "/log", "-o",
        `-k '${dir}' -c listen_addresses=''`, "-w", "start"]);
    started = true;
    process.env.DATABASE_URL = "postgresql://postgres@localhost/postgres?host=" + encodeURIComponent(dir);
    process.env.DOTENV_CONFIG_PATH = dir + "/no-env";
    process.env.JWT_SECRET = randomUUID();
    ({ pool } = await import("../src/config/database.js"));
    const query = (sql, params) => pool.query(sql, params);
    const one = async (sql, params) => (await query(sql, params)).rows[0];
    async function migrate(ignorePattern, direction = "up", count) {
        const client = await pool.connect();
        try {
            const { rows: [settings] } = await client.query(`SELECT current_setting('data_directory') AS dir,
                current_setting('unix_socket_directories') AS socket, current_setting('listen_addresses') AS listen`);
            assert.deepEqual(settings, { dir: cluster, socket: dir, listen: "" });
            await runner({ dbClient: client, dir: resolve("../database/migrations"), migrationsTable: "test_migrations",
                direction, count, ignorePattern, log: () => {} });
        } finally {
            client.release(true); // A failed migration may leave an aborted transaction and advisory lock.
        }
    }
    await migrate("(016|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*");
    const latest = async () => (await one("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).name;
    assert.equal(await latest(), "054_participation_limit_policies");
    const a = randomUUID(), b = randomUUID(), admin = randomUUID();
    const add = (id, email, cnic) => query(`INSERT INTO tenants(id,business_name,owner_name,email,owner_cnic,subscription_due)
        VALUES ($1,'Shop','Owner',$2,$3,'2030-01-01')`, [id, email, cnic]);
    await add(a, "Same@example.test", "12345-1234567-1");
    await add(b, " same@example.test ", "1234512345671");
    await t.test("migration aborts on each duplicate without changing identifiers", async () => {
        for (const index of ["uq_tenants_email_normalized", "uq_tenants_cnic_canonical"]) {
            const before = (await query("SELECT id,email,owner_cnic FROM tenants ORDER BY id")).rows;
            await assert.rejects(migrate("016_.*"), error => error.code === "23505" && error.constraint === index);
            assert.deepEqual((await query("SELECT id,email,owner_cnic FROM tenants ORDER BY id")).rows, before);
            if (index === "uq_tenants_email_normalized")
                await query("UPDATE tenants SET email='other@example.test' WHERE id=$1", [b]);
        }
    });
    await query("UPDATE tenants SET owner_cnic='11111-1111111-1' WHERE id=$1", [b]);
    await migrate("016_.*");
    assert.equal(await latest(), "077_monthly_salary");
    await t.test("057–077 roll back to the subscription ledger and reapply in order", async () => {
        await migrate("016_.*", "down", 21);
        assert.equal(await latest(), "056_subscription_payments");
        await migrate("016_.*");
        const { rows } = await query("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 21");
        assert.deepEqual(rows.map(r => r.name), ["077_monthly_salary","076_bonus_entries","075_automatic_bonus_policies",
            "074_manager_handovers","073_sale_referrer","072_recovery_assignments","071_sale_read_permissions",
            "070_payment_permissions", "069_payment_reversals", "068_cash_handovers", "067_payment_allocations", "066_payment_lifecycle",
            "065_sale_delivery", "064_sale_reservations", "063_sale_approval", "062_draft_inventory_reservations", "061_sale_approval_policies", "060_commercial_draft_items", "059_commercial_policy_boundaries",
            "058_commercial_policies", "057_optional_sale_draft_buyer"]);
    });
    await query(`INSERT INTO users(id,email,password_hash,account_type,role_id)
        SELECT $1,'admin@example.test','fixture','platform_admin',id FROM roles WHERE name='SUPER_ADMIN'`, [admin]);
    for (const code of ["tenant:payment", "tenant:update", "tenant:create", "tenant:view",
        "tenant:suspend", "tenant:activate", "tenant:delete"]) {
        await query("INSERT INTO permissions(code,description) VALUES ($1,'fixture') ON CONFLICT DO NOTHING", [code]);
        await query(`INSERT INTO role_permissions(role_id,permission_id)
            SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.name='SUPER_ADMIN' AND p.code=$1
            ON CONFLICT DO NOTHING`, [code]);
    }
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port + "/api/tenant";
    const token = new TokenService().generateAccessToken({ id: admin, accountType: "platform_admin",
        tenantId: null, token_version: 0, purpose: "access" });
    const send = async (path, body, key, method = "PATCH") => {
        const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
        if (key !== undefined) headers["Idempotency-Key"] = key;
        const result = await fetch(base + path, { method, headers, body: typeof body === "string" ? body : JSON.stringify(body) });
        return { status: result.status, body: await result.json() };
    };
    const pay = (date, key, amount = 10.23, id = a) => send("/" + id + "/payment",
        { amount, paymentDate: "2029-12-31", newDueDate: date }, key);
    const snapshot = () => one(`SELECT subscription_due::text AS due,
        (SELECT count(*)::int FROM subscription_payments WHERE tenant_id=$1) AS payments,
        (SELECT count(*)::int FROM audit_logs WHERE tenant_id=$1 AND action='tenant.subscription_payment_recorded') AS audits
        FROM tenants WHERE id=$1`, [a]);

    await t.test("CORS, precision, original API envelope and exact stored payment", async () => {
        const cors = await fetch(base + "/" + a + "/payment", { method: "OPTIONS", headers: {
            Origin: "http://localhost:4271", "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": "Idempotency-Key" } });
        assert.match(cors.headers.get("access-control-allow-headers"), /Idempotency-Key/i);
        for (const amount of [0, -1, 0.001, 10.239, 1e10, "10.001", "0", "1e2", null, true])
            assert.equal((await pay("2030-02-01", undefined, amount)).status, 400);
        const result = await pay("2030-02-01");
        assert.equal(result.status, 200);
        assert.equal(result.body.success, true);
        assert.equal(result.body.message, "Tenant payment updated successfully");
        assert.equal(result.body.data.id, a);
        assert.deepEqual(await snapshot(), { due: "2030-02-01", payments: 1, audits: 1 });
        const row = await one(`SELECT p.amount,p.payment_date::text,p.previous_due_date::text,p.new_due_date::text,
            p.actor_user_id,p.created_at,l.metadata,l.new_values FROM subscription_payments p
            JOIN audit_logs l ON l.metadata->>'paymentId'=p.id::text AND l.actor_user_id=p.actor_user_id
            WHERE p.tenant_id=$1 AND p.idempotency_key IS NULL`, [a]);
        assert.equal(row.amount, "10.23");
        assert.equal(row.actor_user_id, admin);
        assert.ok(row.created_at);
        assert.equal(row.payment_date, "2029-12-31");
        assert.equal(row.previous_due_date, "2030-01-01");
        assert.equal(row.new_due_date, row.new_values.subscriptionDue);
        assert.equal(row.metadata.important, true);
    });

    await t.test("concurrent retries, replay after a later payment, conflict and independent tenant keys", async () => {
        const results = await Promise.all([10.23, "10.23", "010.23", 10.23].map(amount => pay("2030-03-01", "one", amount)));
        assert.equal(results[0].status, 200);
        for (const result of results) assert.deepEqual(result, results[0]);
        assert.equal((await pay("2030-04-01", undefined, 9999999999.99)).status, 200);
        assert.deepEqual(await send("/" + a + "/payment",
            { newDueDate: "2030-03-01", amount: 10.23, paymentDate: "2029-12-31" }, "one"), results[0]);
        assert.equal((await pay("2030-03-01", "one", 12)).status, 409);
        assert.equal((await pay("2030-05-01", "one")).status, 409);
        assert.equal((await pay("2030-03-01", "one", 10.23, b)).status, 200);
        assert.deepEqual(await snapshot(), { due: "2030-04-01", payments: 3, audits: 3 });
    });

    await platformAuthorization(t, { pool, admin, target:a, send, pay, snapshot });

    await t.test("raw precision is checked before replay and exact mixed retries post once", async () => {
        const path = "/" + b + "/payment";
        const raw = value => send(path,
            `{"amount":${value},"paymentDate":"2029-12-31","newDueDate":"2030-04-01"}`, "precise");
        for (const input of ["9999999999.9900001", "1.000", "1e2", '"0.001"', '"10000000000.00"']) {
            assert.equal((await raw(input)).status, 400);
        }
        const results = await Promise.all([raw('"9999999999.99"'), raw("9999999999.99"), raw('"09999999999.99"')]);
        assert.equal(results[0].status, 200);
        for (const result of results) assert.deepEqual(result, results[0]);
        assert.equal((await raw("9999999999.9900001")).status, 400);
        assert.equal((await raw('"9999999999.98"')).status, 409);
        const evidence = await query(`SELECT p.amount, l.metadata->>'amount' AS audited
            FROM subscription_payments p LEFT JOIN audit_logs l ON l.metadata->>'paymentId'=p.id::text
            WHERE p.tenant_id=$1 AND p.idempotency_key='precise'`, [b]);
        assert.deepEqual(evidence.rows, [{ amount: "9999999999.99", audited: "9999999999.99" }]);
    });

    await t.test("historical numeric hash replays after later renewals without rewriting evidence", async () => {
        const payload = '{"amount":10.2,"extra":{"amount":7},"newDueDate":"2029-11-01","paymentDate":"2029-10-01"}';
        const hash = createHash("sha256").update(payload).digest("hex");
        const response = { id: b, subscriptionDue: "2029-11-01" };
        await query(`INSERT INTO subscription_payments(tenant_id,actor_user_id,amount,payment_date,
            new_due_date,idempotency_key,request_hash,response_data)
            VALUES ($1,$2,10.20,'2029-10-01','2029-11-01','legacy',$3,$4)`, [b, admin, hash, response]);
        const state = () => one(`SELECT subscription_due::text AS due,
            (SELECT count(*) FROM subscription_payments WHERE tenant_id=$1) AS payments,
            (SELECT count(*) FROM audit_logs WHERE tenant_id=$1) AS audits FROM tenants WHERE id=$1`, [b]);
        const before = await state();
        const replay = amount => send("/" + b + "/payment",
            { extra: { amount: 7 }, paymentDate: "2029-10-01", amount, newDueDate: "2029-11-01" }, "legacy");
        for (const amount of ["10.20", 10.2, "010.2"]) {
            const result = await replay(amount);
            assert.equal(result.status, 200);
            assert.deepEqual(result.body.data, response);
        }
        assert.equal((await replay("10.21")).status, 409);
        assert.equal((await replay("10.200")).status, 400);
        assert.deepEqual(await state(), before);
    });

    await t.test("competing due dates serialize without regression or duplicate evidence", async () => {
        const results = await Promise.all([pay("2030-06-01", "six"), pay("2030-05-01", "five")]);
        assert.equal(results[0].status, 200);
        assert.ok([200, 409].includes(results[1].status));
        const count = results[1].status === 200 ? 5 : 4;
        assert.deepEqual(await snapshot(), { due: "2030-06-01", payments: count, audits: count });
        const chain = (await query(`SELECT previous_due_date::text AS previous, new_due_date::text AS due
            FROM subscription_payments WHERE tenant_id=$1 ORDER BY new_due_date`, [a])).rows;
        for (let i = 1; i < chain.length; i++) assert.equal(chain[i].previous, chain[i-1].due);
    });

    await t.test("ledger and audit failures roll back the whole payment and free the key", async () => {
        const before = await snapshot();
        for (const table of ["subscription_payments", "audit_logs"]) {
            await query("ALTER TABLE " + table + " ADD CONSTRAINT fixture_failure CHECK (false) NOT VALID");
            try {
                assert.equal((await pay("2030-07-01", "retry")).status, 500);
                assert.deepEqual(await snapshot(), before);
            } finally {
                await query("ALTER TABLE " + table + " DROP CONSTRAINT fixture_failure");
            }
        }
        assert.equal((await pay("2030-07-01", "retry")).status, 200);
    });

    await t.test("ledger rejects invalid values, duplicate keys, edits, deletes and truncation", async () => {
        for (const sql of ["UPDATE subscription_payments SET amount=1", "DELETE FROM subscription_payments",
            "TRUNCATE subscription_payments"]) await assert.rejects(query(sql), { code: "55000" });
        for (const [amount, due] of [["0", "2030-02-01"], ["NaN", "2030-02-01"], ["1", "2030-01-01"]])
            await assert.rejects(query(`INSERT INTO subscription_payments(tenant_id,actor_user_id,amount,
                payment_date,previous_due_date,new_due_date) VALUES ($1,$2,$3,CURRENT_DATE,'2030-01-01',$4)`,
                [a, admin, amount, due]), { code: "23514" });
        await assert.rejects(query(`INSERT INTO subscription_payments(tenant_id,actor_user_id,amount,payment_date,
            new_due_date,idempotency_key,request_hash,response_data) VALUES ($1,$2,1,CURRENT_DATE,'2032-01-01',
            'one','fixture','{}')`, [a, admin]), { code: "23505" });
    });

    await t.test("owner login conflicts return 409 and roll back registration", async () => {
        const result = await send("", { businessName: "Shop", ownerName: "Test Owner",
            ownerPhone: "03000000000", email: "ADMIN@example.test", ownerCnic: "22222-3333333-4",
            headOfficeAddress: "City", packageType: "BASIC", subscriptionDue: "2030-01-01" }, undefined, "POST");
        assert.equal(result.status, 409);
        assert.equal((await query("SELECT id FROM tenants WHERE lower(email)='admin@example.test'")).rowCount, 0);
    });

    await t.test("racing profile writes map both unique indexes to 409 and deleted values stay reserved", async () => {
        // SHARE permits both reservation checks and row locks, but queues the two UPDATEs.
        const tenants = [a, b];
        for (const fields of [[{email:"race@example.test"}, {email:"RACE@example.test"}],
            [{ownerCnic:"11111-2222222-3"}, {ownerCnic:"11111-2222222-3"}]]) {
            const barrier = await pool.connect();
            let requests;
            try {
                await barrier.query("BEGIN");
                await barrier.query("LOCK TABLE tenants IN SHARE MODE");
                requests = Promise.all(tenants.map((tenant, index) =>
                    send("/" + tenant, fields[index], undefined, "PUT")));
                const deadline = Date.now() + 5000;
                while (true) {
                    const waiting = await one(`SELECT count(*)::int AS n FROM pg_locks
                        WHERE relation='tenants'::regclass AND mode='RowExclusiveLock' AND NOT granted`);
                    if (waiting.n === 2) break;
                    assert.ok(Date.now() < deadline, "Both profile writes must reach the database");
                    await delay(10);
                }
            } finally {
                await barrier.query("ROLLBACK");
                barrier.release();
            }
            assert.deepEqual((await requests).map(r => r.status).sort(), [200, 409]);
        }
        await query("UPDATE tenants SET deleted_at=now() WHERE id=$1", [a]);
        const { email, owner_cnic } = await one("SELECT email,owner_cnic FROM tenants WHERE id=$1", [a]);
        assert.equal((await send("/" + b, { email: email.toUpperCase() }, undefined, "PUT")).status, 409);
        assert.equal((await send("/" + b, { ownerCnic: owner_cnic }, undefined, "PUT")).status, 409);
        assert.equal((await pay("2030-07-01", "retry")).status, 404);
        await assert.rejects(add(randomUUID(), email.toUpperCase(), null), { code: "23505" });
        await assert.rejects(add(randomUUID(), null, owner_cnic.replaceAll("-", "")), { code: "23505" });
    });
    await tenantLifecycle(t, { pool, one, query, send, base, admin });
    await t.test("session invalidation prevents an in-flight historical payment replay", async () => {
        const replay = () => pay("2030-03-01","one",10.23,b);
        assert.equal((await replay()).status,200);
        const before = await one("SELECT count(*) AS n FROM subscription_payments");
        assert.equal((await changeDuringWrite(pool,admin,replay)).status,401);
        assert.equal((await replay()).status,401);
        assert.deepEqual(await one("SELECT count(*) AS n FROM subscription_payments"),before);
    });
});
