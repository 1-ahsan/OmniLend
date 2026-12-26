# Tenant Management — HTTP API

[Organization management](../README.md) · [Business rules](../technical/business-rules.md) · [Frontend integration](../technical/frontend-integration.md)

Use a normal `Authorization: Bearer <accessToken>` session and `Content-Type: application/json` for bodies. The [authentication context](../../../services/api/src/system-foundations/authentication/infrastructure/authenticationContext.js) requires an eligible `platform_admin` with role `SUPER_ADMIN` and null tenant membership. The [router](../../../services/api/src/modules/organization-management/tenant/presentation/routers/TenantRouter.js) also checks each permission. A tenant account with the same grant receives 403. The authenticated user supplies the actor. The path supplies the target tenant UUID.

## Endpoint matrix

| Method and path | Permission | Request | Success and data |
| --- | --- | --- | --- |
| `GET /api/tenant/overview` | `tenant:overview` | None | 200 overview object |
| `POST /api/tenant` | `tenant:create` | Registration | 201 tenant plus owner credentials |
| `GET /api/tenant` | `tenant:view` | None | 200 tenant array, newest creation first |
| `GET /api/tenant/:id` | `tenant:view` | None | 200 tenant |
| `PUT /api/tenant/:id` | `tenant:update` | Profile fields | 200 updated tenant |
| `DELETE /api/tenant/:id` | `tenant:delete` | No body | 200 confirmation without data |
| `PATCH /api/tenant/:id/suspend` | `tenant:suspend` | Suspension reason | 200 suspended tenant |
| `PATCH /api/tenant/:id/activate` | `tenant:activate` | No body | 200 active tenant |
| `PATCH /api/tenant/:id/payment` | `tenant:payment` | Payment and optional `Idempotency-Key` header | 200 tenant as of the recorded payment |

## Registration and tenant responses

Example registration with synthetic data. The first eight fields are required. See the [field rules](../technical/business-rules.md) for defaults and limits.

```json
{
  "businessName": "Example Store",
  "ownerName": "Example Owner",
  "ownerPhone": "03000000000",
  "email": "owner@example.test",
  "ownerCnic": "00000-0000000-0",
  "headOfficeAddress": "Example Street",
  "packageType": "enterprise",
  "subscriptionDue": "2030-01-01",
  "addonModules": []
}
```

The [controller](../../../services/api/src/modules/organization-management/tenant/presentation/controllers/TenantController.js) returns `success`, `message` and `data` on success except for DELETE. A detail response from an API running in UTC looks like this.

```json
{
  "success": true,
  "message": "Tenant retrieved successfully",
  "data": {
    "id": "11111111-1111-4111-8111-111111111111",
    "businessName": "Example Store",
    "ownerName": "Example Owner",
    "ownerPhone": "03000000000",
    "email": "owner@example.test",
    "ownerCnic": "00000-0000000-0",
    "headOfficeAddress": "Example Street",
    "packageType": "ENTERPRISE",
    "status": "active",
    "suspensionReason": null,
    "suspendedAt": null,
    "subscriptionDue": "2030-01-01T00:00:00.000Z",
    "addonModules": [],
    "createdAt": "2029-12-01T09:00:00.000Z",
    "updatedAt": "2029-12-01T09:00:00.000Z"
  }
}
```

POST returns `Tenant created successfully` with `Cache-Control: no-store`. Its flat `data` object also contains `temporaryPassword` (string), `temporaryPasswordExpiresAt` (timestamp) and `mustChangePassword: true`. These credentials are issued once. List and detail responses omit them. Legacy nullable profile columns and due dates can return null.

## Reads and overview

List returns `[]` when empty. No pagination, public email or CNIC search route is mounted. All three reads exclude deleted tenants. The overview uses PostgreSQL's current calendar date and month.

```json
{
  "success": true,
  "message": "Tenant overview retrieved successfully",
  "data": {
    "totalTenants": 1,
    "activeTenants": 1,
    "suspendedTenants": 0,
    "cancelledTenants": 0,
    "newThisMonth": 1,
    "expiringSoon": 0,
    "expiredSubscriptions": 0,
    "packageDistribution": [{"packageType": "ENTERPRISE", "count": 1}]
  }
}
```

Trial tenants contribute to totals without a separate status counter. Only active tenants count toward `expiringSoon` (today through seven days ahead, inclusive) and `expiredSubscriptions` (before today). Package counts group trimmed uppercase values. The distribution can be empty.

## Profile and lifecycle requests

| Operation | Example body | Required state and effect |
| --- | --- | --- |
| PUT profile | `{"ownerPhone":"03000000001","packageType":"STANDARD"}` | At least one supported field. Omitted fields stay unchanged. |
| PATCH suspend | `{"reason":"Requested by owner"}` | Active only. Stores trimmed reason and timestamp. |
| PATCH activate | None | Suspended only. Clears both suspension fields. |
| DELETE | None | Suspended only. Retains records and revokes sessions. No deletion reason or restore route. |

DELETE returns exactly `{"success":true,"message":"Tenant deleted successfully"}`. Subsequent reads and mutations by ID return 404.

## Subscription payment

```json
{"amount":1250.75,"paymentDate":"2030-01-01","newDueDate":"2030-02-01"}
```

Use a positive JSON number up to 9,999,999,999.99, with at most two decimal places. Numeric strings and amounts requiring rounding fail validation. Both dates must be real calendar dates in `YYYY-MM-DD` format. The new due date must advance the stored date if one exists. Payment does not activate the tenant.

Optional header example: `Idempotency-Key: 8b2177e5-442a-4b36-9cdc-70773bc3fe2a`. Supply 1–100 visible ASCII characters without spaces. Keys are permanent, case-sensitive and scoped to the tenant. The server hashes the entire parsed body with SHA-256 after recursively sorting object keys. Array order and additional fields matter.

After locking a live tenant, the server checks a supplied key before comparing dates. An identical retry returns the original 200 tenant snapshot and `Tenant payment updated successfully` message, even after a later payment. It adds no ledger or audit row. A different payload with the same key returns 409. Deleted targets return 404 even for a known key. Without a key, each request undergoes normal date validation.

## Errors

| Status | Typical cause | Client response |
| --- | --- | --- |
| 400 | Invalid UUID, field type, date, amount, key, reason or unsupported profile change | Correct input. Field errors may be a JSON-encoded object inside `message`. |
| 401 | Missing, expired, invalid or revoked session | Reauthenticate. |
| 403 | Wrong token purpose, account type or missing grant | Check the normal session and effective permissions. |
| 404 | Missing or deleted target, including repeat deletion | Remove stale detail data and refresh. |
| 409 | Reserved identifier, duplicate login, invalid transition, stale due date or key conflict | Re-read state and reconcile the intended operation. |
| 500 | Unexpected persistence, provisioning or audit failure | Preserve the payment key. Do not automatically repeat registration. |

Examples include `{"message":"Tenant not found"}` and `{"success":false,"message":"Invalid or expired access token."}`. The [central handler](../../../services/api/src/app.js) masks unexpected errors as `{"message":"An unexpected server error occurred."}`. Use HTTP status and `message` even when `success` is absent.
