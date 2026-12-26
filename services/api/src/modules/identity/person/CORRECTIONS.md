# Permanent Person corrections (BE-C4)

[Shared status and preparation reads](../../../../../../docs/person-management/api/persons.md#correction-boundary)

Apply 048 through 052 after 047 before enabling the UI. Follow the [Customer migration prerequisites](../customer/README.md). The API reuses the existing Person lookup and versioned encryption configuration. Keep older encryption keys available while proposals exist. The immutable CNIC trigger also blocks ciphertext replacement, so future CNIC key rotation requires separately authorized maintenance.

Use Bearer authentication and JSON. Responses wrap results in `data`. Treat all responses as private and do not persist review data in browser storage or logs. Tenant, requester and branch come from authentication. A correction is independent of any draft.

## Directory and sale preparation

Use the masked Person directory or POST /api/persons/lookup to resolve a Person. GET /api/persons/:id returns the masked profile and version. Do not send a CNIC in correction input. Provisional participants remain editable using the draft API.

| Method and path | Request | Result |
| --- | --- | --- |
| GET /api/persons/:id/correction-preparation | None | 200 complete approved profile and version for an authorized Operator |
| GET /api/persons/:id/correction-status | None | personId, personVersion, hasPendingCorrection, saleApprovalEligible |
| POST /api/person-corrections | personId, personVersion, changes | 201 pending metadata |
| GET /api/person-corrections | Optional status, page (default 1), limit (1–100, default 20) | 200 metadata array, newest first |
| GET /api/person-corrections/:id | None | 200 authorized detail |
| PATCH /api/person-corrections/:id | version, changes and/or removeChanges | 200 updated metadata |
| POST /api/person-corrections/:id/withdraw | version | 200 withdrawn metadata |
| POST /api/person-corrections/:id/approve | version | 200 approved metadata with resulting Person version |
| POST /api/person-corrections/:id/reject | version, optional reasonCode | 200 rejected metadata |

Metadata contains id, branchId, personId, requestedBy, requestedAt, updatedBy, updatedAt, status, version, personVersion, resolvedBy, resolvedAt and reasonCode. Stored personVersion identifies the base profile. Only the approval response substitutes the resulting version. Refresh the canonical Person after approval.

Example submission

```json
{
  "personId": "00000000-0000-4000-8000-000000000001",
  "personVersion": 1,
  "changes": { "phone": "03001234567", "email": "new@example.test" }
}
```

Name, phone and address must stay populated. Use the JSON keys name, phone and address. Optional fields are fatherName, alternatePhone, email, income, occupation, livingSituation, educationLevel and maritalStatus. Replace or populate optional fields. Null, empty and whitespace-only values are invalid even for optional fields. PATCH merges changes. For example, `{"version":1,"removeChanges":["email"]}` cancels the proposed email change. Keep at least one effective change. Unchanged submissions and edits are rejected.

Omitted, null or blank reasonCode stores SQL NULL. For a nonempty code use one of INACCURATE_INFORMATION, INCOMPLETE_INFORMATION, REQUESTER_UNAVAILABLE or OTHER. No free text. Every edit or decision increments the request version. Approved, rejected and withdrawn requests return metadata only. Never resubmit changes through approval.

## Access and review

All endpoints require person:view and the corresponding person_correction permission. List and detail use view. Reading proposals also requires view_proposal. Every sensitive detail retrieval is audited.

| Role | Queue and detail | Mutations |
| --- | --- | --- |
| Data Operator | Requesting branch metadata and pending changes, full approved profile via preparation | Submit, edit and withdraw any pending proposal in that branch |
| Manager | Requesting branch metadata, pending changes and complete current profile | Approve reviewed version or reject |
| Owner | Tenant-wide metadata only | None |
| Super Admin | None | None |

Preparation requires create and prepare_sensitive. Manager pending detail and approval require review_sensitive and view_proposal. The Manager must retrieve that version before approval. An Operator editing another Operator's proposal becomes updatedBy. requestedBy stays unchanged. Pending status can be checked across the tenant without accessing another branch's proposal.

Both full-profile projections include the read-only CNIC. General Person permissions are unchanged. Sensitive reads are audited before response with Cache-Control no-store. Keep the profile in memory only. Clear review state on navigation, role change or resolution.

Example pending Manager detail (abbreviated)

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000002",
    "status": "pending", "version": 2, "personVersion": 1,
    "current": {"name":"Example","phone":"03001111111","version":1},
    "changes": {"phone":"03001234567"}
  }
}
```

POST approve with `{"version":2}` after review. POST reject with `{"version":2}` or `{"version":2,"reasonCode":"OTHER"}`. Approved, rejected and withdrawn requests are terminal. Refresh current Customer and Guarantor profiles after approval. Successful branch deactivation or soft deletion withdraws pending corrections atomically. Reactivation leaves them withdrawn.

Errors have a message field. Handle 400 for input errors, 401/403 for authentication or permission failures, 404 for unavailable or out-of-scope resources, 409 for pending conflicts, stale versions, missing review, terminal requests or blocked branch closure, and 503 for unavailable protection. On conflict refresh the status and review the latest accessible detail.

## Transaction boundary

Draft preparation uses approved data. The status response describes only the correction prerequisite. Future sale approval must resolve buyer and guarantors again, then call personCorrectionService.assertSaleApprovalEligible(actor, personIds, client, reviewedVersions) inside its PostgreSQL approval transaction. Pass the complete list before acquiring individual Person locks. Supply reviewedVersions as a UUID-to-version object covering every participant (missing or stale versions produce 409). The three-argument compatibility call only returns locked versions. Check returned Person versions against reviewed identities and retain locks through commit. The helper checks approval context, locks Persons in UUID order and rejects tenant-wide pending corrections. It does not approve a sale.

Pending proposal ciphertext is replaced on edit and deleted on resolution. Permanent audit entries retain lifecycle metadata only. Existing backups, PostgreSQL WAL and unrelated encrypted draft history follow their own retention rules.
