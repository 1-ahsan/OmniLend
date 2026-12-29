import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { DraftParticipation } from "../src/modules/sales/sale-draft/application/DraftParticipation.js";
import { PostgresSaleDraftRepository } from "../src/modules/sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js";

const actor = { tenantId: "tenant-a", branchId: "branch-a", role: "MANAGER" };
const buyer = { position: 0, lookup: Buffer.alloc(32, 1) };
const guarantor = { position: 1, lookup: Buffer.alloc(32, 2) };
const limits = (customer = null, guarantor = null, combined = null) => ({
    maxCustomerParticipation: customer, maxGuarantorParticipation: guarantor, maxCombinedParticipation: combined
});

test("Organization Policies has no draft participant SQL", () => {
    const root = fileURLToPath(new URL("../src/modules/organization-policies/", import.meta.url));
    for (const file of readdirSync(root, { recursive: true })) {
        if (file.endsWith(".js")) assert.doesNotMatch(readFileSync(join(root, file), "utf8"), /sale_draft_participants/i, file);
    }
});

test("Sales counts protected lookups across branches in the actor tenant excluding only the source draft", async () => {
    for (const scope of [actor, { ...actor, branchId: "branch-b" }, { ...actor, tenantId: "tenant-b" }]) {
        const repo = new PostgresSaleDraftRepository(scope, {
            async query(sql, params) {
                assert.match(sql, /FROM sale_draft_participants\s+WHERE tenant_id=\$1\b/i);
                assert.match(sql, /WHERE cnic_lookup=ANY\(\$2::bytea\[\]\)/i);
                assert.match(sql, /draft_id IS DISTINCT FROM \$3::uuid/i);
                assert.doesNotMatch(sql, /branch|encrypted/i);
                assert.doesNotMatch(sql.split(/UNION ALL/i)[0], /person_id/i);
                assert.equal(sql.match(/WHERE s\.tenant_id=\$1\b/gi)?.length, 2);
                assert.deepEqual(params, [scope.tenantId, [buyer.lookup], "source"]);
                return { rows: [{ cnic_lookup: buyer.lookup, customer: "1", guarantor: "2" }] };
            }
        });
        const counts = await repo.counts([buyer.lookup], "source");
        assert.deepEqual(counts.get(buyer.lookup.toString("hex")), { customer: 1, guarantor: 2 });
    }
});

test("each evaluation resolves current limits before counting on the caller transaction", async () => {
    const client = {};
    const calls = [];
    const participation = new DraftParticipation(async (tenant, tx) => {
        assert.equal(tenant, actor.tenantId);
        assert.equal(tx, client);
        calls.push("resolve");
        return limits(1);
    }, (user, tx) => {
        assert.equal(user, actor);
        assert.equal(tx, client);
        return { async counts(lookups, source) {
            assert.deepEqual(lookups, [buyer.lookup]);
            calls.push(source);
            return new Map();
        } };
    });
    await participation.assertDraftMutationAllowed(actor, [], [buyer], undefined, client);
    await participation.assertApprovalAllowed(actor, [buyer], "saved", client);
    assert.deepEqual(calls, ["resolve", undefined, "resolve", "saved"]);
});

test("unlimited policy skips counts while a zero combined limit rejects new participation", async () => {
    let policy = limits();
    let queries = 0;
    const participation = new DraftParticipation(async () => policy, () => ({
        async counts() { queries++; return new Map(); }
    }));
    const create = () => participation.assertDraftMutationAllowed(actor, [], [buyer], undefined, {});
    await create();
    assert.equal(queries, 0);
    policy = limits(null, null, 0);
    await assert.rejects(create(), { statusCode: 409, category: "combined", position: 0 });
    assert.equal(queries, 1);
});

test("reduced limits grandfather unchanged roles but reject role increases and strict approval", async () => {
    const participation = new DraftParticipation(async () => limits(0, 0, 0), () => ({ counts: async () => new Map() }));
    const client = {};
    const previous = [buyer, guarantor];
    const reordered = [{ ...guarantor, position: 2 }, buyer];
    await participation.assertDraftMutationAllowed(actor, previous, reordered, "saved", client);
    await assert.rejects(participation.assertDraftMutationAllowed(actor, previous,
        [{ ...guarantor, position: 0 }], "saved", client), { category: "customer" });
    await assert.rejects(participation.assertApprovalAllowed(actor, reordered, "saved", client), error => {
        assert.equal(error.message, "Participation limit exceeded");
        assert.deepEqual({ ...error }, {
            statusCode: 409, code: "PARTICIPATION_LIMIT_EXCEEDED", position: 0, category: "customer"
        });
        return true;
    });
});

test("guarantor-first saves use guarantor capacity and cannot pass approval without a buyer", async () => {
    const participation = new DraftParticipation(async () => limits(1,1), () => ({
        counts:async () => new Map([[guarantor.lookup.toString("hex"),{customer:1,guarantor:0}]])
    }));
    await participation.assertDraftMutationAllowed(actor,[],[guarantor],undefined,{});
    for (const rows of [[],[guarantor]]) {
        await assert.rejects(participation.assertApprovalAllowed(actor,rows,"saved",{}),
            {statusCode:400,message:"Buyer required for approval"});
    }
});
