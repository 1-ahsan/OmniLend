# Manager Management API

Use JSON and an Authorization header with a Bearer access token. The server gets the acting user and tenant from the authenticated session. Manager IDs are employee UUIDs, not user IDs. Only tenant owners can use the manager routes. Permissions are cumulative.

## Manager routes

See the [manager contract](../../../../../../docs/organization-management/api/managers.md) and [cumulative grants](../../../../../../docs/organization-management/technical/authorization-rbac.md#delegation-and-account-effects).

| Method and path | Required permissions | Input | Success data |
| --- | --- | --- | --- |
| GET /api/manager | manager:view | None | Summary array |
| GET /api/manager/:id | manager:view | None | Detail |
| POST /api/manager | manager:create, employee:create | Creation fields | 201 summary with new credentials |
| PUT /api/manager/:id | manager:update, employee:update | Changed profile fields | Updated summary |
| PATCH /api/manager/:id/deactivate | manager:deactivate, employee:deactivate | Empty | Inactive summary |
| PATCH /api/manager/:id/reactivate | manager:reactivate, employee:reactivate | Empty | Active summary, credentials only if newly provisioned |
| PATCH /api/manager/:id/reset-password | manager:reset-password, employee:reset-password | Empty | Summary with new credentials |

Account provisioning also checks manager:create. Success is HTTP 200 unless specified. Read, create and update responses include success, message and data. The three PATCH routes return success and data. Send no body or an empty object for these actions. The manager PATCH handlers do not consume reasons.

### Create and update

Example POST /api/manager for an initially unassigned manager

```json
{
  "name": "Sam Ali",
  "email": "sam@example.test",
  "phone": "03001234567",
  "branchId": null,
  "joiningDate": "2026-01-10",
  "salary": "35000.00",
  "bonus": "0.00"
}
```

- Create requires name and a valid login email. Optional fields are phone, cnic, joiningDate, branchId, salary and bonus. Omitted branchId means unassigned. The server resolves the BRANCH_MANAGER designation. Omitted amounts default to zero and salary must satisfy the applicable policy.
- Send a nonempty partial PUT such as `{"phone":"03001234568"}`. Allowed changes are name, phone, cnic and joiningDate. Use employee workflows for salary, designation and branch changes. Login email changes are rejected. Never send passwords, roles, actor IDs or tenant IDs.
- Strings are trimmed. Maximum lengths are 150 for name, 255 for email and 30 each for phone and CNIC. Send calendar dates as YYYY-MM-DD. Use nonnegative decimal strings with at most ten integer digits and two fractional digits for money.

### Summary and frontend changes

Example GET /api/manager response

```json
{
  "success": true,
  "message": "Managers fetched successfully.",
  "data": [{
    "id": "91f4f183-7a84-4dc1-beb5-2072e6ba0328",
    "tenant_id": "11976062-78de-42cd-90f2-ebd7f74fe500",
    "branch_id": null,
    "designation_id": "46c80429-3cfb-406a-a83b-deea65861b6a",
    "role": "manager",
    "name": "Sam Ali",
    "phone": "03001234567",
    "email": "sam@example.test",
    "joining_date": "2026-01-10T00:00:00.000Z",
    "employment_status": "active",
    "account_status": "active",
    "login_eligible": true,
    "must_change_password": true,
    "created_at": "2026-01-10T09:00:00.000Z",
    "updated_at": "2026-01-10T09:00:00.000Z"
  }]
}
```

- Continue reading data as an array, empty when there are no managers. Ordering remains created_at descending. Pagination, server-side search, filtering and selectable sorting are deferred. There is no items wrapper or pagination metadata.
- IDs identify the employee, tenant, assigned branch and designation. Branch and unresolved designation IDs may be null. Contact and joining fields can be absent from legacy data or null. Creation and update times are timestamps.
- Use GET /api/manager/:id for the summary plus salary and bonus as decimal strings and cnic as a nullable string. Lists and manager mutation results omit these three fields. Refetch details after edits. Treat contact and compensation data as private.
- Manager responses omit terminated_at, terminated_by and termination_reason. Use employment history for date, actor and reason. Do not infer termination from account status.
- Read employment_status independently as active, inactive or terminated. account_status is the linked tenant manager account's stored active, inactive or locked value. Missing and deleted accounts yield null for account_status and must_change_password, and false for login_eligible.
- login_eligible reflects authentication prerequisites at query time, before password verification. An active account can still be ineligible because of employment, tenant, branch, role, designation, overdue transfer or temporary password expiry. An unassigned manager can sign in if otherwise eligible.
- If eligible and must_change_password is true, only password replacement is available. If eligible and false, normal sign-in is available. If ineligible, show restricted access even if must_change_password is true.

### Credentials and transitions

Creation, reset and reactivation that creates a missing account return temporaryPassword, temporaryPasswordExpiresAt and the legacy mustChangePassword flag in data alongside the summary. Display the fresh credential once to the issuing owner. Never persist, log, cache or send it to analytics. Issuing responses use Cache-Control: no-store. A later GET cannot retrieve it. Expiry defaults to 24 hours and is configurable. Existing account reactivation does not reissue a password.

POST /api/auth/login accepts email and password. When data.mustChangePassword is true, use the restricted accessToken only for POST /api/auth/replace-password with `{"newPassword":"<new password>"}`. Use the returned credentials for subsequent requests. Session checks use token versions. There is no refresh-token endpoint.

- Deactivation requires active employment and disables account access. Reactivation requires inactive employment, a valid designation, an active available branch if assigned, applicable salary compliance and available manager capacity. Locked accounts stay locked. A failed restoration rolls back the transition.
- Reset requires active employment and an active linked account. Reset invalidates prior sessions and replaces the previous credential. An expired temporary password requires a fresh reset.
- Terminated managers require employee rehire. Duplicate or invalid transitions conflict. No manager delete endpoint exists.
- Assigned active managers count against the applicable branch manager limit. Unassigned managers do not consume a branch slot. Subscription packages limit branches separately.

## Employee workflows for managers

Use /api/employees/:id as the prefix below. Owner access and the listed employee permission are required for these manager records. Account changes additionally require the corresponding manager account permission. See [employee operations](../../../../../../docs/organization-management/api/employees.md) and [worker setup](../../../../../../docs/organization-management/technical/employee-transfers.md#worker-and-concurrency).

Successful employee responses contain `success: true` and `data`. Employee mutations return employee records or operation-specific results, which can include private fields. Do not reuse them as manager summary objects. Refetch manager data after a change.

| Method and suffix | Permission | Request or result |
| --- | --- | --- |
| GET /history | employee:history | Newest first, previous_status, new_status, effective_at, changed_by, reason |
| GET /branch-history | employee:history | Branch periods with branch_id, effective_from, effective_to, changed_by, reason |
| GET /salary-history and /designation-history | employee:history | Salary and designation event arrays |
| PATCH /salary | employee:salary | `{"salary":"36000.00","reason":"Review"}` |
| PATCH /assign-branch | employee:transfer | `{"branchId":"<uuid>"}` for an active unassigned manager |
| POST /transfers | employee:transfer | destinationBranchId, optional destinationDesignationId, required reason. Returns 201 transfer |
| GET /transfers | employee:transfer | Transfer history |
| PATCH /transfers/:transferId/cancel | employee:transfer | Empty object, pending transfer only |
| PATCH /terminate | employee:terminate, manager:deactivate | `{"reason":"Resigned"}` from active or inactive employment |
| PATCH /rehire | employee:rehire, manager:create for provisioning | branchId, designationId and salary. Supply a reason for changed pay and an email if needed. Returns new temporary credentials for restored manager login |
| PATCH /designation | employee:designation | designationId, optional salary with reason. Changing login role requires confirmAccountChange and applicable account permissions |
| PATCH /resolve-designation | employee:resolve-designation | designationId for unresolved records, confirmAccountChange and email when required |

Employee GET and PUT on the prefix use employee:view and employee:update. Employee PATCH /deactivate, /reactivate and /reset-password use the corresponding employee permission and account checks. Prefer the manager routes for manager screens. Reasons are nonblank strings of up to 1000 characters when supplied.

Transfers use the next tenant-local midnight. The worker rechecks eligibility and capacity. Due pending transfers block sign-in and session use until processed. Failed transfers preserve the original assignment. Employment history retains termination events after rehire. Migration baseline events can lack an actor.

## Salary and bonus foundation

Salary changes use the employee salary operation and existing designation and tenant policies. Salary violations retain HTTP 422. The employee bonus column is a stored nonnegative creation-time amount, default zero. It has no defined earning period, accrual, commission or payment semantics. Neither profile editing nor the salary operation can change it. Employee audit snapshots include salary and bonus. There is no individual bonus adjustment operation.

Use /api/organization-policies/bonus-policies for existing configuration. GET /, /:id and /applicable/:designationId use bonus-policy:view. Authorized owners use bonus-policy:manage for POST /, PUT /:id and PATCH /:id/discontinue. Policy changes use versioned records, important audits and notifications. Configuration uses name, designationIds, effectiveFrom, optional effectiveTo, description and minimumQualifyingAmount. bonusType is SALES, RECOVERY, TARGET_ACHIEVEMENT or OTHER. calculationType selects either FIXED_AMOUNT with a positive fixedAmount or PERCENTAGE with percentage above zero through 100 and up to four decimal places. Configuration does not write employee earnings.

Future Sales work must define qualifying events and accounting rules before posting earnings. Reuse OrganizationPolicyService.getApplicableBonusPolicies and the existing calculation helper where applicable. Resolve the employee's designation, assignment and effective policy at the business event. Preserve the policy version and prevent repeated processing. Follow [backend transaction rules](../../../../AGENTS.md) for tenant and branch locks, eligibility, audit, owner notifications and PostgreSQL race tests. Sales integration and payout behavior remain unimplemented.

## Errors

Handle HTTP status and message. Some middleware also includes success set to false. Example HTTP 404 body is `{"message":"Manager not found."}`. Employee-backed operations can report employee unavailable or missing instead.

| HTTP | Meaning |
| --- | --- |
| 400 | Invalid UUID, unsupported profile fields, invalid amount or date |
| 401 | Missing, invalid, expired or revoked authentication |
| 403 | Owner, permission or token-purpose restriction |
| 404 | Missing or cross-tenant manager, unavailable branch or resource |
| 409 | Duplicate account, capacity conflict, invalid transition or unavailable account |
| 422 | Salary outside the applicable range. The system fallback has a zero minimum and no maximum |
| 500 | Unexpected server failure. Show a generic error and avoid retrying credential issuance blindly |
