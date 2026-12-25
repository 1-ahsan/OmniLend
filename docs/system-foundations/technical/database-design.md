# Account and permission data

The [ERD](../diagrams/entity-relationship/accounts-rbac.drawio) shows the account projection of [migrations through 054](../../../services/database/migrations/). Session validation uses live rows. There is no JWT registry in this flow.

## Tables and integrity

| Relation | Keys, constraints and session fields |
| --- | --- |
| users | UUID id primary key. Nullable tenant_id, employee_id and role_id. Required email, password_hash, account_type and status. Status defaults active and allows inactive and locked. Timestamps include last_login_at, created_at, updated_at and deleted_at. |
| users security columns | Nonnegative integer token_version defaults 0. must_change_password defaults false and equals the presence of temporary_password_expires_at. password_changed_at records completed changes. |
| roles | UUID id and unique name. Each user can reference one role. Authentication requires that join. |
| permissions | UUID id and unique code. |
| role_permissions | Composite primary key (role_id, permission_id). Each link requires both parents. Deleting either parent cascades to its links. |
| employees | Composite (tenant_id, id) identifies the linked employee. The eligibility query reads role, branch_id, designation_id and employment_status. |
| tenants and branches | Check status and deleted_at. Branch identity comes from employment. |
| employee_designations | Check tenant, designation ID, system_code, is_active, is_system and is_login_eligible. |
| employee_transfers | Exclude due pending rows by tenant_id, employee_id, status and effective_at. |
| audit_logs | 024 permits a null tenant for a platform_account self password change with matching actor and entity and no branch. |

## Migration map

- 001–002 create the organization records and users. The composite employee foreign key restricts deletion. Global unique LOWER(email) and partial unique (tenant_id, employee_id) for non-null employees survive soft deletion. Additional indexes cover tenant and status.
- 004 introduces roles, permissions, links and nullable role_id. 007 permits unassigned managers. 008 adds deleted_at and role linkage/indexing. 010 adds tenant deletion. 012 supersedes 009 for account shape. Platform accounts have neither tenant nor employee, owners have a tenant only, and tenant managers and users require a tenant. The session query further requires a matching employee for staff. A tenant lookup in that query does not imply a direct users.tenant_id foreign key.
- 013–014 add audit and scoped integrity, including a unique users (tenant_id, id) index. 017–018 add notifications and designations. 024 introduces lifecycle grants, expiry consistency and revocation triggers. 025–027 add assignment safeguards, histories, grants and transfers. Subsequent grant changes include 031, 053 and 054. See [grant sources](authorization-rbac.md).

## Session invalidation

[Migration 024](../../../services/database/migrations/024_account_lifecycle_security.js) sets token_version to the previous value plus one on any change to status, deletion, password hash, role ID, account type, tenant, employee, replacement flag or temporary expiry. With these unchanged, decreasing the version is rejected. Updating last login alone does not invalidate a token.

An employee branch, role or employment-status change increments linked versions. Explicit invalidation also increments versions. Several writes in one operation can advance the counter more than once. Clients must use returned credentials. Tenant and designation eligibility are rechecked at access time. Editing role_permissions alone does not trigger a user version change.
