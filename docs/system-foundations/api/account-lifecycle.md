# BE-SF2 — Account lifecycle through organization routes

These nine operations are owned by Tenant, Manager and Employee. All require a normal Bearer session. IDs below identify employees, including manager IDs. There is no public account administration router. See [account lifecycle scenarios (design)](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/system-foundations/use-cases/account-lifecycle.md) and [authorization](../technical/authorization-rbac.md).

## Scenario-to-endpoint mapping

Use the manager path for a manager and the employee path for an operator. Only tenant owners administer managers. An authorized manager can act on operators in the same active branch.

| Scenario | Endpoint | Decision and recovery |
| --- | --- | --- |
| BE-SF2-01 | `POST /api/tenant` | Platform authority is required (403). Failed provisioning leaves no new tenant. Untyped registration errors can surface as 500. |
| BE-SF2-02 | `POST /api/manager` | Only the owner may create the manager and linked login. Duplicate or capacity conflicts can give 409. Deliver the temporary credential once. |
| BE-SF2-03 | `POST /api/employees` | Use an eligible operator designation and active permitted branch. Scope denial gives 403. A non-login job does not issue credentials. |
| BE-SF2-04 | `PATCH /api/manager/:id/reset-password` or `PATCH /api/employees/:id/reset-password` | Reset requires active employment and login. Missing authority gives 403. A locked login gives 409. Deliver the new credential and expiry once. |
| BE-SF2-05 | `PATCH /api/manager/:id/deactivate` or `PATCH /api/employees/:id/deactivate` | Scope denial gives 403. Check employment and login separately after a transition conflict. Prior sessions fail after deactivation. |
| BE-SF2-06 | `PATCH /api/manager/:id/reactivate` or `PATCH /api/employees/:id/reactivate` | A locked login or capacity conflict can give 409. Reactivation does not renew an expired temporary password. A newly provisioned login requires password replacement. |

## Provisioning

| Method and path | Actor and required codes | Input | Result |
| --- | --- | --- | --- |
| POST /api/tenant | Platform admin with tenant:create | Tenant registration below | 201 tenant and first owner credential |
| POST /api/manager | Owner with manager:create and employee:create | Manager profile below | 201 manager summary and temporary credential |
| POST /api/employees | Owner or scoped manager with employee:create and operator:create for operator provisioning | Employee profile below | 201 employee data, credentials for login provisioning |

### POST /api/tenant

```json
{"businessName":"Example Store","ownerName":"Example Owner","ownerPhone":"<phone>","email":"owner@example.test","ownerCnic":"<formatted CNIC>","headOfficeAddress":"Example Street","packageType":"BASIC","subscriptionDue":"2027-01-01"}
```

All eight fields are required. Business and owner names need two and three trimmed characters respectively. Supply a valid email, 10–15 phone digits with optional leading plus, CNIC in 5-7-1 hyphenated digits, a parseable date and BASIC, STANDARD or PREMIUM. Replace placeholders before use. The tenant email becomes the owner's login. Success includes success true, message Tenant created successfully and data containing the tenant plus credential fields. Platform authority is checked again during provisioning.

### POST /api/manager

```json
{"name":"Example Manager","email":"manager@example.test","branchId":null,"salary":"35000.00"}
```

Name and login email are required. Optional phone, cnic, joiningDate, branchId, salary and bonus follow the [manager contract](../../../services/api/src/modules/organization-management/manager/MANAGER_API.md). The system resolves the manager designation. A missing assignment is supported. Salary and branch capacity rules apply. Creation returns success, message and data.

### POST /api/employees

```json
{"name":"Example Operator","email":"operator@example.test","branchId":"<branch UUID>","designationId":"<operator designation UUID>","salary":"35000.00","joiningDate":"2026-01-12"}
```

For a Data Operator use the active system designation, valid login email and active permitted branch. Salary must meet policy. A non-login designation does not automatically create credentials. See [employee inputs and account effects](../../../services/api/src/modules/organization-management/employee/README.md) for rehire, designation changes, termination and branch reassignment. These operations can change access without a password reset.

## Lifecycle mutations

Send an empty JSON object and the target UUID. Manager handlers dispatch the selected action with an empty payload. Do not include a password or actor identity.

| PATCH path | Required grants | HTTP 200 data |
| --- | --- | --- |
| /api/manager/:id/reset-password | manager:reset-password and employee:reset-password | Manager summary and temporary credential |
| /api/manager/:id/deactivate | manager:deactivate and employee:deactivate | Inactive summary |
| /api/manager/:id/reactivate | manager:reactivate and employee:reactivate | Active summary, credential only if newly provisioned |
| /api/employees/:id/reset-password | employee:reset-password and operator:reset-password | Temporary credential |
| /api/employees/:id/deactivate | employee:deactivate and operator:deactivate for linked operator | Updated employee |
| /api/employees/:id/reactivate | employee:reactivate and operator:reactivate for existing operator | Updated employee, operator:create if provisioning needed |

Manager routes require the tenant owner. For operators, owners act within their tenant and managers within their own active branch. Use the dedicated manager workflow for manager resets. Active employment and an active linked login are required to reset. An expired temporary password may be reset. Reset cannot unlock a locked login. Existing account reactivation does not automatically replace an expired credential.

```http
PATCH /api/employees/<employee UUID>/reset-password
Authorization: Bearer <ordinary token>
Content-Type: application/json

{}
```

```json
{"success":true,"data":{"temporaryPassword":"<deliver once>","temporaryPasswordExpiresAt":"2027-01-02T10:00:00.000Z","mustChangePassword":true}}
```

Employee responses and manager lifecycle responses use success and data. Credential-bearing operations include the three fields above in data. Show the password to the authorized issuer once and clear it. Later reads cannot recover it. Use [login and replacement](authentication.md) for the recipient.

## Errors and recovery

| HTTP | Condition | Action |
| --- | --- | --- |
| 400 | Invalid manager UUID or rejected employee input | Correct the path or profile |
| 401 | Session failed | Sign in again |
| 403 | Owner, permission, branch or account authorization failed | Check current role, scope and grants |
| 404 | Target unavailable in the owning workflow | Reload the permitted directory |
| 409 | Unavailable account, inactive employment, duplicate employee or capacity conflict | Refresh employment and account state separately |
| 500 | Unclassified failure, including untyped tenant validation and duplicate errors | Verify outcome before retrying |

Errors can be message-only, for example `{"message":"Account unavailable"}`. A second reset replaces the previous credential. No idempotency contract is exposed for these actions.
