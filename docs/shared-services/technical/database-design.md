# Shared event storage

[Accounts and permissions](../../system-foundations/technical/database-design.md) supply the user and role model. The [two-page ERD](../diagrams/entity-relationship/audit-notifications.drawio) shows the foreign keys of each event table. The following describes the cumulative forward migrations through 054.

## Relationships and deletion

| Child column | Parent | Cardinality per row | Physical deletion |
| --- | --- | --- | --- |
| audit_logs.tenant_id | tenants.id | Zero or one under the platform exception | RESTRICT |
| audit_logs.actor_user_id | users.id | Zero or one | SET NULL, subject to the platform audit check |
| audit_logs.branch_id | branches.id | Zero or one | SET NULL |
| notifications.tenant_id | tenants.id | Zero or one | RESTRICT |
| notifications.recipient_user_id | users.id | Exactly one | RESTRICT |
| notifications.actor_user_id | users.id | Zero or one | SET NULL |

Each parent can be referenced by zero or many rows. Soft deletion does not fire these actions. entity_type and entity_id are logical references without a target foreign key. Notifications have no branch_id or foreign key to audit_logs. A shared transaction or correlation key does not imply a relational link.

## audit_logs

[013](../../../services/database/migrations/013_update_productStructure.js) defines a generated UUID primary key, UUID references above, required action and entity_type (varchar 100), required UUID entity_id, nullable JSONB old_values and new_values, required JSONB metadata defaulting to an empty object, and required timestamptz created_at defaulting to now(). JSON values must be objects when present.

[024](../../../services/database/migrations/024_account_lifecycle_security.js) permits null tenant_id only for platform_account, account.password_changed, null branch_id and a non-null actor equal to entity_id. Removing that actor would violate the check even though the actor foreign key specifies SET NULL. The ordinary foreign keys alone do not prove same-tenant attribution.

| Index | Ordered columns |
| --- | --- |
| idx_audit_logs_tenant_date | tenant_id, created_at DESC |
| idx_audit_logs_actor | tenant_id, actor_user_id, created_at DESC |
| idx_audit_logs_entity | tenant_id, entity_type, entity_id |
| idx_audit_logs_branch | tenant_id, branch_id, created_at DESC |
| idx_audit_logs_action | tenant_id, action, created_at DESC |

[040](../../../services/database/migrations/040_vendor_ledger_reconciliation.js) adds reconciliation events. [046](../../../services/database/migrations/046_sale_drafts.js) creates the separate cascade-bound sale_draft_audit table.

## notifications

[017](../../../services/database/migrations/017_create_notifications.js) defines a generated UUID primary key, UUID references above, nonblank required type, title and message (varchar 100, 150 and 1000), optional paired entity_type (varchar 100) and entity_id (UUID), JSONB object metadata defaulting to an empty object, optional nonblank deduplication_key (varchar 200), nullable read_at and required created_at defaulting to now(). Both timestamps use timestamptz. The database permits a broader metadata object than the domain validator.

| Index | Keys and predicate |
| --- | --- |
| uq_notification_delivery | Unique recipient_user_id, deduplication_key where key is non-null |
| idx_notification_inbox | recipient_user_id, tenant_id, created_at DESC, id DESC |
| idx_notification_unread | Same inbox keys where read_at is null |
| idx_notification_actor | actor_user_id where non-null |

notification_scope runs before insert or update of tenant, recipient or actor IDs. It locks matching users FOR SHARE and checks null-safe tenant equality. A null-tenant recipient must be a platform admin. notification_user_scope prevents a tenant move for a referenced actor or recipient. Both scope failures use SQLSTATE 23503. Read timestamp changes alone do not rerun the association trigger.

Migration 017 grants notification:own to SUPER_ADMIN, OWNER, MANAGER and DATA_OPERATOR. The router checks current grants. The shared insert path separately checks recipient and actor eligibility. See [notification rules](business-rules.md).
