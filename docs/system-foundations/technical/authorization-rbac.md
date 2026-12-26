# Authorization and isolation

## Grant origins

| Source | Grants relevant to these workflows |
| --- | --- |
| Migration 004 | OWNER receives manager:create, view, update and delete, plus branch grants. A grant does not create a route. |
| [Seed 005](../../../services/database/seeds/005_settingPermissions.js) | SUPER_ADMIN tenant:create is seeded separately. Migration 010 adds tenant:overview. |
| 024 | OWNER receives manager:deactivate, reactivate, reset-password and invalidate-sessions, plus operator:create, deactivate, reactivate, reset-password and invalidate-sessions. MANAGER receives the operator set. |
| 026–027 | OWNER and MANAGER receive employee:create, deactivate, reactivate and reset-password among common grants. Rehire, designation resolution and transfer grants are owner-specific. |
| 031 | Restores owner branch creation. Branch Management still checks tenant_owner. |
| 053–054 | OWNER and MANAGER receive product view, create, update and delete. DATA_OPERATOR receives product view and create. Only OWNER receives participation-limit:view and participation-limit:manage from 054. |

Prefixes apply to each listed action. These [migration definitions](../../../services/database/migrations/) cannot establish which grants a deployed database currently contains.

## Decision order

1. TokenVerification reconstructs req.user from persisted identity. No client-supplied role, branch or tenant establishes authority. Of the four [authentication operations](../api/authentication.md), login is public. Password replacement requires a restricted session. Password change and profile retrieval require an ordinary session. None requires an endpoint permission code.
2. On permission-protected routes RequirePermission calls AuthorizationService.authorize with the authenticated user ID. PostgresRoleRepository joins users, roles, role_permissions and permissions. Effective codes are deduplicated and sorted. A missing code returns 403 with `{"message":"You don't have permission"}`. Lookup errors propagate.
3. Owning routers and services add guards. Manager routes require tenant_owner. Manager mutations delegate to employee operations, which check employee grants. Owner provisioning requires platform_admin and a caller transaction. See [paired actions](../api/account-lifecycle.md).
4. AccountLifecycle locks the tenant and calls authorizedEmployee. This query checks actor tenant, version, active status, deletion, replacement flag, role grant and target designation. It locks the employee for update and shares locks on actor and grant. Managers can act only on operators in their own active branch with active employment and no due pending transfer. Owner scope remains tenant-bound.
5. Target account linkage, type, employment, applicable policy and transition still matter. For example, employee:reset-password alone cannot reset an operator without operator:reset-password.

Restricted login returns empty permissions. Ordinary login, password completion and self-profile resolve current grants. A previously returned list can become stale. Internal invalidate-sessions permissions do not imply corresponding URLs. There is no standalone role, grant or user administration router. See the [conceptual authorization flow](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/diagrams/activity/authorization.drawio).
