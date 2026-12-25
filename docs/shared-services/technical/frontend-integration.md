# Inbox integration

Follow [System Foundations](../../system-foundations/technical/frontend-integration.md) for ordinary Bearer sessions and browser request conventions. Check notification:own before showing the inbox. A platform admin's inbox is personal, just like a tenant user's.

## Load and refresh

1. Fetch the [unread count](../api/notifications.md) for the badge and the first list page for the inbox. They are independent requests and may reflect different commits.
2. Omit unread for all items. Use unread=true for unread only and unread=false for read only. Reset page to 1 on filter changes. A page shorter than limit ends the current result set. A full page does not prove another exists.
3. Key rows by id. New deliveries can shift offsets between pages. Refresh page 1 after a change and tolerate duplicates when appending pages.
4. Display title and message as text. Treat important as a visual flag. Use read_at null for unread status and localize created_at for display. No entity ID is available for automatic deep links. A notification never grants permission to open another resource.

## Mutations and recovery

| Situation | Client action |
| --- | --- |
| Read one | PATCH the selected UUID. Apply the returned read_at. Remove it from an unread-only list and refresh the badge. |
| Read all | Explain that the action covers every page. Use updated as an affected count and reload the badge. A concurrent arrival can remain unread. |
| Response lost | A repeated single read preserves the first timestamp. Recheck before repeating read-all because a retry can include new arrivals. |
| 400 or 404 | Correct malformed filters and IDs. Remove a stale inaccessible item without inferring who owns it. |
| 401 or 403 | Discard rejected credentials or check purpose and current grants as appropriate. |
| Unexpected failure | Keep the previous confirmed state, show a retry action and reconcile with a fresh GET. |

Clear inbox state on sign-out, account change or tenant change. Do not forward message contents to analytics. Refresh through the four [mounted operations](../api/notifications.md). The backend stores inbox rows without a push channel or broadcast service.
