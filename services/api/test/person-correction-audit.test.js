import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import PostgresAuditLogRepository from "../src/shared/audit-logging/infrastructure/repositories/PostgresAuditRepository.js";

const criteria = {
    tenantId:"tenant", branchId:"branch", actorUserId:"manager", entityType:"person_correction",
    entityId:"request", action:"person.correction_review_viewed", version:3
};

test("audit evidence rejects missing, idle and failed transactions without querying the pool", async t => {
    const query = t.mock.fn();
    const pool = { query };
    const repository = new PostgresAuditLogRepository(pool);
    for (const client of [undefined, null, pool, { getTransactionStatus:() => "T" },
        ...["I","E",null].map(status => ({ query, getTransactionStatus:() => status }))]) {
        await assert.rejects(repository.hasVersionedEvent(criteria, client), /active transaction/);
    }
    assert.equal(query.mock.callCount(), 0);
});

test("audit evidence uses one supplied-client statement, returns a boolean and propagates errors", async () => {
    const repository = new PostgresAuditLogRepository({ query:() => assert.fail("pool access") });
    for (const rowCount of [0,1]) {
        let calls = 0;
        const client = {
            getTransactionStatus:() => "T",
            async query(sql, params) {
                calls++;
                assert.match(sql, /^SELECT FROM audit_logs[\s\S]+new_values->>'version'=\$7 LIMIT 1$/);
                assert.deepEqual(params, ["tenant","branch","manager","person_correction","request","person.correction_review_viewed","3"]);
                return { rowCount };
            }
        };
        assert.equal(await repository.hasVersionedEvent(criteria, client), rowCount === 1);
        assert.equal(calls, 1);
    }
    const failure = new Error("lookup failed");
    const client = { getTransactionStatus:() => "T", query:async () => { throw failure; } };
    await assert.rejects(repository.hasVersionedEvent(criteria, client), error => error === failure);
});

test("Person has no direct audit storage or concrete audit repository dependency", () => {
    const root = new URL("../src/modules/identity/person/", import.meta.url);
    for (const file of readdirSync(root, { recursive:true }).filter(name => name.endsWith(".js"))) {
        assert.doesNotMatch(readFileSync(new URL(file, root), "utf8"), /audit_logs|PostgresAuditRepository/i, file);
    }
});
