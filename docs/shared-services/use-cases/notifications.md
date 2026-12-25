# BE-SS1 — Personal inbox use cases

OmniLend is the system boundary. The actor is the signed-in recipient, including a platform administrator using a platform inbox. Each exchange uses the [notification contract](../api/notifications.md) and has a [matching sequence page](../diagrams/system-sequence/notifications.drawio). Authorization is checked on every request.

## BE-SS1-01 · Browse my inbox

**Actor** Recipient\
**Precondition** The recipient has an ordinary eligible session and notification:own.

1. Recipient → OmniLend — GET /api/notifications?page=1&limit=20&unread=true.
2. OmniLend → Recipient — 200 • Items, page and limit.

**Alternative** 400 • Invalid notification input. An empty result returns an empty array. Omit unread for both states.\
**Postcondition** No read timestamps change.

## BE-SS1-02 · Check my unread count

**Actor** Recipient\
**Precondition** The recipient has an ordinary eligible session and notification:own.

1. Recipient → OmniLend — GET /api/notifications/unread-count.
2. OmniLend → Recipient — 200 • Unread count for this recipient.

**Alternative** 403 • Permission denied. A recipient with no unread rows receives zero.\
**Postcondition** The badge reflects the count at query time.

## BE-SS1-03 · Mark one notification read

**Actor** Recipient\
**Precondition** The recipient has notification:own and a notification UUID from the inbox.

1. Recipient → OmniLend — PATCH /api/notifications/:id/read.
2. OmniLend → Recipient — 200 • Notification ID and first read time.

**Alternative** 404 • Notification not found. A malformed ID returns 400. A valid but inaccessible ID returns 404. A retry preserves the original timestamp.\
**Postcondition** The selected row is read. Other rows are unchanged.

## BE-SS1-04 · Mark all notifications read

**Actor** Recipient\
**Precondition** The recipient has an ordinary eligible session and notification:own.

1. Recipient → OmniLend — PATCH /api/notifications/read-all.
2. OmniLend → Recipient — 200 • Number of rows updated.

**Alternative** 401 • Invalid or expired access token. With no matching unread rows the operation succeeds with zero updates.\
**Postcondition** All matching unread rows visible to the update are read. Later deliveries may remain unread.
