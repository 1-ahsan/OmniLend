# Organization management — Business rules

[Guide index](../README.md) · [Branch API](../api/branches.md) · [Tenant HTTP contracts](../api/tenants.md) · [Database constraints](database-design.md)

## Registration and profile changes

The [validator](../../../services/api/src/modules/organization-management/tenant/application/validators/TenantValidator.js) accepts JSON objects. Registration requires the seven profile fields below plus `subscriptionDue`. PUT accepts any nonempty subset of profile fields, including optional `addonModules`. Strings must contain non-whitespace text and no null character. Optional fields still need valid values when supplied.

| Field | Rule |
| --- | --- |
| `businessName` | At least two trimmed characters, maximum input length 180 |
| `ownerName` | At least three trimmed characters, maximum input length 150 |
| `ownerPhone` | 10–15 digits with optional leading plus, supplied as a string |
| `email` | Email format with dotted domain, no whitespace, maximum 255 characters |
| `ownerCnic` | String of 5, 7 and 1 digits separated by hyphens |
| `headOfficeAddress` | Nonblank string |
| `packageType` | Configured name, trimmed and normalized to uppercase |
| `addonModules` | Optional array of nonblank strings, default `[]`. An empty array clears the list. |

Registration uses a real `YYYY-MM-DD` calendar date for `subscriptionDue`. The server always creates an active tenant. Omit `status` or supply `active` in any case. [CreateTenant](../../../services/api/src/modules/organization-management/tenant/application/usecases/CreateTenant.js) provisions a tenant owner using the registration email. A failure during provisioning or either audit insert aborts registration.

[UpdateTenant](../../../services/api/src/modules/organization-management/tenant/application/usecases/UpdateTenant.js) updates only the tenant profile. Changing the contact email leaves the existing owner's login unchanged. Profile edits reject status, suspension metadata, deletion flags, identifiers such as `id`, and unknown fields. An unchanged due-date echo is accepted for the current admin form but is never persisted by PUT. Use the payment operation to advance the due date.

## Packages

| API value | Maximum branches |
| --- | ---: |
| `BASIC` | 2 |
| `STANDARD` | 3 |
| `PREMIUM` | 10 |
| `ENTERPRISE` | 50 |

[Package configuration](../../../services/api/src/config/packageConfig.js) supplies the accepted names and limits. [Branch creation](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/CreateBranch.js) checks capacity. Profile updates do not remove existing branches or check the current count against a lower package limit.

## Lifecycle

| Current state | Permitted lifecycle change | Effect |
| --- | --- | --- |
| Active | Suspend | Requires a string reason of at least three trimmed characters without a null character. Stores the reason and suspension timestamp. |
| Suspended | Activate | Returns to active and clears both suspension fields. |
| Suspended | Delete | Sets `deleted_at`, keeps suspended status and metadata, increments all target account token versions and retains related records. Outstanding obligations do not block deletion. |
| Deleted | None | Operational lookups and mutations return 404 for the ID. No restoration operation exists. |

The schema also permits `trial` and `cancelled`. The router exposes no transition into these states. Active and trial tenants can qualify for tenant-account access. Suspended tenants cannot authenticate as tenant users. Suspension alone leaves token versions unchanged, so an otherwise valid unexpired token may work again after activation. Deletion permanently invalidates previous token versions.

Platform profile updates and payments require a non-deleted tenant. They do not require active status. A past due date affects dashboard counts. It does not by itself suspend access. Recording a payment neither changes lifecycle status nor collects funds through an external processor.

## Branch capacity and identity

