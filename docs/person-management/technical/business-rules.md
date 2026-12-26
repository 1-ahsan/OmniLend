# Identity and lifecycle rules

[API inventory](../README.md#inventory) · [Domain validator](../../../services/api/src/modules/identity/person/domain/Person.js) · [Storage](database-design.md)

## Canonical identity

CNIC is a string. Trim surrounding whitespace, accept 13 ASCII digits or the exact five-seven-one hyphen grouping, remove the two hyphens and keep leading zeros. Reject internal spaces and other punctuation. Lookup uses a tenant-bound protected index. The same CNIC in another tenant represents a separate identity. Within a tenant, all branches share a permanent Person. Different names, phone numbers or email addresses are not separate uniqueness keys.

This is format and consistency validation. No government verification, checksum decision, document upload, biometric match, evidence review flag or verified status is provided by these APIs. Approval evidence establishes a business relationship. It does not certify the identity document.

## Permanent resolution

[ResolvePerson](../../../services/api/src/modules/identity/person/application/usecases/ResolvePerson.js) is an internal approval operation. It supports these two inputs.

- Existing reference `{personId, version}` only. An exact current version and readable identity are required. A missing or stale reference gives 409.
- Complete profile including CNIC. If found, every non-null normalized input must match the stored value. A conflict gives 409. Omitted optional values do not clear stored fields. On a miss insert a new Person subject to a qualifying relationship and approved sale before commit.

Example internal input using synthetic values

```json
{"cnic":"0000000000000","name":"Example Person","phone":"0300 0000000","address":"Example Road","income":"25000.50"}
```

| Fields | Validation |
| --- | --- |
| `name`, `fatherName` | Name required. Maximum 150 each. |
| `phone`, `alternatePhone` | Primary required. Up to 30 characters before removing single spaces or hyphens between digit groups. Optional leading plus and 10–15 digits after normalization. |
| `address`, `email` | Address required up to 500. Optional email up to 255 with a basic local, domain and dot pattern, lowercased. |
| `occupation`, `livingSituation`, `educationLevel`, `maritalStatus` | Optional text, up to 100 each except marital status up to 30. |
| `income` | Optional number or decimal string, zero allowed, up to ten whole digits and two fractional digits. Formatted to two places. Null or empty string means absent. |

Text limits use trimmed JavaScript string length. Blank optional text becomes null. Embedded NUL and unknown fields are rejected. A name is free text, visible even in masked results. Keep secrets and identifiers out of display fields.

## Provisional participants

[Draft participants](../../../services/api/src/modules/sales/sale-draft/application/DraftParticipants.js) use the same normalized identity lookup. A Person ID or exact CNIC can select an existing record. Unknown CNIC requires a complete profile. Existing matches take precedence over incoming profile details without applying or comparing edits. A nonexistent explicit Person ID gives 404. Position zero is buyer. Later positions are guarantors. Repeated identities across positions are refused, including mixed ID and CNIC references.

Unmatched profiles stay encrypted with the draft. Authorized branch staff can edit provisional details, including CNIC. Owners see masked draft participants. Reopening the draft can display an existing masked Person if another operation has since established that identity. A read does not rewrite the stored participant. Saving or discarding a draft does not create or remove permanent roles. See [Sale Drafts](../../../services/api/src/modules/sales/sale-draft/README.md) and [participation limits](../../organization-policies/api/participation-limits.md).

## Current profile and history

No direct permanent update, merge, deletion, activation or CNIC change is exposed. [Person Corrections](../../../services/api/src/modules/identity/person/CORRECTIONS.md) keep proposed non-CNIC changes separate until approval. Only one pending request per Person and tenant is allowed. Approval requires current Person and request versions plus evidence of the manager's review of that proposal version. It updates the approved profile and increments its version. Pending changes do not replace the approved directory record.

The two roles can coexist. A buyer cannot guarantee their own sale. Historical links identify people and transactions, while profile reads show current approved details. No immutable full-profile snapshot is returned by these relationship reads.
