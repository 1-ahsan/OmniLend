# Manager Management — HTTP API

[Organization management](../README.md) · [Account lifecycle](../../system-foundations/api/account-lifecycle.md) · [Owner portal](../technical/frontend-integration.md#owner-portal-managers)

Use a normal `Authorization: Bearer <accessToken>` session and JSON bodies. The [API mount](../../../services/api/src/app.js) authenticates before the [manager router](../../../services/api/src/modules/organization-management/manager/presentation/routers/managerRouter.js) checks `tenant_owner`. Use the manager’s **employee UUID** as `:id`. The server takes the actor and tenant from the session. All listed grants are cumulative.

## Operations

| Method and path | Router permission | Additional write permission | Success and data |
| --- | --- | --- | --- |
| `POST /api/manager` | `manager:create` | `employee:create` | 201 summary with temporary credentials |
| `GET /api/manager` | `manager:view` | — | 200 array of summaries, newest first |
| `GET /api/manager/:id` | `manager:view` | — | 200 detail |
| `PUT /api/manager/:id` | `manager:update` | `employee:update` | 200 updated summary |
| `PATCH /api/manager/:id/deactivate` | `manager:deactivate` | `employee:deactivate` | 200 inactive employment summary |
| `PATCH /api/manager/:id/reactivate` | `manager:reactivate` | `employee:reactivate` | 200 active employment summary, credentials only for new provisioning |
| `PATCH /api/manager/:id/reset-password` | `manager:reset-password` | `employee:reset-password` | 200 summary with fresh temporary credentials |

Provisioning a missing account during reactivation additionally checks `manager:create`. Send no body or `{}` for PATCH. The [controller](../../../services/api/src/modules/organization-management/manager/presentation/controllers/managerController.js) ignores PATCH fields, including reasons. There is no manager DELETE or direct reassignment operation. See [employment and assignment rules](../technical/business-rules.md#manager-employment-and-assignment).

## Registration and profile editing

An owner can register an unassigned manager with this POST body.

```json
{"name":"Example Manager","email":"manager@example.test","branchId":null,"joiningDate":"2026-03-01","salary":"45000.00","bonus":"0.00"}
```

| Input | POST | PUT | Validation |
| --- | --- | --- | --- |
| `name` | Required | Editable | Up to 150 characters |
| `email` | Required for login | Rejected even if unchanged | Up to 255, trimmed and lowercased, requires local part and dotted domain |
| `phone`, `cnic` | Optional | Editable | Strings up to 30 each, no format mask |
| `joiningDate` | Optional | Editable | Valid calendar date in `YYYY-MM-DD`, year 0001 or later |
| `branchId` | Optional | Rejected | Active tenant branch UUID, omitted or null for unassigned |
| `salary`, `bonus` | Optional, default zero | Rejected | Nonnegative number or decimal string with 1–10 whole digits and up to two fractional digits. Salary must satisfy current policy. |

The [validator](../../../services/api/src/modules/organization-management/employee/application/validators/EmployeeValidator.js) trims profile text, checks length before trimming and rejects blank strings, null profile values and NUL characters. Send only supported keys. The create adapter discards `tenantId` and `password`. The server selects the designation, role and credential. PUT requires at least one editable field, preserves omitted values and cannot clear fields. For example, to replace only a phone number send

```json
{"phone":"+92 300 0000000"}
```

## Response shapes

GET, POST and PUT return `success: true`, `message` and `data`. PATCH returns `success: true` and `data`. The list includes unassigned, inactive and terminated managers without pagination. A single GET adds `cnic`, `salary` and `bonus` to the summary. Treat decimal amounts as strings when returned by PostgreSQL. The following list illustrates an unassigned manager awaiting password replacement.

```json
{
  "success": true,
  "message": "Managers fetched successfully.",
  "data": [{
    "id": "10000000-0000-4000-8000-000000000001",
    "tenant_id": "20000000-0000-4000-8000-000000000002",
    "branch_id": null,
    "designation_id": "30000000-0000-4000-8000-000000000003",
    "role": "manager",
    "name": "Example Manager",
    "phone": null,
    "email": "manager@example.test",
    "joining_date": "2026-03-01",
    "employment_status": "active",
    "created_at": "2026-03-01T10:00:00.000Z",
    "updated_at": "2026-03-01T10:00:00.000Z",
    "account_status": "active",
    "must_change_password": true,
    "login_eligible": true
  }]
}
```

The [read projection](../../../services/api/src/modules/organization-management/manager/infrastructure/repositories/PostgresManagerRepository.js) can return null account status and password flag when no live manager account joins. Date serialization may include a timestamp. Credential issuance adds `temporaryPassword`, `temporaryPasswordExpiresAt` and `mustChangePassword: true` to the summary. POST, reset and reactivate set `Cache-Control: no-store`. Later reads never return the password. See [atomic writes and events](../technical/module-integration.md#manager-writes-and-audit).

## Errors

Read the HTTP status and `message`. Middleware may also return `success: false`. A detail lookup outside the tenant returns the same 404 as a missing manager.

```json
{"message":"Manager not found."}
```

| HTTP | Condition and recovery |
| --- | --- |
| 400 | Malformed UUID, invalid fields, empty edit, login email edit or missing provisioning email. Correct the request. |
| 401 | Missing, invalid, expired or revoked session. Authenticate again. |
| 403 | Wrong account type, restricted session, missing grant or failed actor recheck. Check both permission columns. |
| 404 | Missing manager or employee, wrong tenant or role, unavailable branch or designation. Refresh references. |
| 409 | Duplicate employee or login, capacity exceeded, designation mismatch, invalid employment transition or unavailable account. Re-read state before retrying. |
| 422 | Salary outside effective bounds. Check `below_minimum` or `above_maximum`. |
| 500 | Unexpected failure. Reconcile current state before attempting another credential operation. |
