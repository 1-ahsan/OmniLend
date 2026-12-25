import test from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { IdentityKeys } from "../src/modules/identity/person/infrastructure/IdentityKeys.js";
import { CorrectionKeys } from "../src/modules/identity/person/infrastructure/CorrectionKeys.js";
import { PostgresPersonRepository } from "../src/modules/identity/person/infrastructure/PostgresPersonRepository.js";
import { DraftKeys } from "../src/modules/sales/sale-draft/infrastructure/DraftKeys.js";

const tenant = "test-tenant";
const id = "test-person";
const cnic = "0000000000000";
const request = { branchId: "branch", personId: id, id: "change", version: 3, personVersion: 4 };
const changes = { name: "Synthetic α" };
const profile = { cnic, ...changes };
const unavailable = subject => ({ statusCode: 503, message: subject + " protection unavailable" });
const mac = (key, value) => createHmac("sha256", key).update(value).digest();

function fixture(t) {
    const lookup = randomBytes(32);
    const first = randomBytes(32);
    const second = randomBytes(32);
    const previous = process.env;
    t.after(() => { process.env = previous; });
    process.env = {
        PERSON_LOOKUP_KEY_V1: lookup.toString("base64"),
        PERSON_ENCRYPTION_VERSION: "1",
        PERSON_ENCRYPTION_KEY_V1: first.toString("base64"),
        PERSON_ENCRYPTION_KEY_V2: second.toString("base64")
    };
    const index = mac(lookup, tenant + ":" + cnic);
    const scope = [tenant, "draft", 5, 0, index.toString("hex")];
    const digest = (...values) => mac(lookup, JSON.stringify(["sale-draft", ...values]));
    return { lookup, first, second, index, scope, digest };
}

// Decode independently so matching changes to both readers and writers cannot hide format drift.
function readFrame(frame, key, aad, expected) {
    assert.ok(Buffer.isBuffer(frame));
    assert.equal(frame.length, 12 + Buffer.byteLength(expected) + 16);
    const cipher = createDecipheriv("aes-256-gcm", key, frame.subarray(0, 12));
    cipher.setAAD(aad);
    cipher.setAuthTag(frame.subarray(-16));
    assert.equal(Buffer.concat([cipher.update(frame.subarray(12, -16)), cipher.final()]).toString(), expected);
}

test("identity lookup and pinned fingerprints preserve tenant, purpose and key version", t => {
    const { lookup, first, second, index } = fixture(t);
    const check = key => mac(key, "OmniLend/person/key-check");
    for (const [version, secret] of [[1, first], [2, second]]) {
        process.env.PERSON_ENCRYPTION_VERSION = String(version);
        for (const keys of [new IdentityKeys(), new CorrectionKeys()]) {
            assert.deepEqual(keys.lookup(tenant, cnic), index);
            assert.deepEqual(keys.lookup("other", cnic), mac(lookup, "other:" + cnic));
            assert.deepEqual(keys.checks(), [["lookup", 1, check(lookup)], ["encryption", version, check(secret)]]);
        }
    }
});

test("draft request fingerprints and idempotency keys preserve argument order and JSON encoding", t => {
    const { digest } = fixture(t);
    const drafts = new DraftKeys();
    for (const args of [
        ["key", tenant, "branch", "synthetic-token"],
        ["request", tenant, "create", undefined, { participants: [profile] }],
        ["request", tenant, "update", "draft", { version: 5, participants: [profile] }]
    ]) {
        assert.deepEqual(drafts.digest(...args), digest(...args));
    }
});

