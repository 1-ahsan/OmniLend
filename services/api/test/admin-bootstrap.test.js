import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import bcrypt from "bcrypt";
import pg from "pg";
import { runner } from "node-pg-migrate";
import { PasswordService } from "../src/system-foundations/authentication/infrastructure/security/PasswordService.js";

// Run the real seed in its own process. It has fixed credentials, so replace only
// those two bind values before pg sends the INSERT to the disposable database.
const adminRunner = `
    import { createRequire } from "node:module";
    const seed = process.argv[2];
    const { Pool } = createRequire(seed)("pg");
    const query = Pool.prototype.query;
    Pool.prototype.query = function (sql, params) {
        if (this.options.connectionString !== process.env.DATABASE_URL) throw Error("Unexpected target");
        if (/INSERT INTO users/i.test(sql)) {
            if (process.env.MISSING_ROLE) throw Error("Unexpected insert");
            params = [process.env.TEST_EMAIL, process.env.TEST_HASH, ...params.slice(2)];
        } else if (process.env.MISSING_ROLE && /FROM roles/i.test(sql)) {
            return Promise.resolve({ rows: [], rowCount: 0 });
        }
        return query.call(this, sql, params);
    };
    await import(seed);
`;

async function fixture(t) {
    const dir = mkdtempSync(resolve(".admin-test-"));
    const cluster = resolve(dir, "pg");
    let started = false;
    const url = "postgresql://postgres@localhost/postgres?host=" + encodeURIComponent(dir);
    const pool = new pg.Pool({ connectionString: url });
    t.after(async () => {
        await pool.end();
        if (started) execFileSync("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
        rmSync(dir, { recursive: true });
    });
    execFileSync("initdb", ["-D", cluster, "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
    execFileSync("pg_ctl", ["-D", cluster, "-l", dir + "/log", "-o",
        `-k '${dir}' -c listen_addresses=''`, "-w", "start"]);
    started = true;
    const { rows: [target] } = await pool.query(`SELECT current_setting('data_directory') AS directory,
        current_database() AS db, current_user AS account, inet_server_addr() AS address`);
    assert.deepEqual(target, { directory: cluster, db: "postgres", account: "postgres", address: null });

    const migrate = ignorePattern => runner({
        databaseUrl: url, dir: resolve("../database/migrations"), migrationsTable: "test_migrations",
        direction: "up", ignorePattern, log: () => {}
    });
    const env = { PATH: process.env.PATH, NODE_ENV: "test", DOTENV_CONFIG_PATH: "/dev/null",
        DATABASE_URL: url, DATABASE_URLD2: url, PGHOST: dir, PGUSER: "postgres", PGDATABASE: "postgres" };
    const permissions = () => {
        const result = spawnSync(process.execPath, [resolve("../database/seeds/005_settingPermissions.js")],
            { cwd: dir, env, timeout: 15000 });
        assert.equal(result.status, 0, "Permission seed failed");
    };
    const admin = (email, hash, missing = false) => {
        const result = spawnSync(process.execPath, ["--input-type=module", "-", resolve("../database/seeds/003_create_admin.js")],
            { cwd: dir, env: { ...env, TEST_EMAIL: email, TEST_HASH: hash, MISSING_ROLE: missing ? "1" : "" },
                input: adminRunner, timeout: 15000, encoding: "utf8" });
        // Never forward seed output, which may include PostgreSQL error details.
        return { status: result.status, missing: result.stderr.includes('Role "SUPER_ADMIN" not found.'),
            duplicate: result.stderr.includes("23505") };
    };
    const grants = async () => (await pool.query(`SELECT r.name, p.code FROM roles r
        JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id
        ORDER BY r.name,p.code`)).rows;
    return { pool, migrate, permissions, admin, grants };
}

const adminCodes = grants => grants.filter(row => row.name === "SUPER_ADMIN").map(row => row.code);

test("administrator bootstrap on a fresh installation", async t => {
    const { pool, migrate, permissions, admin, grants } = await fixture(t);
    await migrate("(016|066|067|068|069|070)_.*");
    assert.equal((await pool.query("SELECT name FROM test_migrations ORDER BY id DESC LIMIT 1")).rows[0].name,
        "060_commercial_draft_items");
    const before = await grants();
    assert.equal(adminCodes(before).includes("tenant:create"), false);
    permissions();
    const seeded = await grants();
    assert.deepEqual(seeded.filter(row => row.name !== "SUPER_ADMIN"), before.filter(row => row.name !== "SUPER_ADMIN"));
    assert.deepEqual(adminCodes(seeded), ["notification:own", "tenant:activate", "tenant:create", "tenant:delete",
        "tenant:overview", "tenant:payment", "tenant:suspend", "tenant:update", "tenant:view"]);
    permissions();
    assert.deepEqual(await grants(), seeded);

    const email = randomUUID() + "@example.test";
    const password = randomUUID();
    const hash = await bcrypt.hash(password, 10);
    const users = async () => (await pool.query("SELECT * FROM users")).rows;
    await t.test("missing SUPER_ADMIN fails without inserting a fallback account", async () => {
        assert.deepEqual(admin(email, hash, true), { status: 1, missing: true, duplicate: false });
        assert.equal((await users()).length, 0);
    });
    await t.test("admin seed binds the role UUID and preserves the platform account and bcrypt hash", async () => {
        assert.equal(admin(email, hash).status, 0);
        const rows = await users();
        assert.equal(rows.length, 1);
        const user = rows[0];
        const role = await pool.query("SELECT id FROM roles WHERE name='SUPER_ADMIN'");
        assert.equal(user.role_id, role.rows[0].id);
        assert.equal(user.account_type, "platform_admin");
        assert.equal(user.tenant_id, null);
        assert.equal(user.employee_id, null);
        assert.equal(user.status, "active");
        assert.equal(user.last_login_at, null);
        assert.equal(user.must_change_password, false);
        assert.equal(user.token_version, 0);
        assert.ok(user.email === email && user.password_hash === hash);
        const passwords = new PasswordService();
        assert.ok(await passwords.compare(password, user.password_hash));
        assert.equal(await passwords.compare(randomUUID(), user.password_hash), false);
        const { rowCount } = await pool.query(`SELECT 1 FROM users u JOIN role_permissions rp ON rp.role_id=u.role_id
            JOIN permissions p ON p.id=rp.permission_id WHERE u.id=$1 AND p.code='tenant:create'`, [user.id]);
        assert.equal(rowCount, 1);
    });
    await t.test("duplicate administrator fails with the existing unique violation and leaves the account intact", async () => {
        const original = await users();
        assert.deepEqual(admin(email, await bcrypt.hash(randomUUID(), 10)), { status: 1, missing: false, duplicate: true });
        assert.ok(JSON.stringify(await users()) === JSON.stringify(original));
        assert.deepEqual(await grants(), seeded);
    });
});

test("SUPER_ADMIN retains seeded permissions across upgrade to migration 060", async t => {
    const { migrate, permissions, grants } = await fixture(t);
    await migrate("(016|02[5-9]|03[0-9]|04[0-9]|05[0-9]|060|066|067|068|069|070)_.*");
    permissions();
    const original = adminCodes(await grants());
    assert.ok(original.includes("tenant:create"));
    await migrate("(016|066|067|068|069|070)_.*");
    assert.deepEqual(adminCodes(await grants()), original);
});
