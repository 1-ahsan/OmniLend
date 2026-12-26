# Organization management — Module integration

[Guide index](../README.md) · [Branch API](../api/branches.md) · [Audit logging](../../shared-services/technical/audit-logging.md) · [Database design](database-design.md)

## Write boundaries

The [module entry point](../../../services/api/src/modules/organization-management/tenant/index.js) injects use cases directly into the controller. Each mutation uses [PostgresUnitOfWork](../../../services/api/src/config/PostgresUnitOfWork.js). It checks out one client, begins a transaction, commits on success, attempts rollback on failure and releases the client in all cases. Every participating write and audit call receives that client.

| Operation | Work inside the transaction |
| --- | --- |
| Registration | Check identifier reservations, insert the active tenant, record `tenant.created`, then invoke [UserService](../../../services/api/src/system-foundations/users/UserService.js) to create an OWNER account. [AccountLifecycle.issue](../../../services/api/src/system-foundations/users/Application/usecases/AccountLifecycle.js) sets credential expiry and emits `account.created` through [AccountEvents](../../../services/api/src/system-foundations/users/Application/AccountEvents.js). Return the combined response after commit. |
| Profile | Lock the tenant, validate against its current state, check changed identifiers, update provided fields and audit the persisted row. |
| Suspend or activate | Lock the tenant, check source state, apply a conditional update and record the transition. A competing transition can return 409. |
| [Soft deletion](../../../services/api/src/modules/organization-management/tenant/application/usecases/softDeleteTenant.js) | Lock the suspended tenant, set deletion and update timestamps, increment token versions for all its accounts, then record the deletion. Revocation or audit failure rolls back every change. |
| [Payment](../../../services/api/src/modules/organization-management/tenant/application/usecases/UpdateTenantPayment.js) | Lock the tenant, resolve any replay, validate payment and locked due date, update the date, insert the ledger row and record the audit. A failed insert or audit restores the prior date and leaves the key available. |

### Locking and competing work

- [Tenant repository](../../../services/api/src/modules/organization-management/tenant/infrastructure/repositories/PostgresTenantRepository.js) uses `SELECT ... FOR UPDATE` by ID. The mutation wrapper filters deleted rows after locking. The shared raw locking method retains its existing return shape. A second deletion sees 404. An activation that commits first makes deletion fail with 409.
- The lock serializes payments for one tenant. Concurrent requests with a shared key can commit only one payment. Different keys still require each new date to advance the last committed due date. Profile writes have no version precondition, so later edits to the same field can overwrite earlier edits.
- [Organization policies](../../../services/api/src/modules/organization-policies/infrastructure/repositories/PostgresPolicyRepository.js) lock eligible tenant rows for update. The [transfer poller](../../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresTransferRepository.js) selects due work for active or trial, non-deleted tenants. The [processor](../../../services/api/src/modules/organization-management/employee/application/usecases/Transfers.js) rechecks under lock before claiming. Ineligible work stays pending.
- [Product writes](../../../services/api/src/modules/product-installment/infrastructure/repositories/PostgresProductRepository.js) hold a tenant share lock. [Plan mutations](../../../services/api/src/modules/product-installment/application/services/InstallmentPlanService.js) check eligibility before locking the actor, then lock the product before the plan. A lifecycle change waits for earlier eligible writes. A waiting write rechecks eligibility after the lifecycle change commits.

## Audit contract

[TenantAudit](../../../services/api/src/modules/organization-management/tenant/application/TenantAudit.js) calls the shared audit service with the verified platform administrator's user ID, target tenant UUID as both tenant and entity ID, entity type `tenant` and null branch. The administrator's own tenant membership is null. The owner provisioning event uses entity type `user_account` and the new owner's user ID.