test("person, correction and draft frames retain authenticated serialization and historical reads", t => {
    const { first, second, index, scope, digest } = fixture(t);
    for (const [version, secret] of [[1, first], [2, second]]) {
        process.env.PERSON_ENCRYPTION_VERSION = String(version);
        const encrypted = new IdentityKeys().seal(tenant, id, cnic);
        const correction = new CorrectionKeys().protect(tenant, request, changes);
        const draft = new DraftKeys().protect(scope, profile);
        readFrame(encrypted, secret, Buffer.from([tenant, id, version].join(":")), cnic);
        readFrame(correction, mac(secret, "OmniLend/person/correction"),
            Buffer.from([tenant, "branch", id, "change", 3, 4, version].join(":")), JSON.stringify(changes));
        readFrame(draft, mac(secret, "OmniLend/sale-draft/profile"), digest(...scope, version), JSON.stringify(profile));

        process.env.PERSON_ENCRYPTION_VERSION = "2";
        const row = { id, encrypted, encryptionVersion: version, lookup: index };
        assert.equal(new IdentityKeys().open(tenant, row), cnic);
        assert.equal(new CorrectionKeys().open(tenant, row), cnic);
        assert.deepEqual(new CorrectionKeys().reveal(tenant, request, { encrypted: correction, version }), changes);
        assert.deepEqual(new DraftKeys().reveal(scope, { encrypted: draft, encryptionVersion: version }), profile);
    }
});

test("key constructors reject missing, malformed, noncanonical and reused configuration", t => {
    const { first } = fixture(t);
    const valid = process.env;
    for (const override of [
        ...[undefined, "0", "-1", "1.5", "2147483648", "3"].map(PERSON_ENCRYPTION_VERSION => ({ PERSON_ENCRYPTION_VERSION })),
        { PERSON_LOOKUP_KEY_V1: undefined },
        { PERSON_ENCRYPTION_KEY_V1: undefined },
        { PERSON_LOOKUP_KEY_V1: first.toString("base64") },
        { PERSON_ENCRYPTION_KEY_V1: "invalid" },
        { PERSON_LOOKUP_KEY_V1: "A".repeat(42) + "B=" }
    ]) {
        process.env = { ...valid, ...override };
        for (const Keys of [IdentityKeys, CorrectionKeys, DraftKeys]) {
            assert.throws(() => new Keys(), unavailable("Identity"));
        }
    }
});

test("identity protection rejects mismatched records, tenants, lookup and participant bindings", t => {
    const { index, scope } = fixture(t);
    const person = new IdentityKeys();
    const row = { id, encrypted: person.seal(tenant, id, cnic), lookup: index, encryptionVersion: 1 };
    assert.throws(() => person.open("other", row), unavailable("Identity"));
    for (const override of [{ id: "other" }, { lookup: Buffer.alloc(32) }, { encryptionVersion: 2 }]) {
        assert.throws(() => person.open(tenant, { ...row, ...override }), unavailable("Identity"));
    }
    const corrections = new CorrectionKeys();
    const payload = { encrypted: corrections.protect(tenant, request, changes), version: 1 };
    assert.throws(() => corrections.reveal("other", request, payload), unavailable("Correction"));
    for (const field of Object.keys(request)) {
        const other = { ...request, [field]: "other" };
        assert.throws(() => corrections.reveal(tenant, other, payload), unavailable("Correction"));
    }
    const drafts = new DraftKeys();
    const participant = { encrypted: drafts.protect(scope, profile), encryptionVersion: 1 };
    for (const i of scope.keys()) {
        const other = [...scope];
        other[i] = "other";
        assert.throws(() => drafts.reveal(other, participant), unavailable("Draft"));
    }
});

test("protected reads retain specific 503 errors for damaged frames and missing historical keys", t => {
    const { index, scope } = fixture(t);
    const cases = [
        ["Identity", new IdentityKeys().seal(tenant, id, cnic),
            encrypted => new IdentityKeys().open(tenant, { id, encrypted, lookup: index, encryptionVersion: 1 })],
        ["Correction", new CorrectionKeys().protect(tenant, request, changes),
            encrypted => new CorrectionKeys().reveal(tenant, request, { encrypted, version: 1 })],
        ["Draft", new DraftKeys().protect(scope, profile),
            encrypted => new DraftKeys().reveal(scope, { encrypted, encryptionVersion: 1 })]
    ];
    process.env.PERSON_ENCRYPTION_VERSION = "2";
    for (const [subject, frame, read] of cases) {
        for (const offset of [0, 12, frame.length - 1]) {
            const damaged = Buffer.from(frame);
            damaged[offset] ^= 1;
            assert.throws(() => read(damaged), unavailable(subject));
        }
    }
    delete process.env.PERSON_ENCRYPTION_KEY_V1;
    for (const [subject, frame, read] of cases) {
        assert.throws(() => read(frame), unavailable(subject));
    }
});

