# Organization management — authorization and endpoint matrix

[Module index](../README.md) · [Authentication and grants](../../system-foundations/technical/authorization-rbac.md) · [Write boundaries](module-integration.md) · [Findings](../implementation-issues.md#employee-management)

## Authorization chain

1. [Express mounts](../../../services/api/src/app.js) require a normal bearer session. The [persisted context](../../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js) checks active account, role, credential eligibility and tenant membership. Platform administrators have no tenant. Tenant accounts require a live active or trial tenant. An unassigned manager can authenticate but lacks a branch for employee operations.
2. [Permission middleware](../../../services/api/src/system-foundations/authorization/presentation/Middlewares/RequirePermission.js) checks the authenticated user’s [current role grants](../../../services/api/src/system-foundations/authorization/infrastructure/Repositories/PostgresRoleRepository.js). The database maps global roles to codes. A grant cannot establish tenant or branch scope.
3. The router and operation apply account type, tenant, role and resource checks. Missing or invalid authentication normally returns 401. Denied authority returns 403. A valid target outside the scoped lookup normally returns 404. Invalid input can fail before the operation checks its target.

## Seeded role matrix

This is the source baseline through 056. Verify deployed assignments separately. Each group lists the full set of relevant code suffixes for its prefix.

| Prefix and actions | SUPER_ADMIN | OWNER | MANAGER | DATA_OPERATOR |
| --- | --- | --- | --- | --- |
| `tenant:` create, view, update, delete, suspend, activate, payment, overview | Yes | — | — | — |
| `branch:` create, view, update, delete | — | Yes | — | — |
| `manager:` create, view, update, deactivate, reactivate, reset-password | — | Yes | — | — |
| `employee:` create, view, update, deactivate, reactivate, terminate, designation, salary, reset-password, history | — | Yes | Scoped | — |
| `employee:` rehire, resolve-designation, transfer | — | Yes | — | — |
| `operator:` create, deactivate, reactivate, reset-password | — | Yes | Scoped | — |
| `branch:assign-manager`, `manager:delete`, `manager:invalidate-sessions` | — | Yes | — | — |
| `operator:invalidate-sessions` | — | Yes | Scoped | — |

The final two rows are seeded codes without a direct endpoint in this module. Initial assignment uses `employee:transfer`. Account operations use the operator codes internally. DATA_OPERATOR is a possible target, with no seeded authority to administer these resources.

Sources include [004](../../../services/database/migrations/004_create_RBAC_tables.js), [seed 005](../../../services/database/seeds/005_settingPermissions.js), [010](../../../services/database/migrations/010_Tenant_overview.js), [024](../../../services/database/migrations/024_account_lifecycle_security.js), [026](../../../services/database/migrations/026_employee_salary_and_designation_history.js), [027](../../../services/database/migrations/027_employee_transfers.js) and [031](../../../services/database/migrations/031_restore_owner_branch_create.js). Seed 005 supplies seven tenant grants independently of migrations. Migration 010 supplies overview.

## Endpoint matrix

The 43 operations use 31 distinct router codes. Each row requires the listed actor and all applicable grants. Scoped managers need active employment and a live active branch, may target only non-manager staff of that branch and cannot assign manager roles. Owners cannot target owner employee records. Account effects below can add grants to the table.

### Tenants

[Contract](../api/tenants.md) · [Router](../../../services/api/src/modules/organization-management/tenant/presentation/routers/TenantRouter.js)

| Operation | Router grant | Actor | Delegated employee grant |
| --- | --- | --- | --- |
| `GET /api/tenant/overview` | `tenant:overview` | Platform admin | — |
| `POST /api/tenant` | `tenant:create` | Platform admin | — |
| `GET /api/tenant` | `tenant:view` | Platform admin | — |
| `GET /api/tenant/:id` | `tenant:view` | Platform admin | — |
| `PUT /api/tenant/:id` | `tenant:update` | Platform admin | — |
| `DELETE /api/tenant/:id` | `tenant:delete` | Platform admin | — |
| `PATCH /api/tenant/:id/suspend` | `tenant:suspend` | Platform admin | — |
| `PATCH /api/tenant/:id/activate` | `tenant:activate` | Platform admin | — |
| `PATCH /api/tenant/:id/payment` | `tenant:payment` | Platform admin | — |

### Branches

[Contract](../api/branches.md) · [Router](../../../services/api/src/modules/organization-management/branch/presentation/routers/branchRouter.js)

| Operation | Router grant | Actor | Delegated employee grant |
| --- | --- | --- | --- |
| `GET /api/branch/overview` | `branch:view` | Owner | — |
| `POST /api/branch` | `branch:create` | Owner | — |
| `GET /api/branch` | `branch:view` | Owner | — |
| `GET /api/branch/:id` | `branch:view` | Owner | — |
| `PUT /api/branch/:id` | `branch:update` | Owner | — |
| `PATCH /api/branch/:id/:status` | `branch:update` | Owner | — |
| `DELETE /api/branch/:id` | `branch:delete` | Owner | — |

### Managers

[Contract](../api/managers.md) · [Router](../../../services/api/src/modules/organization-management/manager/presentation/routers/managerRouter.js)

| Operation | Router grant | Actor | Delegated employee grant |
| --- | --- | --- | --- |
| `POST /api/manager` | `manager:create` | Owner | `employee:create` |
| `GET /api/manager` | `manager:view` | Owner | — |
| `GET /api/manager/:id` | `manager:view` | Owner | — |
| `PUT /api/manager/:id` | `manager:update` | Owner | `employee:update` |
| `PATCH /api/manager/:id/deactivate` | `manager:deactivate` | Owner | `employee:deactivate` |
| `PATCH /api/manager/:id/reactivate` | `manager:reactivate` | Owner | `employee:reactivate` |
| `PATCH /api/manager/:id/reset-password` | `manager:reset-password` | Owner | `employee:reset-password` |

### Employees

[Contract](../api/employees.md) · [Router](../../../services/api/src/modules/organization-management/employee/presentation/routers/employeeRouter.js)

| Operation | Router grant | Actor | Delegated employee grant |
| --- | --- | --- | --- |
| `POST /api/employees` | `employee:create` | Owner or scoped manager | — |
| `GET /api/employees` | `employee:view` | Owner or scoped manager | — |
| `GET /api/employees/:id` | `employee:view` | Owner or scoped manager | — |
| `PUT /api/employees/:id` | `employee:update` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/deactivate` | `employee:deactivate` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/reactivate` | `employee:reactivate` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/terminate` | `employee:terminate` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/rehire` | `employee:rehire` | Owner | — |
| `PATCH /api/employees/:id/designation` | `employee:designation` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/resolve-designation` | `employee:resolve-designation` | Owner | — |
| `PATCH /api/employees/:id/salary` | `employee:salary` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/reset-password` | `employee:reset-password` | Owner or scoped manager | — |
| `PATCH /api/employees/:id/assign-branch` | `employee:transfer` | Owner | — |
| `GET /api/employees/:id/history` | `employee:history` | Owner or scoped manager | — |
| `GET /api/employees/:id/salary-history` | `employee:history` | Owner or scoped manager | — |
| `GET /api/employees/:id/branch-history` | `employee:history` | Owner or scoped manager | — |
| `GET /api/employees/:id/designation-history` | `employee:history` | Owner or scoped manager | — |
| `GET /api/employees/:id/transfers` | `employee:transfer` | Owner | — |
| `POST /api/employees/:id/transfers` | `employee:transfer` | Owner | — |
| `PATCH /api/employees/:id/transfers/:transferId/cancel` | `employee:transfer` | Owner | — |

## Delegation and account effects

[Manager wiring](../../../services/api/src/modules/organization-management/index.js) sends reads to the manager projection. Those reads require no employee grant. The five writes select matching [employee operations](../../../services/api/src/modules/organization-management/employee/index.js) with manager mode enabled. [Dispatch](../../../services/api/src/modules/organization-management/employee/application/usecases/EmployeeOperation.js) rechecks the employee grant and [policy authorization](../../../services/api/src/modules/organization-policies/application/services/OrganizationPolicyService.js) rechecks the manager grant before any existing target is locked and checked as a manager.

[Account lifecycle](../../system-foundations/api/account-lifecycle.md) obtains authority for the affected login using [authorizedEmployee](../../../services/api/src/system-foundations/users/Infrastructure/Repositories/PostgresUserRepository.js). The prefix is `operator:` or `manager:` according to the target role.

| Effect inside the transaction | Additional grant suffix |
| --- | --- |
| Provision on creation, promotion, rehire or missing login during reactivation | `create` |
| Deactivate, terminate or retire a login during a role change | `deactivate` |
| Reactivate a linked login | `reactivate` |
| Replace temporary password | `reset-password` |

A switch between login roles can require both the old deactivation and new creation grants. Manager reactivation with no account needs `manager:create` in addition to the two reactivation grants. System provisioning of an owner during tenant registration uses the authorized platform registration transaction. No separate public user-management endpoint participates.

## Manager targets on employee routes

The [documented scope](../../../services/api/src/modules/organization-management/employee/README.md#api) reserves manager administration for owners and allows owners to read tenant employees. The generic employee path enforces that owner boundary. Its [repository](../../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js) includes manager targets for owners. Generic reads and profile edits check employee grants without a second `manager:view` or `manager:update` check. Operations invoking login services still check the target account grant.

The [manager tests](../../../services/api/test/manager-management.test.js#L255) remove individual grants while calling the manager router. The [employee tests](../../../services/api/test/employee-operations.test.js#L103) cover branch and manager caller restrictions. Neither cited case establishes a resource-wide rule for owners with split grants. An isolated dispatch check with a synthetic owner and stubbed repositories confirmed the manager guard runs only in manager mode. This checks application control flow, not deployed grants or PostgreSQL behavior.

**Policy decision OM-E01.** Both grant families are assigned to OWNER by default. Decide whether manager view and edit grants must also govern those employee projections and edits under customized grants. Until decided, treat removal of a manager grant alone as a route restriction. No cross-tenant authorization failure was established.