| Event | Old and new projections | Metadata |
| --- | --- | --- |
| `tenant.created` | Null to status, configured package, calendar due date and addon count | Important |
| `tenant.updated` | Changed package and addon count when applicable. Personal fields contribute names only. | `changedFields` and important only for a package change |
| `tenant.suspended`, `tenant.activated` | Status, suspension timestamp and `reasonProvided` on both sides | Important |
| `tenant.deleted` | Suspended status retained, null to persisted deletion timestamp | Important and `revokedAccountCount` |
| `tenant.subscription_payment_recorded` | Previous and new calendar due dates | Important, `paymentId`, two-decimal amount string and `paymentDate` |

The projections exclude raw suspension reasons, credentials, tokens, contact details, CNIC, names and addon text. An unchanged profile submission can still produce an event with an empty change list. Payment replay returns before any new event. The importance flag does not itself send a notification.

## Verification

[Lifecycle PostgreSQL coverage](../../../services/api/test/tenant-lifecycle-postgres.js) checks competing deletion, session invalidation, failed audit rollback, pending transfers and blocked writes. [Payment integration coverage](../../../services/api/test/tenant-subscription.test.js) checks replay, competing dates, uniqueness and ledger immutability. [Audit fixtures](../../../services/api/test/tenant-audit.test.js) exercise projections and failure paths.

## Branch closure and audit

The [organization entry point](../../../services/api/src/modules/organization-management/index.js) supplies the tenant lock, repository, correction service, owner lookup, audit and notification services. Deletion also receives the Sales draft cleanup operation.