test("draft protection excludes Person operations and keeps per-instance key state", t => {
    fixture(t);
    const drafts = new DraftKeys();
    assert.equal(drafts instanceof IdentityKeys, false);
    for (const name of ["open", "seal", "lookup", "checks"]) assert.equal(name in drafts, false);
    const person = new IdentityKeys();
    const correction = new CorrectionKeys();
    const expected = correction.checks();
    const digest = drafts.digest("key", tenant);
    person.lookupKey.fill(0);
    person.encryptionKey.fill(0);
    assert.deepEqual(correction.checks(), expected);
    assert.deepEqual(new IdentityKeys().checks(), expected);
    assert.deepEqual(drafts.digest("key", tenant), digest);
    assert.deepEqual(new DraftKeys().digest("key", tenant), digest);
});

test("versioned key reads remain live while active Person fingerprints stay pinned per instance", t => {
    const { first, second } = fixture(t);
    const person = new IdentityKeys();
    const correction = new CorrectionKeys();
    const drafts = new DraftKeys();
    const checks = person.checks();
    for (const secret of [first, second]) {
        process.env.PERSON_ENCRYPTION_KEY_V1 = secret.toString("base64");
        assert.deepEqual(person.encryption(1), secret);
        assert.deepEqual(person.checks(), checks);
        assert.deepEqual(correction.payloadKey(1), mac(secret, "OmniLend/person/correction"));
        assert.deepEqual(drafts.profileKey(1), mac(secret, "OmniLend/sale-draft/profile"));
    }
    process.env.PERSON_ENCRYPTION_KEY_V1 = process.env.PERSON_LOOKUP_KEY_V1;
    assert.throws(() => person.encryption(1), unavailable("Identity"));
    assert.throws(() => correction.payloadKey(1), unavailable("Identity"));
    assert.throws(() => drafts.profileKey(1), unavailable("Identity"));
});

test("configuration validates version before lookup before encryption and rejects wrong lengths", t => {
    fixture(t);
    const valid = process.env;
    for (const Keys of [IdentityKeys, CorrectionKeys, DraftKeys]) {
        for (const [field, value, expected] of [
            ["PERSON_ENCRYPTION_VERSION", "0", ["PERSON_ENCRYPTION_VERSION"]],
            ["PERSON_LOOKUP_KEY_V1", randomBytes(31).toString("base64"),
                ["PERSON_ENCRYPTION_VERSION", "PERSON_LOOKUP_KEY_V1"]],
            ["PERSON_ENCRYPTION_KEY_V1", randomBytes(33).toString("base64"),
                ["PERSON_ENCRYPTION_VERSION", "PERSON_LOOKUP_KEY_V1", "PERSON_ENCRYPTION_KEY_V1"]]
        ]) {
            const reads = [];
            process.env = new Proxy({ ...valid, [field]: value }, {
                get(target, name) {
                    if (String(name).startsWith("PERSON_")) reads.push(name);
                    return target[name];
                }
            });
            assert.throws(() => new Keys(), unavailable("Identity"));
            process.env = valid;
            assert.deepEqual(reads, expected);
        }
    }
});

test("Person repository rejects mismatched lookup and encryption fingerprints", async t => {
    fixture(t);
    const pinned = new IdentityKeys().checks();
    const repository = new PostgresPersonRepository({
        async query(sql, [purpose, version, fingerprint]) {
            const entry = pinned.find(([p, v]) => p === purpose && v === version);
            return { rowCount: 1, rows: [{ valid: entry[2].equals(fingerprint) }] };
        }
    });
    await repository.checkKeys(new CorrectionKeys().checks());
    for (const field of ["PERSON_LOOKUP_KEY_V1", "PERSON_ENCRYPTION_KEY_V1"]) {
        const previous = process.env[field];
        process.env[field] = randomBytes(32).toString("base64");
        await assert.rejects(repository.checkKeys(new IdentityKeys().checks()), unavailable("Identity"));
        process.env[field] = previous;
    }
});
