# Notification rules

## Who receives a row?

Business code chooses recipients. [NotificationService](../../../services/api/src/shared/notifications/NotificationService.js) accepts one recipient through notify or a batch through notifyMany. It never expands a role into a recipient list. See [producer rules](module-integration.md).

| Internal input | Domain rule |
| --- | --- |
| tenantId | Tenant UUID by default. Platform delivery requires both platform true and tenantId null. |
| recipientUserIds | Nonempty array of hexadecimal UUIDs. IDs are lowercased and deduplicated. notify wraps recipientUserId in an array. |
| actorUserId | Optional UUID. The actor is checked with the audience but receives a row only if explicitly included. |
| type, title, message | Nonblank strings with maximum lengths 100, 150 and 1000 respectively. Length is checked before trimming. Type is producer-defined. |
| entityType, entityId | Both absent or both present. Nonblank type up to 100 and UUID. |
| metadata | Defaults to an empty object. Only an optional boolean important is accepted. |
| deduplicationKey | Optional nonblank string up to 200 characters. |

The [domain validator](../../../services/api/src/shared/notifications/domain/Notification.js) screens combined type, title and message for password, passcode, OTP, secret, token or CNIC labels followed by a colon or equals sign, Bearer credentials and formatted 5-7-1 CNIC numbers. Matching input fails with 400. This is a pattern check. It does not detect every secret or screen the entity type and delivery key. Keep sensitive data out of all fields.

The repository locks distinct recipient and actor users in UUID order with FOR SHARE OF u. All must be active, undeleted, joined to roles and in the requested tenant using null-safe equality. Tenant scope permits tenant_owner, tenant_manager and tenant_user. Platform scope requires platform_admin with SUPER_ADMIN. A missing or ineligible member rejects the entire audience with 403 before insertion. The shared check does not repeat employee eligibility, branch assignment, domain grants or notification:own checks. Producers decide who should receive an event.

## Delivery and retries

One INSERT selects recipients from the UUID array in sorted order. With a non-null key, an existing recipient/key pair is skipped, including when the previous row is already read. Different recipients can share a key. Without a key repeated calls can create new rows. There is no payload comparison or automatic replacement on collision.

notifyMany returns only newly inserted id and recipient_user_id pairs. notify returns the first row or null. A mixed retry can return fewer rows than recipients. Some financial callers treat a short result as an error. See [transaction boundaries](transactions.md).

## Inbox lifecycle

| Event | Result |
| --- | --- |
| Insert | Each recipient gets a separate row with read_at null. |
| List or count | Does not change read state. Only JSON boolean true projects as important. |
| Read one | Set read_at once with COALESCE. A repeat returns the same timestamp. |
| Read all | Set read_at only for matching unread rows and return the affected count. |

The shared ownership predicate matches recipient ID and tenant, including a null platform tenant. It also requires an active, undeleted user of the session account type in that scope. The [HTTP gate](../api/notifications.md) adds authentication and permission checks. No branch-wide or owner-wide inbox is exposed. A branch change alone does not reassign an existing row. There is no mounted unread reversal, deletion, push, email, WebSocket or delivery-worker operation in this package.
