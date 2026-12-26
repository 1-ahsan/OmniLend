# Organization management — Database design and deployment

[Guide index](../README.md) · [Branch API](../api/branches.md) · [Transaction boundaries](module-integration.md) · [Payment contract](../api/tenants.md)

## Storage and retention

| Relation | Integrity and retention |
| --- | --- |
| `tenants` | UUID primary key, profile, package, status, `subscription_due DATE`, JSONB addons and timestamps. [001](../../../services/database/migrations/001_create_initial.js) defines the base table. [006](../../../services/database/migrations/006_change_tenants.js) requires both reason and timestamp for suspension. [010](../../../services/database/migrations/010_Tenant_overview.js) adds nullable `deleted_at TIMESTAMP`. |
| `users` | The owner has a tenant ID and no employee ID. [002](../../../services/database/migrations/002_create_user.js) independently reserves lowercase login email. [024](../../../services/database/migrations/024_account_lifecycle_security.js) provides `token_version`. Deletion increments versions without changing password hashes, account IDs or account statuses. |
| `audit_logs` | [013](../../../services/database/migrations/013_update_productStructure.js) references the target tenant with delete restriction. Actor and branch are independent foreign keys. Tenant actions use the platform user's ID and a null branch. |
| `subscription_payments` | [056](../../../services/database/migrations/056_subscription_payments.js) creates a permanent row per committed payment, including payments without a retry key. Tenant and actor foreign keys restrict physical deletion. |

### Identifier reservation

[055](../../../services/database/migrations/055_tenant_identifiers.js) creates two unique expression indexes on the entire tenant table.

| Index | Indexed value |
| --- | --- |
| `uq_tenants_email_normalized` | `lower(trim(email))` |
| `uq_tenants_cnic_canonical` | `regexp_replace(owner_cnic, '[^0-9]', '', 'g')` |

The [repository](../../../services/api/src/modules/organization-management/tenant/infrastructure/repositories/PostgresTenantRepository.js) hides deleted rows in operational searches. Reservation queries include them and exclude only the edited tenant during profile changes. Application checks give early feedback. Indexes resolve concurrent claims, with known uniqueness errors mapped to 409. The login email constraint can independently reject owner creation.

The indexes reserve current non-null values. They do not keep an archive of identifiers replaced before deletion. Multiple legacy nulls remain possible. API registration requires both identifiers.

### Subscription ledger

| Columns | Contract |
| --- | --- |
| `id`, `tenant_id`, `actor_user_id`, `created_at` | Generated UUID, target tenant, recording platform user, server timestamp with time zone |
| `amount` | Positive `NUMERIC(12,2)` excluding NaN. The API rejects excess precision before PostgreSQL can round it. |
| `payment_date`, `previous_due_date`, `new_due_date` | Finite calendar dates. Previous due date can be null. Otherwise the new date must be strictly later. |
| `idempotency_key`, `request_hash`, `response_data` | All null for an unkeyed payment. A keyed payment stores a case-sensitive key, payload digest and original tenant object as JSONB. Unique per tenant and key. |

A statement trigger rejects UPDATE, DELETE and TRUNCATE. The down migration refuses to discard a populated ledger. No payment edit, reversal, deletion or history endpoint exists. Earlier due-date changes cannot reconstruct missing historical payment amounts. Treat keyed snapshots as sensitive profile data, including contact information, CNIC and possible suspension details. Access to backups and ledger queries needs the same care as tenant records.

## Deployment checklist

1. Confirm the target environment, backup and migration history. For a fresh install apply the production migration sequence through 056, omitting the development-only [016 fixture](../../../services/database/migrations/016_create_test_employees.js). From 054 apply 055 then 056 before enabling the updated API.
2. Check both index expressions for duplicate non-null values across all tenants, including deleted rows. Group by each expression and flag counts above one. Plan for write blocking during index creation. A collision stops 055. Resolve ownership explicitly before retrying. The migration never merges or rewrites records.
3. Verify `OWNER`, `SUPER_ADMIN`, the platform login, [seed 005](../../../services/database/seeds/005_settingPermissions.js) grants and the overview grant from 010. Confirm the [eight permission codes](../api/tenants.md) in the target environment.
4. Configure normal authentication, credential expiry and approved admin origins. Deploy the matching API and employee transfer worker. Verify date serialization in the deployed time zone and test a keyed retry in an isolated environment.

