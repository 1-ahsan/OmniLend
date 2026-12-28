# Sale draft API (BE-S1A/B)

Use Bearer authentication and JSON. Draft responses use Cache-Control no-store. Keep profiles out of URLs, browser storage and logs. Tenant, actor and operating branch come from authentication. There is no assignment, automatic expiry, submission or approval endpoint.

| Method and path | Permission | Request | Success |
| --- | --- | --- | --- |
| POST /api/persons/lookup | person:lookup | {cnic} | 200 masked Person or null |
| GET /api/sale-drafts | sale_draft:view | page (default 1), limit (default 20, maximum 100) | 200 array of summaries, newest number first |
| GET /api/sale-drafts/:id | sale_draft:view and person:view | No query fields | 200 summary with buyer and guarantors |
| POST /api/sale-drafts | sale_draft:create and person:lookup | optional buyer, optional guarantors array | 201 receipt |
| PUT /api/sale-drafts/:id | sale_draft:update and person:lookup | version, optional buyer, optional guarantors array | 200 receipt |
| DELETE /api/sale-drafts/:id | sale_draft:discard | JSON object with version | 204 empty |

Success bodies wrap the result in `data`. A receipt contains `id` (UUID), `number` (tenant sequence such as SD-000001) and integer `version` starting at 1. Summaries also include branchId, createdBy, createdAt and updatedAt. Use the UUID for paths.

Managers and Data Operators have all four draft permissions within their active branch. Both can read and edit all provisional fields regardless of creator. Owners have tenant-wide view only and receive masked profiles. Super Admin has no access. Permanent identities always use the Person mask here, even for Managers. Use the existing Person endpoint for separately authorized sensitive access.

## Form flow

Look up each CNIC before saving. Accept 13 digits or the 5-7-1 hyphenated form. Existing results supply id, name, last four phone digits with a masked prefix, and fully masked CNIC. Send an existing identity as `{"personId":"<lookup id>"}` or its exact CNIC alone. If a full valid profile now matches an established CNIC, the stored Person wins and the supplied fields do not update it.

For each new participant send cnic, name, phone and address. Optional Person fields are fatherName, alternatePhone, email, income, occupation, livingSituation, educationLevel and maritalStatus. Phones contain 10–15 digits, with optional leading plus, spaces or hyphens. No participant can appear twice. Save an empty draft with `{}` or save guarantors first by sending just the `guarantors` array in the request object. Omit buyer or use null until assignment. Each supplied participant must be complete or resolve to an existing Person. Buyer remains mandatory for commercial approval.

Example create body using synthetic data

```json
{
  "buyer": {"cnic":"12345-1234567-1","name":"Example Buyer","phone":"03001234567","address":"Example Street"},
  "guarantors": [{"cnic":"12345-1234567-2","name":"Example Guarantor","phone":"03001234568","address":"Example Road"}]
}
```

Detail participants include kind (`existing` or `provisional`). Map existing entries to personId and strip kind from provisional entries before writing. Detail returns `buyer: null` when unassigned and always returns a guarantors array. PUT replaces the entire participant list. Omitting buyer or sending null clears it. Include existing guarantors when adding a buyer. Omitting guarantors clears them. Include the latest version for PUT and DELETE. Confirm discard in the UI. No reason is required.

Send a fresh Idempotency-Key (1–100 visible ASCII characters, no spaces) on each draft mutation. Retry the same request with the same key and unchanged JSON field order. POST and PUT replay the original receipt while the draft exists. Fetch current detail after replay. DELETE also returns 204 for an absent or out-of-scope draft. Discard permanently removes replay records, so retrying an old create after discard can create another draft.

Errors use a message field. Handle 400 for invalid input, 401/403 for authentication or access, 404 for unavailable drafts or identities, 409 for conflicting keys or versions (reload before editing), and 503 for unavailable identity protection.

## Operations and future integration

Apply 046 then 047 together after 045. Migration 057 removes the deferred buyer requirement. Deploy it before enabling incomplete saves. Upgrade all readers before accepting buyerless writes because legacy readers misidentify the first guarantor as buyer. Rollback of 057 fails while buyerless drafts exist. Assign buyers or explicitly discard those drafts before reverting. Rolling back 046–047 deletes draft data. Use the existing PERSON_LOOKUP_KEY_V1 and PERSON_ENCRYPTION_KEY_V<n> (distinct canonical base64 encodings of 32 random bytes), with PERSON_ENCRYPTION_VERSION selecting a positive integer n. Retain previous encryption keys. The lookup key must stay stable. Draft encryption uses a derived AES-256-GCM key and binds tenant, draft, version, participant position and lookup digest. Encrypted audit snapshots use the same context. Audit rows and request fingerprints cascade only from draft deletion. Tenant numbering survives discard.

Future approval must lock the tenant, branch and current draft, check the expected version and branch Manager, re-resolve CNICs and establish relationships only through the approval services. Replace draft participation with approved participation atomically. Count saved and submitted applications and active contracts once per role across the tenant. Exclude completed contracts. The three limits default to unlimited. Only saved drafts currently contribute to enforcement.

For future corrections, store proposed changes separately with the canonical Person version, requester and handling branch. Allow only the handling branch Manager to decide. Recheck version on approval and audit the decision separately from disposable draft history. Continue using the approved profile while pending.

## Permanent corrections (BE-C4)

See [Person corrections](../../identity/person/CORRECTIONS.md) for the correction API and review flow. Continue using the approved profile while a correction is pending. Draft edits and discard do not resolve the correction. A pending correction for the buyer or any guarantor blocks future sale approval across the tenant. Provisional CNIC edits remain subject to the existing draft identity checks.

Use the dedicated correction-preparation endpoint only for authorized correction work. Keep normal draft permanent profiles masked. Refresh correction status and current Person versions after resolution or branch closure. The future approval transaction must check all reviewed versions again. A draft is independent of its participants' correction requests.

## Participation conflicts

POST and PUT enforce [tenant participation limits](../../organization-policies/PARTICIPATION_LIMITS_API.md) after identity resolution. The first violation returns HTTP 409 with exactly these fields.

```json
{"message":"Participation limit exceeded","code":"PARTICIPATION_LIMIT_EXCEEDED","position":1,"category":"guarantor"}
```

Position 0 is the buyer. Position 1 is the first guarantor, followed by the remaining guarantors in submitted order. The lowest violating position wins. At that position the applicable role (customer or guarantor) is checked before combined. No counts or other activity are returned.

Existing participants retain their capacity after reductions. Editing a profile, reordering guarantors, removing participants and discarding remain possible. Changing a role checks its new role limit. Changing identity checks the new role and combined contribution. Failure leaves the original draft and receipt history intact. Successful retries replay their original receipts.

Deactivation retains drafts and participation. Reactivation restores normal authorized access. Successful branch deletion permanently discards that branch's drafts, including their encrypted profiles, receipts and disposable audit history.
