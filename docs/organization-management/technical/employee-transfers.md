# Employee transfers

[Employee API](../api/employees.md) · [Manager assignments](business-rules.md#assignment-through-employee-management) · [Issues](../implementation-issues.md#employee-management)

## Request and cancellation

All four assignment and transfer routes require the tenant owner and `employee:transfer`. Initial manager placement is immediate and writes no scheduled transfer. For an active, assigned employee with a resolved designation, send this body to `POST /api/employees/:id/transfers`.

```json
{"destinationBranchId":"30000000-0000-4000-8000-000000000003","reason":"Staff rotation"}
```

[Scheduling](../../../services/api/src/modules/organization-management/employee/application/usecases/Transfers.js) checks the source branch and a different, active destination in the same tenant. It defaults the destination designation to the current one. Supply `destinationDesignationId` for a compatible replacement. A non-login role can change to another non-login role. A login role must remain the same and have a linked account. The link check verifies account type, role and non-deletion without requiring active status. Scheduling checks manager capacity and, when the designation changes, salary. It reserves no slot.

The response includes transfer `id`, `employee_id`, source and destination branch and designation IDs, `reason`, `requested_by`, `requested_at`, `effective_at` and `status`. Read `GET /api/employees/:id/transfers` to reconcile an uncertain result. [Migration 027](../../../services/database/migrations/027_employee_transfers.js) enforces tenant-scoped references, different branches, a future effective instant, one pending request per employee and immutable terminal records.

| From pending | Stored outcome |
| --- | --- |
| Cancelled | `cancelled_by` and `cancelled_at`. Owner PATCH with an empty object or automatic termination cancellation. A due but still pending request can be cancelled. A repeated explicit cancellation returns 404. |
| Completed | `processed_at`. Assignment and history commit together. |
| Failed | `processed_at` and `failure_reason`. Assignment is unchanged by this attempt. Correct the cause and schedule a new request. |

## Effective time and access

The [calendar repository](../../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresCalendarRepository.js) computes the tenant business date. [Policy logic](../../../services/api/src/modules/organization-policies/application/services/OrganizationPolicyService.js) adds one calendar day via the scheduling use case and resolves midnight in the incoming date’s zone. The fallback is `Asia/Karachi`. Weekends and holidays are included. For example, midnight on 2 March 2026 in Karachi is 19:00 UTC on 1 March. Later policy changes do not rewrite the stored instant.

At that instant a still-pending transfer blocks [authentication](../../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js), including use of an existing session. A failed or cancelled request removes this particular block. A completed move changes the employee branch and invalidates previous sessions. Deactivation alone leaves the request pending. An employee still inactive when processed fails validation.

## Worker and concurrency

Deploy the [worker](../../../services/api/src/modules/organization-management/employee/worker.js) separately from the API against the same migrated environment. From `services/api` its entry point is `node src/modules/organization-management/employee/worker.js`. It runs immediately, waits 15 seconds after each pass and handles SIGINT or SIGTERM after ongoing work. Monitor overdue pending rows and repeated retries. Without processing or cancellation, affected logins can stay blocked.

1. The [transfer repository](../../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresTransferRepository.js) lists due pending rows for live active or trial tenants in effective time and ID order. Each candidate gets an independent unit of work. Recheck tenant eligibility under the tenant update lock. Ineligible tenants retain pending rows.
2. Claim the still-due pending row with `FOR UPDATE SKIP LOCKED`. A concurrent cancellation or completed claim leaves no work. Recheck the requesting owner’s current authority without requiring the original session token. Lock the employee and compare both source IDs.
3. Repeat destination checks, including salary even when the designation is unchanged. Before any mutation a validation error with HTTP status 400, 403, 404, 409 or 422 records failure and `employee.transfer_failed`. Infrastructure or later write failures roll back and leave the row pending. The worker’s `retry` result is transient.
4. On success update the employee, close and open branch periods at the stored effective time, record any designation change and log `account.branch_reassigned` for a login. Mark completed and record `employee.transfer_completed` in the same transaction. Scheduling and cancellation emit `employee.transfer_scheduled` and `employee.transfer_cancelled`. Audit or notification failure rolls back the entire attempt.

The current path has no employee cash-settlement check. The [module note](../../../services/api/src/modules/organization-management/employee/README.md) describes a future dependency. Branch financial closure checks do not run during transfer.

Regression references include [competing schedules and claims](../../../services/api/test/employee-operations.test.js), [timezone changes](../../../services/api/test/attendance-defaults.test.js) and [tenant eligibility](../../../services/api/test/tenant-lifecycle-postgres.js).

## Competing operations

[Editable sequence](../diagrams/sequence/scheduled-employee-transfer.drawio) · [Lock ordering](module-integration.md#transaction-and-lock-ordering) · [Open findings](../implementation-issues.md#employee-management)

| Race | Enforced behavior or remaining risk |
| --- | --- |
| Two schedules | Tenant serialization and the partial unique index permit one pending request. A conflicting insert maps to 409. |
| Two workers or worker versus cancellation | Candidate selection reserves nothing. All cooperating writers lock the tenant first. Cancellation locks the employee before updating the pending request. Execution claims the request before locking the employee. The common tenant lock serializes those opposite inner orders. An already terminal row is skipped or cancellation returns 404. |
| Closure, termination or suspension | Recheck current state under the tenant lock. A committed termination cancels pending work. Suspension or tenant deletion skips processing. A now-unavailable destination can cause a recorded failure. |
| Delayed execution after a salary change | OM-E02 remains a history attribution risk. A synthetic application fixture recorded the old branch on a salary change before a delayed move passed the scheduled instant to history. The repository uses statement time for pay events and the supplied instant for branch periods. This fixture did not verify persisted timestamps or report visibility. |
| Scheduling across midnight | OM-E05 remains suspected. The business date and insert time are obtained separately. Tenant locks serialize writers without stopping the database clock. Test a request crossing the boundary against migration 027 before asserting an HTTP outcome. |

[Existing cases](../../../services/api/test/employee-operations.test.js#L188) cover competing schedules, validation failure, audit rollback, concurrent claims and worker restart. [Calendar tests](../../../services/api/test/attendance-defaults.test.js#L159) preserve stored instants across policy changes. Neither cited suite demonstrates the two timing cases above.