The [fresh installation](../../../services/api/test/admin-bootstrap.test.js) and [054 upgrade](../../../services/api/test/tenant-subscription.test.js) tests use private databases. Their results do not establish whether a deployment has conflicting identifiers.

## Branch storage and integrity

| Source | Database behavior |
| --- | --- |
| [001](../../../services/database/migrations/001_create_initial.js) | UUID branch key, restricted tenant foreign key and unique pairs `(tenant_id, id)` and `(tenant_id, code)`. Code uniqueness covers deleted rows. The API disallows code changes. The unique constraint alone does not enforce immutability. |
| [011](../../../services/database/migrations/011_update_branchesTable.js) | Status defaults to `active` and permits `inactive`. Nullable `deleted_at` records removal independently of status. The branch retains its identity and historical references. |
| [004](../../../services/database/migrations/004_create_RBAC_tables.js) and [031](../../../services/database/migrations/031_restore_owner_branch_create.js) | Branch permissions and restoration of the OWNER creation grant. Effective permissions remain subject to the owner-only router check. |
| [026](../../../services/database/migrations/026_employee_salary_and_designation_history.js) | The `protect_active_branch` trigger guards transitions from a live active branch. The `active_employee_assignment` constraint error maps to HTTP 409. |
| [046](../../../services/database/migrations/046_sale_drafts.js) and [047](../../../services/database/migrations/047_sale_draft_participants.js) | Deleting a sale draft cascades to its request receipts, draft audit and participants. Soft-deleting a branch alone does not cause these cascades. The application explicitly discards its drafts. |
| [048](../../../services/database/migrations/048_person_correction_foundation.js) | The `branch_pending_corrections` trigger rejects closure when a pending request remains. The API maps `pending_branch_corrections` to 409. |