1. [BranchMutation](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/BranchMutation.js) starts one unit of work and locks the authenticated tenant `FOR UPDATE`. It requires a non-deleted active or trial tenant. Existing branch mutations next lock the non-deleted branch by tenant and ID `FOR UPDATE`. Creation checks capacity under the tenant lock. Concurrent creates therefore compete for the last slot in order.
2. Updates merge against the locked branch. Status requests that already match return the existing row without a write. For a real closure, run the [financial and inventory checks](business-rules.md#branch-closure-checks) before cleanup. Financial writers following the tenant-first, branch-share lock order must finish before the branch can close or recheck eligibility after waiting.
3. [The person correction service](../../../services/api/src/modules/identity/person/application/services/PersonCorrectionService.js) rechecks OWNER access and the relevant branch grant. [Withdrawal](../../../services/api/src/modules/identity/person/application/usecases/corrections/WithdrawBranchCorrections.js) locks affected people in UUID order, then pending requests for that branch. Each request becomes withdrawn with a new version, resolver and timestamp. Its payload is removed. A redacted `person.correction_auto_withdrawn` event records the cause and versions. No correction-specific notification is sent. Reactivation does not reopen requests.
4. Only deletion calls [Sales draft cleanup](../../../services/api/src/modules/sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js). It permanently discards saved drafts for this tenant and branch, including provisional profiles, participants, create receipts and draft audit history. Participation slots are released. Discarded create requests lose their replay receipts. Permanent identities, other branches, financial history and tenant draft numbering survive. Deactivation retains drafts and participation. Activation restores access subject to authorization.
5. Write the branch change, audit it and notify eligible owners for important events using the same client. Any failure, including a trigger rejection, failed cleanup, audit or notification insert, rolls back the entire mutation. Two competing deletes yield one success and one 404.

| Audit action | Old and new branch values | Important and notified |
| --- | --- | --- |
| `branch.created` | Null to inserted row | Yes |
| `branch.updated` | Locked row to saved profile | No |
| `branch.deactivated` | Active to inactive | Yes |
| `branch.activated` | Inactive to active | Yes |
| `branch.deleted` | Existing row to timestamped retained row | Yes |

Events carry the authenticated actor, tenant, entity type `branch` and branch ID as both entity and branch reference. Branch snapshots contain profile data. A supplied deactivation or deletion reason is recorded as trimmed text. Deletion adds `metadata.discardedDrafts` as a count. Important events use the same notification type and the title `Branch update` when [eligible owners](../../../services/api/src/modules/organization-management/employee/index.js) exist.

Regression references include [branch management](../../../services/api/test/branch-management.test.js), [stock transfer races](../../../services/api/test/stock-transfer-management.test.js), [correction closure](../../../services/api/test/person-correction-branch-lifecycle.js) and [draft cleanup races](../../../services/api/test/participation-concurrency.js).

## Manager writes and audit

The [organization module](../../../services/api/src/modules/organization-management/index.js) delegates creation, profile edits and the three lifecycle actions to [employee operations](../../../services/api/src/modules/organization-management/employee/index.js). Manager repository reads supply the API projection. Its standalone write methods do not implement these routes.

1. [EmployeeOperation](../../../services/api/src/modules/organization-management/employee/application/usecases/EmployeeOperation.js) validates input and starts a PostgreSQL unit of work. Lock the live active or trial tenant `FOR UPDATE`. Recheck the owner, session version, employee grant and manager grant. For existing targets lock the tenant employee, require role `manager` and verify the expected system designation.
2. [Employee mutations](../../../services/api/src/modules/organization-management/employee/application/usecases/EmployeeOperations.js) use the same client for policy checks, applicable branch share locks, employee writes and history. Creation records employment, designation, salary and any initial assignment. The tenant lock serializes competing requests for the last slot.
3. [UserService](../../../services/api/src/system-foundations/users/UserService.js) invokes [account lifecycle](../../../services/api/src/system-foundations/users/Application/usecases/AccountLifecycle.js) with the transaction client. It rechecks the account operation and locks existing linked accounts. The [response projection](../../../services/api/src/modules/organization-management/manager/application/usecases/manager/GetManagerById.js) reloads the summary before commit. Failure at any step, including audit, notification or projection, rolls back the write.

| Operation | Employee event | Account event when applicable |
| --- | --- | --- |
| Create | `employee.created` | `account.created` |
| Profile edit | `employee.updated` | None |
| Deactivate | `employee.deactivated` | `account.deactivated` for an active login |
| Reactivate | `employee.reactivated` | `account.reactivated` or `account.created` |
| Reset | None | `account.password_reset` |
| Initial placement or completed move | `employee.branch_assigned` or `employee.transfer_completed` | `account.branch_reassigned` |

[Employee events](../../../services/api/src/modules/organization-management/employee/application/services/EmployeeEvents.js) also record `employee.transfer_scheduled`, `employee.transfer_cancelled` and `employee.transfer_failed`. Snapshots include assignment, designation, employment, salary and bonus. Profile updates include contact fields and a CNIC change flag instead of the raw CNIC. Profile edits alone have `important: false`. Account events identify the user account and exclude credentials. Both paths attribute tenant, actor and applicable branch and notify eligible recipients in the transaction. See [manager regression scenarios](../../../services/api/test/manager-management.test.js).

## Employee access and audit

[EmployeeOperation](../../../services/api/src/modules/organization-management/employee/application/usecases/EmployeeOperation.js) validates before entering [PostgresUnitOfWork](../../../services/api/src/config/PostgresUnitOfWork.js). Writes lock the active or trial, non-deleted tenant for update before actor and target checks. Reads also use a transaction. The [repository](../../../services/api/src/modules/organization-management/employee/infrastructure/repositories/PostgresEmployeeRepository.js) rechecks active identity, token version, password state, tenant, role and employee grant with share locks on actor, grant and tenant. Manager callers require an active assignment in a live active branch without a due pending transfer. Existing write targets lock for update. Assignment validation share-locks applicable branch and designation rows.

- [Employee routes](../api/employees.md) check employee grants. The [manager adapter](../api/managers.md) adds manager grants for its own operations. Account work additionally rechecks `operator:` or `manager:` with suffix `create`, `deactivate`, `reactivate` or `reset-password` as invoked. Termination invokes deactivation for login roles. Provisioning on rehire or missing-account recovery invokes create.
- [EmployeeEvents](../../../services/api/src/modules/organization-management/employee/application/services/EmployeeEvents.js) emits `employee.created`, `employee.updated`, `employee.salary_changed`, `employee.designation_changed`, `employee.designation_resolved`, `employee.deactivated`, `employee.reactivated`, `employee.terminated` and `employee.rehired`. A pay change during designation change or rehire adds a salary event. See [placement and transfer events](employee-transfers.md#worker-and-concurrency).
- Events identify actor, tenant, employee and resulting branch. Snapshots include role, assignment, employment, salary and bonus. Profile updates include contact fields and a CNIC change flag. Only profile updates lack the important flag. Recipients include active owners and qualifying branch managers with employee view access. Manager changes normally target owners, while transfers consider both branches.
- [Account lifecycle](../../system-foundations/api/account-lifecycle.md) separately records `account.created`, `account.deactivated`, `account.reactivated`, `account.restored`, `account.password_reset` or `account.branch_reassigned` as applicable. Reset emits an account event without an employee profile event. Passwords stay outside snapshots. [Migration 024](../../../services/database/migrations/024_account_lifecycle_security.js) invalidates existing sessions on relevant account, branch, role or employment changes.

The same transaction client carries employee, history, linked login, audit and notification writes. Any failure rolls back the operation. Duplicate-key errors caught by the operation map to 409. See [employee tests](../../../services/api/test/employee-operations.test.js) and [account tests](../../../services/api/test/employee-accounts.test.js).

## Transaction and lock ordering

[Authorization](authorization-rbac.md) · [Physical relationships](database-design.md#physical-relationship-map) · [Transfer races](employee-transfers.md#competing-operations)

Read each row in acquisition order. These are the principal coordination locks. Foreign key checks, triggers and writes can acquire additional locks. Locks survive until transaction completion. HTTP authentication and initial permission middleware run before the business transaction.

| Path and editable sequence | Ordering and atomic boundary |
| --- | --- |
| [Tenant registration](../diagrams/sequence/tenant-registration.drawio) | Validate first. There is no existing target row to lock. Check reservations, insert tenant, audit creation, provision owner and audit account before commit. Unique indexes arbitrate competing inserts. |
| Existing tenant and subscription | Lock tenant for update. A matching payment replay exits before checking the current due date. Otherwise update due date, insert immutable payment and audit. Deletion updates the suspended row, revokes all tenant accounts by version increment and audits the count. |
| [Branch lifecycle](../diagrams/sequence/branch-lifecycle.drawio) | Tenant update lock → existing scoped branch update lock → closure checks → affected people in UUID order and pending corrections → draft cleanup only on deletion → branch write, audit and important notifications. Creation uses the tenant lock for capacity. |
| [Manager coordination](../diagrams/sequence/manager-employee-coordination.drawio) | Tenant update lock → employee actor and grant checks → manager grant check → existing employee update lock and designation check, or system designation lookup for creation. The summary uses the same client before commit. Direct manager GETs use the read projection. |
| [Employee and account lifecycle](../diagrams/sequence/employee-account-lifecycle.drawio) | Tenant update lock → actor and grant share locks → employee update lock → applicable branch and designation share locks. Account authorization rechecks the employee and locks linked users when needed. History, account events, employee events and notifications commit together. Reset performs account work only. |
| [Scheduled transfer](../diagrams/sequence/scheduled-employee-transfer.drawio) | Separate scheduling and execution commits. Worker locks eligible tenant → pending transfer → requester and grant → employee → applicable branches, designation and linked login. It revalidates before moving. |

### Session and event boundaries

A suspended tenant fails eligibility checks. Tenant deletion additionally increments all its account versions without erasing credentials. Branch closure relies on assignment guards and branch eligibility. It does not revoke every tenant account. Employee branch, role and employment changes invalidate linked sessions through [024](../../../services/database/migrations/024_account_lifecycle_security.js), as do covered account security changes. An unchanged profile login link alone causes no version change. A due pending transfer restricts authentication before the move commits.

The diagrams group persistence and shared services to show ordering. A sequence band identifies conditional paths. Return arrows represent results, and the footer describes exceptional outcomes. Follow the event tables above for exact projections and recipients.
