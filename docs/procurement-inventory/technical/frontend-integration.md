# Frontend integration

Start with vendors and inventory search, then purchases, payments, returns and transfers. The [index](../README.md) links all endpoint tables.

## Requests

Send `Authorization: Bearer <access-token>` on every request and `Content-Type: application/json` for JSON. Actor and tenant come from the session. Use UUIDs for IDs. Check role, permission, branch, record ownership and state before enabling an action. The backend repeats the checks. Include the [application-service permissions](module-integration.md#application-service-permissions) when deciding which actions to show.

- Send `Idempotency-Key` on purchase, payment and return creation. Use 1–100 printable ASCII characters without spaces. Every transfer write requires a nonblank key of at most 150 characters. A fresh UUID works for both.
- Retry the same logical request with the same key and unchanged JSON, including field order. Give each new action a new key. Do not assume other writes support replay.
- For changes to existing purchases, payments, returns and transfers, send the current integer version in the body. For example, approval uses `{"version":2}` except for transfers, which also require selections. Reasons must be nonblank and at most 500 characters.
- Send money as decimal strings with at most two fractional digits. Keep identifiers and phone numbers as strings. Date filters use YYYY-MM-DD with the earlier date first. Payment timestamps include a timezone.
- P means optional page (default 1) and limit (default 20, maximum 100). Send only supported filters. Replace :id with the resource UUID.

## Responses and recovery

Read details and write results from `data`. Vendor creation also returns a message. Paged reads use this shape.

```json
{"data":[],"pagination":{"page":1,"limit":20,"total":0,"totalPages":0}}
```

Use HTTP status for success. The central error handler returns a message, for example `{"message":"Purchase has changed"}`.

| HTTP      | Client action                                                                           |
| --------- | --------------------------------------------------------------------------------------- |
| 200 / 201 | Read the returned status and version. A successful inspection can report a discrepancy. |
| 400       | Correct fields, filters, key or version format.                                         |
| 401 / 403 | Check session or access. Hide unauthorized actions.                                     |
| 404       | Refresh the selection within the current scope.                                         |
| 409       | Reload the document and related balances or eligible units before retrying.             |
| 500       | Preserve input. Check the outcome before repeating a write.                             |

After purchase receipt refresh inventory and vendor balances. After payment changes refresh allocations, advances and outstanding purchases. After return approval also reload affected payment versions. After a transfer action refresh both branches and any open unit selectors.