The [branch repository](../../../services/api/src/modules/organization-management/branch/infrastructure/repositories/PostgresBranchRepository.js) scopes branch reads and writes by tenant, filters deleted rows and uses `ON CONFLICT (tenant_id, code) DO NOTHING` on creation. A missing insert result signals a code collision. The [capacity and closure rules](business-rules.md#branch-capacity-and-identity) describe how the application uses these constraints.

## Manager storage and integrity

The [manager read model](../../../services/api/src/modules/organization-management/manager/infrastructure/repositories/PostgresManagerRepository.js) selects tenant employees with role `manager`. It left joins non-deleted manager users on both tenant and employee ID. Preserve this distinction when investigating missing or locked accounts.

| Migrations | Relevant guarantees |
| --- | --- |
| [004](../../../services/database/migrations/004_create_RBAC_tables.js) and [024](../../../services/database/migrations/024_account_lifecycle_security.js) | Manager grants, temporary credential expiry and session version triggers. Changing account status or password, or employee branch, role or employment invalidates prior sessions. A seeded delete permission has no manager DELETE route. |
| [018](../../../services/database/migrations/018_create_employee_designations.js), [019](../../../services/database/migrations/019_create_salary_policies.js), [020](../../../services/database/migrations/020_create_manager_limit_policies.js) and [029](../../../services/database/migrations/029_manager_limit_defaults.js) | Designations and effective salary and capacity records. Cancelled future manager limits retain history with an empty effective interval. |
| [025](../../../services/database/migrations/025_employee_foundation.js) and [026](../../../services/database/migrations/026_employee_salary_and_designation_history.js) | Assignment and employment history, salary and designation changes and employee grants. One open branch assignment per employee. |
| [027](../../../services/database/migrations/027_employee_transfers.js) | A partial unique index allows one pending transfer per tenant and employee. The owner transfer grant covers scheduling, cancellation and initial assignment. |

## Employee records and history

[001](../../../services/database/migrations/001_create_initial.js) defines employee UUIDs, tenant-scoped CNIC uniqueness, a composite branch reference and nonnegative `NUMERIC(12,2)` salary and bonus. [007](../../../services/database/migrations/007_update_manager_role.js) permits null assignment only for managers. [025](../../../services/database/migrations/025_employee_foundation.js) rejects employee deletion and guards designation scope and role on assignment changes. Employment transitions retain the same employee ID.

| GET suffix | Stored record and ordering |
| --- | --- |
| `history` | Previous and new status, actor, reason and `effective_at` descending |
| `branch-history` | Branch, actor, reason, `effective_from` descending and exclusive `effective_to`. Overlap is prohibited. Null end denotes the open period. |
| `salary-history` | Previous and new salary, policy ID and source, branch, actor, reason and `effective_at` descending |
| `designation-history` | Previous and new designation IDs, branch, actor, reason and `effective_at` descending |

[026](../../../services/database/migrations/026_employee_salary_and_designation_history.js) preserves salary and designation events. [028](../../../services/database/migrations/028_salary_defaults.js) permits a system decision without a policy ID. Migration baselines can lack actor and prior values. Employment, salary and designation events are retained. Closing an assignment sets its end without replacing its start.

The [repository](../../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js) first requires a visible employee. Owners see tenant history. Managers see salary, designation and branch records for their branch and employment events whose timestamp falls in that branch’s assignment periods. [Transfer records](employee-transfers.md) are owner-only.

## Physical relationship map

[Overview](../diagrams/entity-relationship/organization-management-overview.drawio) · [Tenants and ledger](../diagrams/entity-relationship/tenants-branches-payments.drawio) · [Employees and accounts](../diagrams/entity-relationship/employees-user-accounts.drawio) · [History and transfers](../diagrams/entity-relationship/employee-histories-transfers.drawio)

The editable diagrams show selected physical columns and foreign keys through 056. UUID `id` is the primary key except in the grant junction. A fork means many, a circle permits zero and a double bar requires exactly one. Read each marker as the number of records at that end for one record at the opposite end. The matrix includes links omitted from the drawings for space.

| Parent → referencing rows | Cardinality and scope |
| --- | --- |
| Tenant → branches and subscription payments | Zero or more of either per tenant. Each row requires one tenant. Payments also require an actor by `users.id`. The platform actor has no tenant membership. No payment FK points to a branch. |
| Tenant → designations and salary policies | Each policy and designation has one tenant. Optional branch scope on a designation and optional designation scope on a salary policy use composite tenant keys. Creator references include tenant. See [018](../../../services/database/migrations/018_create_employee_designations.js) and [019](../../../services/database/migrations/019_create_salary_policies.js). |
| Branch and designation → employees | Each may have many employees. A branch is optional only for managers. Designation can be null for unresolved or owner records. A terminating user can be referenced by many employees through `(tenant_id, terminated_by)`. A manager has no separate physical table. |
| Employee → login | Zero or one linked account via `(tenant_id, employee_id)`. The partial unique index applies whenever employee ID is present, including deleted accounts. Login email uniqueness uses `lower(email)` globally, independently of tenant identifier normalization. |
| Role → users and permissions | A user may have one role. [004](../../../services/database/migrations/004_create_RBAC_tables.js) and [008](../../../services/database/migrations/008_update_userTable.js) reference roles. The composite primary key of `role_permissions` prevents duplicate pairs. Both grant FKs cascade on deletion. Role names and permission codes are unique. See [role matrix](authorization-rbac.md). |
| Employee → histories and transfers | Each history row and transfer requires one tenant-scoped employee. Actor references in the four histories can be null for baselines. Branch history requires a branch. Salary and designation events permit a null branch. Status history relies on assignment intervals. Salary policy and previous/new designation links use tenant keys. |
| Transfer → branches, designations and users | Required source and destination branch and designation pairs reference the same tenant. Branches must differ. The requester is required and canceller optional. One pending row per employee. See [terminal constraints](employee-transfers.md#request-and-cancellation). |
| Audit and notification dependencies | [013](../../../services/database/migrations/013_update_productStructure.js) references actor, branch and tenant separately. [024](../../../services/database/migrations/024_account_lifecycle_security.js) permits limited platform audit exceptions. [017](../../../services/database/migrations/017_create_notifications.js) checks recipient and actor tenant scope. Audit importance alone does not create a notification. |

### Physical and application checks

[002](../../../services/database/migrations/002_create_user.js), [009](../../../services/database/migrations/009_alter_usersTable.js) and [012](../../../services/database/migrations/012_update_managerConstraint.js) leave `users.tenant_id` without a standalone tenant foreign key. The composite employee reference skips null employee IDs. The account type check requires null membership for platform administrators, tenant membership without an employee for owners, and tenant membership for manager and tenant-user accounts. It does not itself require an employee for the latter two. Authentication and provisioning enforce stronger linkage. The schema does not constrain a tenant to one owner.

Similarly, `employees.tenant_id` participates in composite references. A nullable branch reference alone cannot verify a tenant. Assignment triggers and the designation reference matter for unassigned managers. Branch code immutability and package limits are application rules. Tenant status and deletion timestamps are separate. A retained suspended tenant can still own ledger, branch and employee history. See [identifier indexes](#identifier-reservation) and [ledger checks](#subscription-ledger).