[Branch creation](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/CreateBranch.js) uses the [package limits](#packages) of the locked tenant. Count all non-deleted branches, including inactive ones. Deactivation does not free a slot. Deletion frees one but leaves the code reserved. At capacity an existing code still produces 409 before a distinct code produces 403. A missing or unsupported package gives 400. Activation and profile updates do not consume a new slot.

Codes are trimmed, case-preserving and immutable through the [branch API](../api/branches.md). The same code can exist in a different tenant. No endpoint restores a deleted branch.

## Branch closure checks

[Deactivation](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/ChangeBranchStatus.js) changes an active branch to inactive. [Deletion](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/SoftDeleteBranch.js) can start from either status. Both enforce branch-level obligations even though the tenant deletion policy allows unresolved balances.

The [branch repository](../../../services/api/src/modules/organization-management/branch/infrastructure/repositories/PostgresBranchRepository.js) checks these conditions within the tenant and branch. A blocker returns 409. More than one condition can apply, so clearing the first reported issue may reveal another.

| Dependency | Blocks deactivation and deletion |
| --- | --- |
| Sales and installments | Any linked installment in `pending`, `partial` or `overdue`. Also an `approved` or `completed` sale whose total exceeds its recorded payment sum. |
| [Purchases](../../procurement-inventory/api/purchases.md) | A purchase in `draft`, `approved` or `pending_approval`. For a received purchase, the recorded obligation must match the total less approved returns and outstanding must be zero. |
| [Purchase returns](../../procurement-inventory/api/purchase-returns.md) | Any `pending_approval` return. |
| [Vendor payments](../../procurement-inventory/api/vendor-ledger.md) | A `pending_approval` or `legacy` payment. For an approved payment, recorded paid value must match the amount and available credit must be zero. |
| [Stock transfers](../../procurement-inventory/api/stock-transfers.md) | Source or destination of a transfer in `pending_approval`, `approved`, `in_transit` or `discrepancy`. |
| Active staff | When closing a live active branch, the database rejects any active non-owner employee assignment, including managers. Disabling a login alone does not change employment status. |

**Deletion only.** [Inventory units](../../procurement-inventory/api/inventory.md) in `AVAILABLE`, `RESERVED`, `DAMAGED` or `IN_TRANSIT` block deletion. Physical stock alone does not block deactivation. Resolve stock while the branch permits the required operations. Deactivating first can leave work that requires reactivation.

A scheduled employee move does not release the current assignment. Closure does not automatically transfer staff or treat every scheduled employee transfer as an open stock transfer. Pending person corrections and sale drafts have separate [transactional cleanup rules](module-integration.md#branch-closure-and-audit).

## Manager employment and assignment

A [manager](../api/managers.md) starts with active employment, the tenant’s active login-enabled system designation `BRANCH_MANAGER` and a linked `tenant_manager` account with role `MANAGER`. Track employment, account status, login eligibility and branch assignment separately.

- **Unassigned** means `branch_id` is null. The manager consumes no branch slot and can authenticate if otherwise eligible. Branch-scoped work requires an assignment. A missing branch label alone does not imply an unassigned manager.
- **Assigned** managers need an active, non-deleted branch for login. [Authentication](../../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js) also checks tenant, account, role, employment, designation, temporary expiry and any due pending transfer. An eligible login with mandatory password replacement still has restricted access.
- **Deactivate** changes active employment to inactive and disables an active account. A missing account can remain absent and a locked one stays locked. The assignment remains, capacity is released and pending transfers remain scheduled.
- **Reactivate** requires inactive employment. Recheck designation, branch if assigned, salary and capacity. Restore an inactive login without renewing its password. A locked account blocks restoration. A missing account requires email and provisioning authority. Terminated employees require the separate employee rehire operation.
- **Reset** requires active employment and an active linked account. It replaces even an expired temporary credential and cannot unlock an account. Profile edits do not change employment.

### Effective policies

[Organization policies](../../../services/api/src/modules/organization-policies/application/services/OrganizationPolicyService.js) resolve the current branch override before the tenant manager limit. The [system default](../../../services/api/src/modules/organization-policies/domain/entities/PolicyDefaults.js) is unlimited. Count active manager employees at the target branch, excluding the current employee when appropriate. Disabling a login alone frees no slot. Check capacity at assigned creation, initial placement, reactivation, transfer scheduling and execution.

Salary uses designation policy, then tenant policy, then a zero minimum with no maximum. Creation and reactivation enforce this range. Initial assignment does not repeat the salary check. Scheduling checks salary when the designation changes and execution always rechecks it. Bonus is an initial stored amount. PUT cannot adjust either amount.

### Assignment through Employee Management

Owners use `employee:transfer` and the [employee routes](../../../services/api/src/modules/organization-management/employee/presentation/routers/employeeRouter.js). Here `:id` is the same manager employee ID.

| Operation | Manager-specific requirements |
| --- | --- |
| `PATCH /api/employees/:id/assign-branch` | Active unassigned manager. Send `branchId`. Assignment takes effect immediately and requires a compatible designation and linked account. |
| `POST /api/employees/:id/transfers` | Active assigned manager with a resolved designation. Send a different active `destinationBranchId`, a nonblank `reason` up to 1,000 characters and optionally `destinationDesignationId`. Preserve the manager login role. |
| `GET /api/employees/:id/transfers` | Check history and pending state before scheduling another move. |
| `PATCH /api/employees/:id/transfers/:transferId/cancel` | Cancel a pending request with an empty object. A missing pending request returns 404. |

[Transfers](../../../services/api/src/modules/organization-management/employee/application/usecases/Transfers.js) are scheduled for [the next calendar date at tenant-local midnight](employee-transfers.md#effective-time-and-access), including holidays. Scheduling leaves the current assignment intact and reserves no capacity. Processing skips ineligible tenants under lock, then checks requester authority, unchanged source, both branches, linked account and destination policies. A validation failure can mark the transfer failed. Unexpected errors roll back for retry. Termination cancels a pending transfer. See [branch closure checks](#branch-closure-checks).

## Employee lifecycle and pay

[Employee operations](../../../services/api/src/modules/organization-management/employee/application/usecases/EmployeeOperations.js) derive role from an active tenant-wide or matching branch designation. `BRANCH_MANAGER` and `DATA_OPERATOR` map to manager and operator logins. `SALES_AGENT` and `RECOVERY_AGENT` map to agent. Other supported non-login designations map to other. A manager alone may have no branch. Supplied branches must be active, live and in scope. See [manager capacity](#effective-policies).

| Operation | Preconditions and effects |
| --- | --- |
| Register | Start active. Record status, applicable branch assignment, salary and designation. Provision only login roles. |
| Edit profile | No employment-state check in this use case. It cannot change assignment, salary or employment. |
| Change designation | Active, resolved employee and different designation. Changing login role requires confirmation. Retire the previous login where applicable and provision a new login role for active employment. |
| Resolve designation | Owner only, currently unresolved. Keeps salary and reports any resulting violation without enforcing the range. Inactive or terminated records do not receive a new login at resolution. |
| Deactivate | Active to inactive. Disable an active linked login and keep assignment and pending transfer. |
| Reactivate | Inactive to active. Check current designation, branch if assigned, salary and manager capacity. Restore an inactive login or provision if absent. Locked accounts cannot be unlocked here. |
| Terminate | Active or inactive to terminated. Record actor, time and reason, cancel a pending transfer and disable active login access. Preserve identity, assignment and histories. No employee DELETE or separate activation endpoint exists. |
| Rehire | Owner only, terminated to active. Supply branch, designation and salary. Clear current termination metadata, retain history and provision login credentials where applicable. |

[Salary validation](../../../services/api/src/modules/organization-policies/domain/entities/SalaryPolicy.js) compares integer cents against inclusive limits in designation, tenant then system precedence. The system minimum is zero with no upper bound. Registration, rehire, ordinary designation changes, salary adjustments and reactivation enforce policy. A standalone adjustment needs a resolved, non-terminated employee, valid assignment, changed amount and reason. An inactive employee can receive a correction before reactivation if the assignment is eligible. Transfer-specific checks are [documented separately](employee-transfers.md).

Employee POST initializes bonus to zero. The [manager API](../api/managers.md) accepts an initial bonus. No employee operation edits bonus, accrues earnings, posts payroll or settles obligations.
