# Transaction boundaries and concurrency

## Ownership

[PostgresUnitOfWork.execute](../../../services/api/src/config/PostgresUnitOfWork.js) acquires one client from the pool, sends BEGIN, awaits the callback with that client, sends COMMIT and returns the callback result. Inside the try block, a rejected BEGIN, callback or COMMIT leads to an attempted ROLLBACK. If rollback succeeds the original error is rethrown. The finally block releases the acquired client on either path.

Acquisition failure occurs before the try block. There is no client to release in that case. A rollback error can replace the initial error. A communication failure at commit can leave the result uncertain. The helper does not select a custom isolation level, add row locks, establish savepoints or retry transactions.

| Operation | Who owns the boundary? |
| --- | --- |
| auditLogService.log(event, client) | The caller. The repository awaits an INSERT on the supplied client. |
| auditLogService.log(event) | The pool executes a standalone statement. It cannot roll back with a separate business transaction. |
| notificationService.notifyMany(event, client) | The caller. After domain validation, audience locking and INSERT use that client directly. |
| notificationService.notifyMany(event) | The service starts its own unit of work after validation. A surrounding operation on another connection cannot roll it back. |
| Inbox list, count, read one and read all | Each uses a separate pool statement. Authentication and permission reads precede it. List and count are not a shared snapshot. |
| Audit lookup | Caller client when supplied, otherwise a pool query. |

Reusing a client only provides grouped rollback when that client is inside an open transaction. Passing a pool or omitting a client does not automatically join a transaction. The callback must await participating work and propagate failures.

## Manual purchase approval

[PurchaseService](../../../services/api/src/modules/procurement/purchase/application/services/PurchaseService.js) and [ApprovePurchase](../../../services/api/src/modules/procurement/purchase/application/usecases/approve-purchase.js) coordinate a financial example. The [repository](../../../services/api/src/modules/procurement/purchase/infrastructure/postgres-purchase-repository.js) applies the row locks.

1. After initial actor and input checks, begin a unit of work. Lock the authenticated tenant FOR UPDATE and the scoped branch FOR SHARE. Require an available tenant and active, undeleted branch. Recheck permission and lock the scoped purchase FOR UPDATE. Compare its expected version.
2. Check pending status, receipt absence, vendor, products and unit data. Reserve identifiers, save approval, verify the total and audit purchase.approved.
3. Receive serialized units and require a complete receipt. Release reservations, save received status, post the vendor ledger receipt and audit purchase.received.
4. Insert the owner notification and, when the original operator remains available, the approval notification. The key combines purchase, ID, event, version and audience. A missing mandatory audience or a short insert raises a conflict. Automatic approval uses a different event and omits the separate operator approval step.
5. Commit only after awaited calls succeed. A thrown stock, ledger, audit or delivery error before commit rolls back the participating writes. Tenant locking coordinates with branch mutation. The unit of work itself does not enforce that order.

## Participation policy publication

[ParticipationOperation](../../../services/api/src/modules/organization-policies/application/usecases/participation/ParticipationOperation.js) locks the tenant for writes and rechecks owner authority. [Publication](../../../services/api/src/modules/organization-policies/application/usecases/participation/PublishParticipationLimits.js) reads the current version after locking, rejects stale IDs, writes the policy, audits it and fetches eligible recipients. An empty audience skips notification. A failed attempted insert propagates. All these calls share the business client.

## Concurrent delivery and reading

PostgresNotificationRepository locks users in ID order and inserts recipients in order. The partial unique index arbitrates concurrent deliveries of the same recipient/key. ON CONFLICT DO NOTHING returns only inserted rows. The service does not equate a duplicate with a delivery error. The business caller may enforce a stricter count.

Marking one item uses a single UPDATE with COALESCE to preserve the first read time under retries. Mark-all touches unread rows matching its statement. It does not lock out future deliveries. Refresh the count after either mutation. See [activity views](../diagrams/activity/transaction-boundary.drawio) and [technical sequences](../diagrams/sequence/transactional-audit-notification.drawio).
