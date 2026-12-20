# Employee operations

Apply migrations 026 and 027 through the normal database deployment before starting this API version. Authentication checks pending transfers. Deploy the API and worker together and stop both before rolling back the migrations. Rolling back removes the new history and transfer tables.

## Transfer worker

From services/api with the API's database environment, run a separate supervised process.

```sh
node src/employee/worker.js
```

The process polls immediately and then every 15 seconds. SIGINT and SIGTERM stop polling after the current pass. Multiple instances may run. Each claim takes a tenant lock and a pending row lock. Restarting processes overdue rows automatically. Retry logs contain transfer IDs and error codes. Monitor retries and pending age.

The effective time is midnight at the start of the next calendar date in the tenant's configured timezone, including weekends and holidays. The fallback is Asia/Karachi. A due pending transfer blocks sign-in and session use. Successful processing records branch periods at the scheduled time and revokes old sessions. An invalid assignment, revoked requesting owner permission, configured salary range violation or capacity conflict fails the transfer and retains the original branch. Review the failure and schedule a new transfer after correction. Infrastructure errors roll back the transaction and leave it pending.

## API

Use authenticated requests under /api/employees. The caller's session supplies tenant and actor. Replace placeholders with tenant UUIDs. Send decimal amounts as strings. Successful responses use `{"success":true,"data":...}`. Creation and scheduling return HTTP 201. Login provisioning, restoration on rehire and password reset return temporary credentials once. Do not log or cache these responses.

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
