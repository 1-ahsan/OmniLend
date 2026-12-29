import { changeDuringWrite } from "./platform-authorization.js";
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { TokenService } from "../src/system-foundations/authentication/infrastructure/security/TokenService.js";
import { runner } from "node-pg-migrate";
import { PostgresUnitOfWork } from "../src/config/PostgresUnitOfWork.js";

test("notification integration", async t => {
    const dir = mkdtempSync(resolve(".notification-test-"));
    const cluster = dir + "/pg";
    execFileSync("initdb", ["-D", cluster, "-U", "postgres", "-A", "trust", "--no-locale", "-E", "UTF8"]);
    execFileSync("pg_ctl", ["-D", cluster, "-l", dir + "/log", "-o",
        `-k '${dir}' -c listen_addresses=''`, "-w", "start"]);
    let server, pool;
    t.after(async () => {
        if (server) server.close();
        await pool?.end();
        execFileSync("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "stop"]);
        rmSync(dir, { recursive: true });
    });

    process.env.DATABASE_URL = "postgresql://postgres@localhost/postgres?host=" + encodeURIComponent(dir);
    process.env.JWT_SECRET = randomUUID();
    const migration = {
        databaseUrl: process.env.DATABASE_URL, dir: resolve("../database/migrations"),
        migrationsTable: "test_migrations", ignorePattern: "(016|033|034|035|036|037|038|039|040|041|042|043|044|045|046|047|048|049|050|051|052|053|054|055|056|057|058|059|060|061|062|063|064|065|066|067|068|069|070|071|072|073|074|075|076|077)_.*", log: () => {}
    };
    await runner({ ...migration, direction: "up" });
    ({ pool } = await import("../src/config/database.js"));
    const { notificationService: service } = await import("../src/shared/notifications/index.js");
    const { default: app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const base = `http://127.0.0.1:${server.address().port}/api/notifications`;
    const tenant = randomUUID(), other = randomUUID();
    await pool.query(`INSERT INTO tenants (id, business_name, owner_name)
        VALUES ($1,'One','A'), ($2,'Two','B')`, [tenant, other]);

    const branch = randomUUID();
    await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$2,'First','A')", [branch,tenant]);
    async function account(tenantId, accountType, role, branchId) {
        const id = randomUUID();
        const employee = ["MANAGER", "DATA_OPERATOR"].includes(role) ? randomUUID() : null;
        if (employee) await pool.query(`INSERT INTO employees(id,tenant_id,branch_id,name,role,designation_id)
            SELECT $1,$2,$3,'Staff',$4::varchar,d.id FROM employee_designations d
            WHERE d.tenant_id=$2 AND d.system_code=CASE WHEN $4::varchar='manager'
                THEN 'BRANCH_MANAGER' ELSE 'DATA_OPERATOR' END`, [employee, tenantId, branchId, role === "MANAGER" ? "manager" : "operator"]);
        await pool.query(`INSERT INTO users(id,tenant_id,email,password_hash,account_type,role_id,employee_id)
            SELECT $1,$2,$3,'unused',$4,id,$6 FROM roles WHERE name = $5`,
            [id,tenantId,id + "@example.test",accountType,role,employee]);
        return { id, tenantId, accountType, token_version: 0, purpose: "access" };
    }
    const owner = await account(tenant, "tenant_owner", "OWNER");
    const manager = await account(tenant, "tenant_manager", "MANAGER");
    const operator = await account(tenant, "tenant_user", "DATA_OPERATOR", branch);
    const outsider = await account(other, "tenant_owner", "OWNER");
    const admin = await account(null, "platform_admin", "SUPER_ADMIN");
    const secondAdmin = await account(null, "platform_admin", "SUPER_ADMIN");
    const event = { tenantId: tenant, recipientUserId: owner.id, type: "notice",
        title: "Update", message: "Review the update", entityType: "item", entityId: randomUUID() };
    async function api(user, path = "", method = "GET", status = 200) {
        const headers = user ? { Authorization: "Bearer " + new TokenService().generateAccessToken(user) } : {};
        const response = await fetch(base + path, { method, headers });
        const body = await response.json();
        assert.equal(response.status, status, JSON.stringify(body));
        return body.data;
    }
    const count = async user => (await api(user, "/unread-count")).unreadCount;

    await t.test("authenticated inbox only, no creation route", async () => {
        await api(null, "", "GET", 401);
        await api(owner, "", "POST", 404);
        await api(owner, "?limit=0", "GET", 400);
    });
    await t.test("caller rollback includes notifications", async () => {
        await assert.rejects(new PostgresUnitOfWork(pool).execute(async client => {
            await service.notify(event, client);
            assert.equal((await client.query("SELECT id FROM notifications")).rowCount, 1);
            throw new Error("rollback test");
        }), /rollback test/);
        assert.equal(await count(owner), 0);
    });
    await t.test("cross-tenant actor and recipient rejection including direct SQL", async () => {
        await assert.rejects(service.notifyMany({ ...event, recipientUserIds: [owner.id, outsider.id] }), { statusCode: 403 });
        await assert.rejects(service.notify({ ...event, actorUserId: outsider.id }), { statusCode: 403 });
        await assert.rejects(pool.query(`INSERT INTO notifications(tenant_id,recipient_user_id,type,title,message)
            VALUES ($1,$2,'test','test','test')`, [tenant, outsider.id]), { code: "23503" });
        assert.equal(await count(owner), 0);
    });
    await t.test("platform delivery requires explicit scope and stays private", async () => {
        const platformEvent = { ...event, tenantId: null, recipientUserId: admin.id };
        await assert.rejects(service.notify(platformEvent));
        await assert.rejects(service.notify({ ...event, platform: true, tenantId: null }));
        const row = await service.notify({ ...platformEvent, platform: true });
        assert.equal(await count(admin), 1);
        assert.equal(await count(secondAdmin), 0);
        await api(owner, "/" + row.id + "/read", "PATCH", 404);
    });
    await t.test("concurrent deduplication, retries and multi-recipient delivery", async () => {
        const keyed = { ...event, deduplicationKey: "event-1" };
        const results = await Promise.all(Array.from({ length: 10 }, () => service.notify(keyed)));
        assert.equal(results.filter(Boolean).length, 1);
        assert.equal(await service.notify(keyed), null);
        const rows = await service.notifyMany({ ...keyed, recipientUserIds: [owner.id, operator.id, manager.id] });
        assert.equal(rows.length, 2);
        for (const user of [owner, operator, manager]) assert.equal(await count(user), 1);
    });
    await t.test("pagination, isolation, unread filters and idempotent reads", async () => {
        const row = await service.notify(event);
        const first = await api(owner, "?page=1&limit=1");
        assert.equal(first.items[0].id, row.id);
        assert.equal("entity_id" in first.items[0], false);
        assert.notEqual((await api(owner, "?page=2&limit=1")).items[0].id, row.id);
        const path = "/" + row.id + "/read";
        for (const user of [manager, outsider, admin]) await api(user, path, "PATCH", 404);
        assert.equal(await count(outsider), 0);
        const read = await api(owner, path, "PATCH");
        assert.deepEqual(await api(owner, path, "PATCH"), read);
        assert.equal((await api(owner, "?unread=true")).items.length, 1);
        assert.equal((await api(owner, "?unread=false")).items[0].id, row.id);
        assert.equal((await api(owner, "/read-all", "PATCH")).updated, 1);
        assert.equal((await api(owner, "/read-all", "PATCH")).updated, 0);
        assert.equal(await count(owner), 0);
        assert.equal(await count(manager), 1);
        assert.equal(await count(admin), 1);
    });
    await t.test("only a JSON boolean true marks an inbox alert important", async () => {
        const alert = await service.notify({ ...event, metadata: { important: true } });
        const findAlert = async () => (await api(owner)).items.find(item => item.id === alert.id);
        const item = await findAlert();
        assert.equal(item.important, true);
        assert.deepEqual(Object.keys(item).sort(),
            ["created_at", "id", "important", "message", "read_at", "title", "type"]);
        assert.equal((await api(outsider)).items.some(n => n.id === alert.id), false);
        for (const metadata of [{}, ...[false, null, "true", "bad", 1, [], {}].map(important => ({ important }))]) {
            await pool.query("UPDATE notifications SET metadata=$1 WHERE id=$2", [metadata, alert.id]);
            assert.deepEqual(await findAlert(), { ...item, important: false });
        }
    });
    await t.test("read state rechecks grants and sessions and isolates platform recipients", async () => {
        const platform = { ...event, platform:true, tenantId:null, recipientUserId:secondAdmin.id };
        const alert = await service.notify(platform);
        const path = "/" + alert.id + "/read";
        await api(admin,path,"PATCH",404);
        await changeDuringWrite(pool,secondAdmin.id,() => api(secondAdmin,path,"PATCH",403),"notification:own");
        assert.equal(await count(secondAdmin),1);
        const read = await api(secondAdmin,path,"PATCH");
        assert.deepEqual(await api(secondAdmin,path,"PATCH"),read);
        await service.notify(platform);
        const otherCount = await count(admin);
        await changeDuringWrite(pool,secondAdmin.id,() => api(secondAdmin,"/read-all","PATCH",401));
        secondAdmin.token_version++;
        assert.equal(await count(secondAdmin),1);
        assert.equal((await api(secondAdmin,"/read-all","PATCH")).updated,1);
        assert.equal(await count(admin),otherCount);
        const own = await service.notify(event);
        const before = await count(owner);
        await changeDuringWrite(pool,owner.id,() => api(owner,"/read-all","PATCH",403),"notification:own");
        await changeDuringWrite(pool,owner.id,() => api(owner,"/"+own.id+"/read","PATCH",401));
        owner.token_version++;
        assert.equal(await count(owner),before);
        assert.equal((await api(owner,"/read-all","PATCH")).updated,before);
    });
    await t.test("read-state failures after UPDATE roll back both platform and tenant inboxes", async t => {
        const alert = await service.notify({ ...event, platform:true, tenantId:null, recipientUserId:admin.id });
        await service.notify(event);
        for (const [user,path,method] of [[admin,"/"+alert.id+"/read","markRead"], [owner,"/read-all","markAllRead"]]) {
            const before = await count(user);
            const original = service.repository[method];
            let changed = false;
            t.mock.method(service.repository,method,async function (...args) {
                const result = await original.apply(this,args);
                changed = Boolean(result);
                throw new Error("Simulated failure after read-state update");
            });
            await api(user,path,"PATCH",500);
            assert.ok(changed);
            assert.equal(await count(user),before);
        }
    });
    await t.test("migration rollback", async () => {
        await runner({ ...migration, direction: "down", count: 16 });
        assert.equal((await pool.query("SELECT to_regclass('notifications') AS relation")).rows[0].relation, null);
    });
});
