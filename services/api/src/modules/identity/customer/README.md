# Customer relationships

[Customer reads and internal establishment](../../../../../../docs/person-management/api/customers.md)

After migration 052, customers contains only id, tenant_id, person_id, created_at, established_at, established_by, established_branch_id and established_sale_id. The tenant and Person pair is unique. A deferred database check requires the establishing sale, Customer, branch and approving Manager to agree. The link and establishment metadata are immutable.

GET /api/customers/:id continues to require authenticated Customer and Person access. The response is {"data":{"id":"…","establishedAt":"…","person":{"id":"…","name":"Example","phone":"***4567","cnic":"*****-*******-*","version":2}}}. Resolve current profiles from Person for both Customer and Guarantor views. Keep transaction history and identifiers unchanged.

## Deployment

Back up and verify restoration before any development rollout. Pause writes and coordinate the API cutover with migrations 048 through 052. The previous API inserts a Customer name and the revised API expects a relationship-only schema. Do not mix these writers.

052 locks the affected data, checks expected dependencies, validates tenant-scoped links to Persons, branches, establishing actors and approved or completed sales, and compares all populated legacy fields. Unlinked rows, plaintext CNIC, missing evidence of establishment, mismatches or unexpected dependencies stop migration. Resolve exceptions through a separately authorized review. Never create placeholder Persons or approvals.

Rollback restores legacy column definitions and reconstructs only the required name from the current Person. Exact prior optional column contents require the verified backup. Retain backups under existing access and retention controls.
