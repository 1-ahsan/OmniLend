# Database design through migration 056

[Identity ERD](../diagrams/entity-relationship/identity.drawio) · [Guarantee ERD](../diagrams/entity-relationship/guarantees.drawio) · [Integration](module-integration.md)

ERDs project selected physical keys and columns. Repeated parent boxes represent the same relation. Tenant-qualified references include tenant ID to prevent linking another tenant's people, actors or sales.

## Identity and Customer

[001](../../../services/database/migrations/001_create_initial.js) defines the original Customer and sale tables. [043](../../../services/database/migrations/043_person_identity_foundation.js) introduces `persons` with UUID primary key, unique tenant/ID and tenant/CNIC lookup pairs, tenant FK and tenant-qualified creator and optional updater. Name, phone, address, encrypted CNIC and lookup are mandatory. The name index orders tenant, lowercase name and ID. Version starts at one. Phones have a digit check and income is nullable `numeric(12,2)` from zero to 9999999999.99. See [validation](business-rules.md#permanent-resolution).

CNIC ciphertext is 41 bytes with positive encryption version. Lookup is 32 bytes. Other approved profile fields are ordinary columns. `person_key_checks` is a separate global registry keyed by purpose and version with a unique fingerprint and one lookup entry. It is not a per-Person table. [048](../../../services/database/migrations/048_person_correction_foundation.js#L41) prevents changing the three permanent CNIC fields.

[052](../../../services/database/migrations/052_canonical_customer_relationship.js) removes eleven legacy profile columns. Customer retains `id`, `tenant_id`, `created_at`, `person_id`, `established_at`, `established_by`, `established_branch_id` and `established_sale_id`. Each Customer requires one Person and each Person has at most one Customer per tenant. The establishment tuple is immutable. The deferred sale FK allows insertion before its sale. The cutover checks dependencies, actor, branch, approved or completed sale and existing profile agreement. Unlinked, conflicting or plaintext legacy records stop deployment. Follow [Customer rollout notes](../../../services/api/src/modules/identity/customer/README.md) before enabling current writers.

## Guarantor and approval evidence

[045](../../../services/database/migrations/045_guarantor_foundation.js) replaces the initial customer-only Person trigger. At commit a newly inserted Person needs a Customer or Guarantor relationship. A newly linked Customer requires an approved sale matching customer, branch and approving manager user. The original Customer sale check and later sale history are distinct concerns.

A Guarantor has a UUID primary key and unique tenant/Person pair. Each `sale_guarantors` participation has a UUID primary key, unique tenant/sale/Person triple and references the Guarantor by tenant/Person, plus Customer, branch, approver and sale. The deferred `first_guarantee` FK requires a matching first participation. Participation must precede insertion of its sale. Deferred validation checks approved status, distinct buyer, branch and manager. Guarantor and participation updates and deletes are blocked. A sale with guarantees cannot change buyer, branch or manager. The history index starts with tenant and Person, then approval time and ID.

## Adjacent records

- [046](../../../services/database/migrations/046_sale_drafts.js) and [047](../../../services/database/migrations/047_sale_draft_participants.js) key participants by tenant, draft and position. A deferred buyer link requires position zero. The lookup is unique within that draft, not across drafts. Either a permanent Person FK or encrypted provisional data with positive version is required. Removing the draft cascades to its participants.
- [048](../../../services/database/migrations/048_person_correction_foundation.js) provides a partial unique index for pending tenant/Person requests and deferred payload checks. [050](../../../services/database/migrations/050_person_correction_lifecycle_revision.js) revises withdrawal and rejection constraints. See [role migrations](authorization-rbac.md) for 044, 049 and 051.
- [054](../../../services/database/migrations/054_participation_limit_policies.js) governs tenant-wide draft exposure. [055](../../../services/database/migrations/055_tenant_identifiers.js) reserves tenant identifiers separately from Person identity. [056](../../../services/database/migrations/056_subscription_payments.js) supplies the tenant ledger. Neither extends Person verification.
