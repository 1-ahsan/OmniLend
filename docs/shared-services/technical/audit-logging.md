# Centralized audit logging

## Call chain

The [audit composition root](../../../services/api/src/shared/audit-logging/index.js) injects PostgresAuditLogRepository into CreateAuditLog and two lookup use cases. AuditLogService exposes log, getById and getByTenant internally. No Express audit router is mounted. The repository contract covers create, findById and findByTenant. Those methods do not authenticate a caller.

The audit composition root also exports `hasVersionedEvent` directly from the repository. The [Person module](../../../services/api/src/modules/identity/person/person.module.js) injects it into [ApprovePersonCorrection](../../../services/api/src/modules/identity/person/application/usecases/corrections/ApprovePersonCorrection.js). Approval requires a `person.correction_review_viewed` event for the current correction version, reviewer, tenant and branch. The lookup requires a client in an active transaction.

| Service field | Storage | Responsibility |
| --- | --- | --- |
| tenantId | tenant_id | Use the authorized business tenant. Platform self-service has a narrow exception below. |
| userId | actor_user_id | Pass the authenticated actor ID. Omission becomes null. actorUserId is the notification field, not the central writer input. |
| branchId | branch_id | Optional operating or affected branch supplied by the producer. |
| action | action | Required operation name. Preserve case, including uppercase catalog actions. |
| entityType, entityId | entity_type, entity_id | Required subject type and UUID. The producer verifies ownership. |
| oldValues, newValues | old_values, new_values | Optional JSON object snapshots, default null. |
| metadata | metadata | JSON object, default empty. Reasons, versions and importance depend on the caller. |

[CreateAuditLog](../../../services/api/src/shared/audit-logging/application/usecases/CreateAuditLog.js) rejects missing required fields and supplied non-object or array snapshots. Its null-tenant exception requires platform_account, account.password_changed and userId equal to entityId. The [database check](database-design.md) also requires a non-null actor and null branch. A tenant owner reset is not a platform self-change.

### Example of an internal event

```json
{
  "tenantId":"00000000-0000-4000-8000-000000000001",
  "userId":"00000000-0000-4000-8000-000000000002",
  "branchId":"00000000-0000-4000-8000-000000000003",
  "entityType":"person_correction",
  "entityId":"00000000-0000-4000-8000-000000000004",
  "action":"person.correction_approved",
  "oldValues":{"status":"pending","version":2},
  "newValues":{"status":"approved","version":3},
  "metadata":{"personId":"00000000-0000-4000-8000-000000000005","personVersion":1}
}
```

## Read and write boundaries

log returns the inserted row. Supplying a transaction client lets the write roll back with the caller. Without a client the [repository](../../../services/api/src/shared/audit-logging/infrastructure/repositories/PostgresAuditRepository.js) uses the pool for an independent statement. Validation and SQL errors propagate. A separate successful write cannot be undone by rolling back another connection.

getById requires id and tenantId and returns a row or null. getByTenant requires tenantId. Optional equality filters are action, entityType, entityId, actorUserId and branchId. Inclusive from and to bounds apply to created_at. Rows sort by created_at then id descending. The repository defaults limit to 20, bounds it to 1–100 and floors negative offsets at zero. These are internal numeric conversions, not HTTP pagination validation. Neither lookup accepts a null tenant, so this interface cannot retrieve the platform exception.

## Privacy and retention

- AccountEvents passes null snapshots for password completion and records issuance metadata without credentials. Person correction audit uses status, request version and Person references. Sensitive Person views record access before returning the profile.
- EmployeeEvents can include compensation and contact information. A profile edit records cnicChanged rather than the CNIC value. Procurement can include amounts and reasons. These records still require restricted access.
- The generic writer has no field-level redactor or independent tenant/actor/branch consistency check. Producer-specific filtering is essential. A metadata important flag alone neither sends a notification nor grants access.
- [Draft registration](../../../services/api/src/modules/sales/sale-draft/sale-draft.module.js) uses a separate DraftAuditRepository with the shared creation abstraction. Draft snapshots and access events go to sale_draft_audit. Migration 046 cascades that history on draft deletion. The permanent branch deletion audit keeps a discarded count.
- Migration 040 writes purchase.ledger_reconciled directly in SQL. Ordinary login updates last_login_at without a central login event. Inbox read operations do not invoke the audit service.

No universal auditing or append-only guarantee follows from the absence of update and delete methods. Foreign-key actions can change stored attribution. See [integration examples](module-integration.md).
