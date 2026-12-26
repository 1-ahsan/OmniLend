# Authorization and RBAC

[API and route tables](../README.md#http-contract) · [Storage and grant migrations](database-design.md)

Combine each resource with the action after a colon, for example `salary-policy:view`. These are seeded grants. The live grant and scope must also pass.

| Resource | OWNER | MANAGER | DATA_OPERATOR |
| --- | --- | --- | --- |
| designation | view, create, update, deactivate, reactivate | view, create, update, deactivate, reactivate | — |
| salary-policy | view, manage | view | — |
| manager-limit | view, manage | view | — |
| attendance-policy | view, manage | view | view |
| holiday | view, manage | view | view |
| bonus-policy | view, manage | view | — |
| participation-limit | view, manage | — | — |

GET uses view. Designation writes use their named action. All other writes use manage. SUPER_ADMIN has no policy endpoint access. Internal employee checks use the policy service inside the caller's authorized operation. They do not grant the caller direct HTTP access.

## Request scope

1. Authentication and route middleware check the user and endpoint grant. Never take tenant identity from a form.
2. In the transaction, [actor lookup](../../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresDesignationRepository.js#L13) locks user, grant and tenant for share. It checks the active undeleted account, tenant membership, active or trial undeleted tenant, role and matching account type (`tenant_owner`, `tenant_manager`, `tenant_user` respectively).
3. Non-owners require active matching employment. The employee and any assigned active, undeleted branch are checked under shared locks. A manager sees global and own-branch designations. Only assigned managers may change their branch's custom designations. Tenant scope and system rows stay protected.
4. Managers see current salary and bonus terms for visible designations. Bonus responses restrict designation IDs. Manager capacity reads require assignment and apply to that branch. Unassigned managers retain global designation and applicable global pay reads. Calendar staff reads exclude policy history and past or cancelled holidays. Only owners may administer versions or inspect participation.

Tenant-qualified lookups and composite foreign keys prevent treating a foreign ID as local. A visible but forbidden operation can give 403 while a scoped lookup can give 404. See [review limits](../implementation-issues.md) for concurrent changes to authentication context.
