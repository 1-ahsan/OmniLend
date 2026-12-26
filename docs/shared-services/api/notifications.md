# BE-SS1 — Personal notifications

Use the ordinary Bearer token from [System Foundations](../../system-foundations/api/authentication.md). The server takes the recipient, account type and nullable tenant from the verified session. All four operations require `notification:own`. No branch, recipient or tenant selector is supported.

| Method | Path | Input | HTTP 200 data |
| --- | --- | --- | --- |
| GET | /api/notifications | Optional page, limit and unread | items, page, limit |
| GET | /api/notifications/unread-count | None | unreadCount |
| PATCH | /api/notifications/:id/read | Notification UUID | id, read_at |
| PATCH | /api/notifications/read-all | None | updated |

## Scenario-to-endpoint mapping

| Scenario | Endpoint | Decision and recovery |
| --- | --- | --- |
| BE-SS1-01 | `GET /api/notifications` | Use `unread=true` for unread items or omit it for both states. Invalid filters give 400. Empty results succeed without marking items read. |
| BE-SS1-02 | `GET /api/notifications/unread-count` | Zero is a valid count. Missing inbox authority gives 403. Counting changes no read times. |
| BE-SS1-03 | `PATCH /api/notifications/:id/read` | Malformed IDs give 400. Missing and inaccessible notices both give 404. Repeating the action returns the first read time. |
| BE-SS1-04 | `PATCH /api/notifications/read-all` | An expired session gives 401. The count covers newly read items across the inbox, including zero. Later deliveries can remain unread. |

## GET /api/notifications

| Query field | Default | Accepted values |
| --- | --- | --- |
| page | 1 | Positive integer string, 1–9 digits, no leading zero |
| limit | 20 | Same syntax, maximum 100 |
| unread | Omitted | Literal true selects unread, false selects read, omission selects both |

The use case reads only these three fields. Unknown fields are ignored. Repeated values parsed as arrays fail validation for supported fields.

```http
GET /api/notifications?page=1&limit=20&unread=true
Authorization: Bearer <access token>
```

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "00000000-0000-4000-8000-000000000101",
        "type": "participation-limit.updated",
        "title": "Participation limits changed",
        "message": "Review the current participation policy.",
        "read_at": null,
        "created_at": "2026-12-21T09:30:00.000Z",
        "important": true
      }
    ],
    "page": 1,
    "limit": 20
  }
}
```

Newest created_at first, then descending UUID. Offset equals (page − 1) × limit. An empty page returns items as an empty array. There is no total or cursor. Only the seven item fields shown are returned. The entity reference, actor, recipient, tenant, full metadata and delivery key stay internal. Reading the list does not mark it read.

## GET /api/notifications/unread-count

Use the same Authorization header. No query or body is required. The result counts all unread notifications for this recipient across pages.

```json
{"success":true,"data":{"unreadCount":3}}
```

## PATCH /api/notifications/:id/read

Send no body. The path ID is a hexadecimal UUID in 8-4-4-4-12 form, case-insensitive. The validator normalizes it to lowercase. The update uses the existing read timestamp if present.

```http
PATCH /api/notifications/00000000-0000-4000-8000-000000000101/read
Authorization: Bearer <access token>
```

```json
{"success":true,"data":{"id":"00000000-0000-4000-8000-000000000101","read_at":"2026-12-21T09:32:00.000Z"}}
```

## PATCH /api/notifications/read-all

Send no body. This affects the recipient's whole inbox, including unread rows outside the current page. Only rows with a null read_at are updated.

```json
{"success":true,"data":{"updated":3}}
```

A repeat can return zero. A later notification can make the next result positive again.

## Failure responses

| HTTP | Condition | Example response |
| --- | --- | --- |
| 400 | Invalid paging, unread value, ID or scope shape | `{"message":"Invalid notification input"}` |
| 401 | Missing, expired or invalid session | `{"success":false,"message":"Invalid or expired access token."}` |
| 403 | Restricted replacement session | `{"success":false,"message":"Invalid token purpose."}` |
| 403 | Missing inbox permission | `{"message":"You don't have permission"}` |
| 404 | Valid ID absent or outside recipient scope | `{"message":"Notification not found"}` |
| 500 | Unexpected server failure | `{"message":"An unexpected server error occurred."}` |

There is no public send, delete, mark-unread or audit route. See [client recovery](../technical/frontend-integration.md) and [inbox scenarios (design)](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/shared-services/use-cases/notifications.md).
