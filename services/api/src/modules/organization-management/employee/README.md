# Employee operations

Use the [current migration baseline through 056](../../../../../../docs/organization-management/technical/database-design.md#deployment-checklist). Employee salary history uses policy source from 028. See the [employee contract](../../../../../../docs/organization-management/api/employees.md) and [transfer guide](../../../../../../docs/organization-management/technical/employee-transfers.md). Authentication checks pending transfers. Deploy the API and worker together and stop both before rolling back the migrations. Rolling back removes the new history and transfer tables.

## Transfer worker

From services/api with the API's database environment, run a separate supervised process.

```sh
node src/modules/organization-management/employee/worker.js
```

The process polls immediately and then every 15 seconds. SIGINT and SIGTERM stop polling after the current pass. Multiple instances may run. Each claim takes a tenant lock and a pending row lock. Restarting processes overdue rows automatically. Retry logs contain transfer IDs and error codes. Monitor retries and pending age.

The effective time is midnight at the start of the next calendar date in the tenant's configured timezone, including weekends and holidays. The fallback is Asia/Karachi. A due pending transfer blocks sign-in and session use. Successful processing records branch periods at the scheduled time and revokes old sessions. An invalid assignment, revoked requesting owner permission, configured salary range violation or capacity conflict fails the transfer and retains the original branch. Review the failure and schedule a new transfer after correction. Infrastructure errors roll back the transaction and leave it pending.

## API

Use authenticated requests under /api/employees. The caller's session supplies tenant and actor. Replace placeholders with the indicated resource IDs within the authenticated tenant. Send decimal amounts as strings. Successful responses contain `success: true` and `data`. Creation and scheduling return HTTP 201. Login provisioning, restoration on rehire and password reset return temporary credentials once. Do not log or cache these responses.

| Method | Path | Example body or query |
| --- | --- | --- |
| POST | / | `{"branchId":"<branch>","designationId":"<designation>","name":"Sam","email":"sam@example.test","salary":"35000.25","joiningDate":"2026-12-01"}` |
| GET | / | `?page=1&limit=20&search=Sam&branchId=<branch>&designationId=<designation>&employmentStatus=active&unresolved=false&salaryViolation=false` |
| GET | /:id | Employee with salary_violation |
| PUT | /:id | `{"phone":"03000000000"}` |
| PATCH | /:id/salary | `{"salary":"36000.50","reason":"Annual review"}` |
| PATCH | /:id/designation | `{"designationId":"<operator>","email":"sam@example.test","confirmAccountChange":true,"salary":"37000.00","reason":"New duties"}` |
| PATCH | /:id/resolve-designation | `{"designationId":"<confirmed>"}` |
| PATCH | /:id/deactivate, /:id/reactivate, /:id/reset-password | `{}` |
| PATCH | /:id/terminate | `{"reason":"Resigned"}` |
| PATCH | /:id/rehire | `{"branchId":"<branch>","designationId":"<designation>","salary":"38000.00","reason":"Return"}` |
| PATCH | /:id/assign-branch | `{"branchId":"<first branch>"}` |
| GET | /:id/history, /:id/salary-history, /:id/branch-history, /:id/designation-history | Newest first |
| POST | /:id/transfers | `{"destinationBranchId":"<branch>","destinationDesignationId":"<compatible designation>","reason":"Rotation"}` |
| GET | /:id/transfers | Transfer history |
| PATCH | /:id/transfers/:transferId/cancel | `{}` |

Example scheduling response with selected fields

```json
{"success":true,"data":{"id":"<transfer>","status":"pending","effective_at":"2026-12-20T19:00:00.000Z"}}
```

Only the owner can manage managers, resolve unknown designations, rehire or transfer. Managers work within their branch. Login role changes require confirmAccountChange and a valid email for login access. Complete login changes separately from transfers. A destination designation is optional when the existing one remains valid. Reactivation checks the current salary. Use the salary endpoint first if the existing amount is out of range. The manager PUT endpoint now accepts profile changes only.

## Mandatory future cash integration

Termination must disable access immediately and preserve all outstanding cash obligations. Require settlement before executing any branch transfer, inside the transfer transaction. Financial history must retain the original employee identity and original branch. No settlement checks or financial records are implemented here.

## Employee account details and Data Operator resets (FE-M6E)

GET /api/employees/:id requires employee:view and an authenticated owner or authorized manager. Use the employee UUID. Owners can view employees in their tenant. Managers may view non-manager employees in their own active branch. The listing is unchanged. Example detail response excerpt follows.

```json
{
  "success": true,
  "data": {
    "role": "operator",
    "employment_status": "active",
    "account_status": "active",
    "login_eligible": false,
    "must_change_password": true
  }
}
```

- account_status is the stored active, inactive or locked status of the tenant-linked account. Operators require tenant_user with DATA_OPERATOR. Managers require tenant_manager with MANAGER.
- login_eligible is a boolean evaluated by the authentication query at read time. It considers account, employment, tenant, designation, branch, due transfers and credential expiry. It does not verify a password.
- must_change_password is the stored replacement requirement. When eligible and true, sign-in permits only password replacement. When eligible and false, normal access is available.
- Missing, deleted, incorrectly linked and non-applicable accounts return null, false and null respectively for the three fields. Ordinary employees need no account.

### Reset a Data Operator password

Send an authenticated request with an empty JSON object.

```http
PATCH /api/employees/91f4f183-7a84-4dc1-beb5-2072e6ba0328/reset-password
Content-Type: application/json
Authorization: Bearer <access-token>

{}
```

Both employee:reset-password and operator:reset-password are required. Owners can reset operators in their tenant. Managers can reset operators only within their own active branch. The target needs active employment, an active system DATA_OPERATOR designation eligible for login, an available branch and an active, non-deleted linked operator account. Reset cannot unlock or restore an account. Use the dedicated manager workflow for managers.

**Expired temporary credentials can be reset.** An expired password can make login_eligible false while the account remains active. FE-M6E should read the detail endpoint, display employment separately from account status, and gate reset on role, permissions, scope and active employment/account status. Never disable reset solely because login_eligible is false. The server makes the final decision.

HTTP 200 returns Cache-Control: no-store. Example response with illustrative values follows.

```json
{
  "success": true,
  "data": {
    "temporaryPassword": "<new one-time delivery>",
    "temporaryPasswordExpiresAt": "2026-12-21T10:00:00.000Z",
    "mustChangePassword": true
  }
}
```

Display the new credential and expiry once, then clear them. Never persist, log, cache or send credentials to analytics. The previous password and sessions are invalidated. Use the restricted sign-in token with POST /api/auth/replace-password and a newPassword body field. Refresh details after reset, password replacement or employment changes. An important account.password_reset audit event and owner notifications commit with each successful reset.

Errors contain a message. Handle 400 for malformed IDs or unexpected body fields, 401 for invalid sessions, 403 for missing permissions or invalid authorization context, 404 for missing or out-of-scope employees or unavailable branches, 409 for incompatible employment or account state and 500 for unexpected failures. Avoid automatic retries because each successful reset replaces the previous credential.
