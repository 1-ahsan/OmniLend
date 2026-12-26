# Employee Management — HTTP API

[Organization management](../README.md) · [Managers](managers.md) · [Account lifecycle](../../system-foundations/api/account-lifecycle.md) · [Transfers](../technical/employee-transfers.md)

Use JSON and a normal `Authorization: Bearer <accessToken>` session. The [mount](../../../services/api/src/app.js) authenticates, the [router](../../../services/api/src/modules/organization-management/employee/presentation/routers/employeeRouter.js) checks the grant and the [operation registry](../../../services/api/src/modules/organization-management/employee/index.js) selects the use case. Use hyphenated employee UUIDs for `:id` and transfer UUIDs for `:transferId`. Tenant and actor come from the session.

Owners can target tenant employees including managers. An authorized manager can target non-managers in their own active branch. Owner records are excluded. Rehire, resolution, transfer operations and manager assignments require an owner. Login operations also check the affected role’s grant. See [access and audit](../technical/module-integration.md#employee-access-and-audit) and [known issues](../implementation-issues.md#employee-management).

## Operations

[Responses](../../../services/api/src/modules/organization-management/employee/presentation/controllers/EmployeeController.js) set `Cache-Control: no-store`. Success contains `success: true` and `data`. Both POST operations return 201. All other successes return 200. Use an empty object for empty writes. Only the collection GET accepts query fields.

| Method and path | Permission | Input | Returned data |
| --- | --- | --- | --- |
| `POST /api/employees` | `employee:create` | Registration | Employee, plus credentials if issued |
| `GET /api/employees` | `employee:view` | List filters | Page |
| `GET /api/employees/:id` | `employee:view` | None | Detail |
| `PUT /api/employees/:id` | `employee:update` | Partial profile | Employee |
| `PATCH /api/employees/:id/deactivate` | `employee:deactivate` | Optional `reason` | Inactive employee |
| `PATCH /api/employees/:id/reactivate` | `employee:reactivate` | Optional `reason` | Active employee, credentials if newly provisioned |
| `PATCH /api/employees/:id/terminate` | `employee:terminate` | Required `reason` | Terminated employee |
| `PATCH /api/employees/:id/rehire` | `employee:rehire` | Assignment, `branchId`, `salary` | Employee with salary check and any credentials |
| `PATCH /api/employees/:id/designation` | `employee:designation` | Assignment, optional `salary` | Employee with salary check and any credentials |
| `PATCH /api/employees/:id/resolve-designation` | `employee:resolve-designation` | Assignment | Employee with salary check and any credentials |
| `PATCH /api/employees/:id/salary` | `employee:salary` | `salary`, `reason` | Employee |
| `PATCH /api/employees/:id/reset-password` | `employee:reset-password` | Empty | Temporary credential fields only |
| `PATCH /api/employees/:id/assign-branch` | `employee:transfer` | `branchId` | Initially unassigned manager after placement |
| `GET /api/employees/:id/history` | `employee:history` | None | Employment events |
| `GET /api/employees/:id/salary-history` | `employee:history` | None | Salary decisions |
| `GET /api/employees/:id/branch-history` | `employee:history` | None | Assignment periods |
| `GET /api/employees/:id/designation-history` | `employee:history` | None | Designation changes |
| `GET /api/employees/:id/transfers` | `employee:transfer` | None | Transfer rows, newest request first |
| `POST /api/employees/:id/transfers` | `employee:transfer` | `destinationBranchId`, `reason`, optional `destinationDesignationId` | Pending transfer |
| `PATCH /api/employees/:id/transfers/:transferId/cancel` | `employee:transfer` | Empty | Cancelled transfer |

## Inputs

The [employee validator](../../../services/api/src/modules/organization-management/employee/application/validators/EmployeeValidator.js) rejects unknown fields. [Shared validation](../../../services/api/src/shared/validation/workforceInputs.js) normalizes UUID case. Text must be a string without NUL and nonblank after trimming except search. Limits apply before trimming.

- **Registration** requires `name`, `designationId` and `salary`. Supply `branchId` for assigned staff. A manager caller defaults to their own branch. Only an owner creating a manager can leave the resulting assignment null. Include `email` for a login. Optional profile fields follow below. Omit `bonus`, role, status, password and tenant.
- **Profile** accepts `name` (150), `phone` (30), `cnic` (30), `email` (255, normalized lowercase with a dotted domain) and `joiningDate` (real `YYYY-MM-DD` date). Send at least one field. Omission preserves values. Null and blank values cannot clear fields. Operator and manager email edits are rejected, even if unchanged.
- **Assignment** requires `designationId`. Optional fields are `confirmAccountChange`, `email` and `reason`. A role transition involving login requires literal `true` confirmation. Supply email only for a destination login during role change or rehire, with a stored or supplied address available. Including salary in a designation change requires a reason. Rehire requires a reason when pay changes.
- **Salary** accepts nonnegative decimal numbers or strings with 1–10 whole digits and up to two decimal places. Prefer strings for salary. Reasons are text up to 1,000 characters. See [employment rules](../technical/business-rules.md#employee-lifecycle-and-pay).

Example registration with an assigned operator designation and an applicable salary range follows.

```json
{"name":"Example Operator","branchId":"10000000-0000-4000-8000-000000000001","designationId":"20000000-0000-4000-8000-000000000002","email":"operator@example.test","salary":"35000.25","joiningDate":"2026-03-01"}
```

A salary adjustment uses its own PATCH body.

```json
{"salary":"36000.50","reason":"Annual review"}
```

## Reads and sensitive fields

`GET /api/employees?page=1&limit=20&employmentStatus=active&unresolved=false` returns employees ordered by name then ID. Page and limit are positive integers of up to eight digits, default 1 and 20, limit at most 100. Filters include `branchId`, `designationId`, `employmentStatus` (active, inactive, terminated), `unresolved` and `salaryViolation` (literal true or false strings), and `search` (100, case-insensitive SQL pattern over name, phone, email and CNIC). Unresolved rows count as salary violations for filtering. There is no total count.

```json
{"success":true,"data":{"items":[],"page":1,"limit":20}}
```

[Employee rows](../../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js) use snake_case, including `id`, `tenant_id`, `branch_id`, `designation_id`, `role`, profile, `joining_date`, `employment_status`, salary, bonus, termination metadata and timestamps. List items add `designation_name` and `salary_violation`. Detail adds `salary_violation`, `account_status`, `must_change_password` and `login_eligible`. A violation is null, `unresolved`, `below_minimum` or `above_maximum`. Account fields can be null and login eligibility can be false independently of employment. Histories are unpaginated arrays, newest first. See [history fields and scope](../technical/database-design.md#employee-records-and-history).

New credentials use `temporaryPassword`, `temporaryPasswordExpiresAt` and `mustChangePassword`. Follow [secure delivery](../technical/frontend-integration.md#owner-portal-employees). Re-read detail after mutations.

## Errors

Use HTTP status and `message`. Authentication middleware can include additional fields. A missing or out-of-scope employee normally yields this 404.

```json
{"message":"Employee not found"}
```

| HTTP | Typical causes |
| --- | --- |
| 400 | Invalid fields, IDs, dates, amounts, missing reason or confirmation, unsupported profile change |
| 401 | Missing, expired, revoked or invalid authentication |
| 403 | Missing grant, restricted session, failed actor recheck or prohibited branch/owner action |
| 404 | Employee outside scope, unavailable active branch or designation, missing pending transfer |
| 409 | Duplicate identity or pending transfer, unchanged salary, invalid transition, capacity or account conflict |
| 422 | Salary outside the applicable range |
| 500 | Unexpected error. Refresh before retrying a mutation, especially credential issuance. |
