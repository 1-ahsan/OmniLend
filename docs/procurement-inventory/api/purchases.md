# BE-V2 — Purchases and approvals

Record purchases, review operator submissions and correct received invoices. Approval receives the stock automatically.

## Endpoint summary

| Action                                                  | Method and path                       | Permission                         | Allowed roles                 |
| ------------------------------------------------------- | ------------------------------------- | ---------------------------------- | ----------------------------- |
| [List purchases](#list-purchases)                       | `GET /api/purchases`                  | `purchase:view`                    | OWNER, MANAGER, DATA_OPERATOR |
| [Get purchase](#get-purchase)                           | `GET /api/purchases/:id`              | `purchase:view`                    | OWNER, MANAGER, DATA_OPERATOR |
| [List purchase corrections](#list-purchase-corrections) | `GET /api/purchases/:id/corrections`  | `purchase:view`                    | OWNER, MANAGER, DATA_OPERATOR |
| [Create purchase](#create-purchase)                     | `POST /api/purchases`                 | `purchase:create` + `vendor:view`  | MANAGER, DATA_OPERATOR        |
| [Edit purchase](#edit-purchase)                         | `PATCH /api/purchases/:id`            | `purchase:update` + `vendor:view`  | MANAGER, DATA_OPERATOR        |
| [Resubmit purchase](#resubmit-purchase)                 | `POST /api/purchases/:id/submit`      | `purchase:create` + `vendor:view`  | DATA_OPERATOR                 |
| [Approve purchase](#approve-purchase)                   | `POST /api/purchases/:id/approve`     | `purchase:approve` + `vendor:view` | MANAGER                       |
| [Reject purchase](#reject-purchase)                     | `POST /api/purchases/:id/reject`      | `purchase:reject`                  | MANAGER                       |
| [Correct purchase](#correct-purchase)                   | `POST /api/purchases/:id/corrections` | `purchase:correct`                 | OWNER, MANAGER                |

## Scenario-to-endpoint mapping

| Scenario | Call order | Decision and recovery |
| --- | --- | --- |
| BE-V2-01 | `GET /api/vendors/:id` → `POST /api/purchases` | Skip the lookup for authorized inline creation. Duplicate identifiers or an inactive supplier give 409. Operator entries reserve identifiers and await review. Manager entries complete receipt automatically. |
| BE-V2-02 | `GET /api/purchases/:id` → `POST /api/purchases/:id/approve` or `POST /api/purchases/:id/reject` | Approve the reviewed version or reject with a reason. Stale data or ineligible stock blocks receipt with 409. Rejection releases reservations. |
| BE-V2-03 | `GET /api/purchases/:id` → `PATCH /api/purchases/:id` → `POST /api/purchases/:id/submit` | Editing is optional. Pending edits refresh reservations without submission. Only the originating operator resubmits a rejection, using the latest version. Reload after 409. |
| BE-V2-04 | `GET /api/purchases/:id` → `POST /api/purchases/:id/corrections` → `GET /api/purchases/:id/corrections` | Compare totals and history. No effective change gives 400. Dependent activity can block cost or date changes with 409. |

## Request conventions

- Send `Authorization: Bearer <access-token>` on every request. The session supplies the tenant and actor. Both role and permission are required.
- **Branch scope** Owners can read across branches. Managers work in their assigned branch. Operators see their own purchases. Writes require an active branch.
- **Retries** Only creation requires `Idempotency-Key`. Reuse the key with the unchanged request on retry. Changed input with the same key returns 409. Missing required keys or versions return 400. Reload after a stale version (409).
- **Examples** Each request stands alone. Send JSON bodies with `Content-Type: application/json`. Responses show the actual envelope with selected record fields. Nested fields are required only when their parent is supplied. Lists return `data[]` and `pagination` even when empty.
- **Common errors** 400 for malformed fields or IDs, 401 for an invalid session, 403 for denied access and 404 for an unavailable record. Application errors use `{"message":"Purchase has changed"}`. Authentication errors may also include `success: false`.

[Frontend integration](../technical/frontend-integration.md) · [Business rules](../technical/business-rules.md) · [Module integration](../technical/module-integration.md) · [Conceptual use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/procurement-inventory/use-cases/purchases.md)

## List purchases

`GET /api/purchases`

**Permission** `purchase:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Find purchases by reference or filter by purchase date.

### Request

| Path / query | Type    | Presence | Rules                                                                    |
| ------------ | ------- | -------- | ------------------------------------------------------------------------ |
| `q`          | string  | Optional | Reference number, up to 100 characters                                   |
| `status`     | string  | Optional | draft, pending_approval, approved, received, rejected or cancelled       |
| `productId`  | UUID    | Optional | Filter by product                                                        |
| `vendorId`   | UUID    | Optional | Filter by supplier                                                       |
| `branchId`   | UUID    | Optional | Owners can select a branch. Staff can specify only their assigned branch |
| `fromDate`   | date    | Optional | Inclusive YYYY-MM-DD                                                     |
| `toDate`     | date    | Optional | Inclusive YYYY-MM-DD, on or after start                                  |
| `page`       | integer | Optional | Positive, default 1                                                      |
| `limit`      | integer | Optional | 1–100, default 20                                                        |

```http
GET /api/purchases?status=pending_approval&fromDate=2026-02-04
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000006",
      "referenceNumber": "PUR-000042",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
      "purchaseDate": "2026-02-04",
      "totalAmount": "45000.00",
      "totalQuantity": 1,
      "status": "pending_approval",
      "version": 1
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

**Errors** 400 for invalid filters, 403 for a disallowed branch.

## Get purchase

`GET /api/purchases/:id`

**Permission** `purchase:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Received documents also include receivedQuantity, returnedQuantity, pendingReturnQuantity, returnedAmount, effectiveObligation and returnState.

### Request

| Path / query | Type | Presence | Rules                           |
| ------------ | ---- | -------- | ------------------------------- |
| `id`         | UUID | Required | Path parameter for the purchase |

```http
GET /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "referenceNumber": "PUR-000042",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "purchaseDate": "2026-02-04",
    "totalAmount": "45000.00",
    "totalQuantity": 1,
    "status": "pending_approval",
    "version": 1,
    "notes": null,
    "createdAt": "2026-02-04T09:15:00.000Z",
    "createdBy": "51b786a2-2b19-4e38-a8c2-000000000012",
    "approvedBy": null,
    "approvedAt": null,
    "rejectedBy": null,
    "rejectionReason": null,
    "receivedAt": null,
    "items": [
      {
        "id": "51b786a2-2b19-4e38-a8c2-000000000005",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "quantity": 1,
        "unitCost": "45000.00",
        "units": [
          {
            "serialNumber": "PX-4928",
            "imeis": [
              "356938035643809"
            ]
          }
        ],
        "subtotal": "45000.00"
      }
    ]
  }
}
```

**Errors** 404 if outside the visible purchase set.

## List purchase corrections

`GET /api/purchases/:id/corrections`

**Permission** `purchase:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Compare the saved previousValues and newValues for each correction.

### Request

| Path / query | Type    | Presence | Rules                           |
| ------------ | ------- | -------- | ------------------------------- |
| `id`         | UUID    | Required | Path parameter for the purchase |
| `page`       | integer | Optional | Positive, default 1             |
| `limit`      | integer | Optional | 1–100, default 20               |

```http
GET /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006/corrections?page=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "reason": "Invoice revised",
      "correctedBy": "51b786a2-2b19-4e38-a8c2-000000000012",
      "createdAt": "2026-02-04T09:15:00.000Z",
      "previousValues": {
        "totalAmount": "45000.00"
      },
      "newValues": {
        "totalAmount": "46000.00"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

**Errors** 400 for invalid pagination, 404 if purchase unavailable.

## Create purchase

`POST /api/purchases`

**Permission** `purchase:create` + `vendor:view` · **Roles** MANAGER, DATA_OPERATOR

Operators submit for review. Managers also need `purchase:approve` and receive stock immediately. Operators must select an existing vendor. Only managers with `vendor:create` may create one inline. Automatic approval also checks `vendor:view`. **Required** `Idempotency-Key`.

### Request

| Path / header / JSON           | Type           | Presence    | Rules                                                                        |
| ------------------------------ | -------------- | ----------- | ---------------------------------------------------------------------------- |
| `Idempotency-Key`              | string         | Required    | Header, 1–100 printable ASCII characters without spaces                      |
| `vendorId`                     | UUID           | Conditional | Active vendor, requires `vendor:view`                                        |
| `vendor`                       | object         | Conditional | Inline [vendor creation](vendors.md#create-vendor), requires `vendor:create` |
| `purchaseDate`                 | date           | Optional    | YYYY-MM-DD, no future date. Defaults to today on creation                    |
| `notes`                        | string or null | Optional    | Up to 2000 characters                                                        |
| `items`                        | object[]       | Required    | At least one line                                                            |
| `items[].productId`            | UUID           | Required    | Eligible product                                                             |
| `items[].unitCost`             | decimal string | Required    | Positive, up to 10 integer and 2 fractional digits                           |
| `items[].quantity`             | integer        | Required    | Positive, equal to units.length                                              |
| `items[].units`                | object[]       | Required    | One object per physical unit                                                 |
| `items[].units[].serialNumber` | string         | Required    | Nonblank, up to 150 characters. No control characters                        |
| `items[].units[].imeis`        | string[]       | Optional    | Each IMEI must contain 15 digits                                             |

```http
POST /api/purchases
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000203
```

```json
{
  "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
  "purchaseDate": "2026-02-04",
  "items": [
    {
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "quantity": 1,
      "unitCost": "45000.00",
      "units": [
        {
          "serialNumber": "PX-4928",
          "imeis": [
            "356938035643809"
          ]
        }
      ]
    }
  ]
}
```

### Response · 201 Created

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "referenceNumber": "PUR-000042",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "purchaseDate": "2026-02-04",
    "totalAmount": "45000.00",
    "totalQuantity": 1,
    "status": "pending_approval",
    "version": 1
  }
}
```

**Errors** 400 for invalid lines, 409 for duplicate identifiers, inactive vendor or conflicting key.

## Edit purchase

`PATCH /api/purchases/:id`

**Permission** `purchase:update` + `vendor:view` · **Roles** MANAGER, DATA_OPERATOR

Change a pending or rejected purchase. Supply a reason and at least one change. Sending items replaces all lines. **Required** `version`.

### Request

| Path / header / JSON           | Type           | Presence | Rules                                                     |
| ------------------------------ | -------------- | -------- | --------------------------------------------------------- |
| `id`                           | UUID           | Required | Path parameter for the purchase                           |
| `version`                      | integer        | Required | Current document version from GET                         |
| `reason`                       | string         | Required | Nonblank, up to 500 characters                            |
| `vendorId`                     | UUID           | Optional | Active vendor                                             |
| `purchaseDate`                 | date           | Optional | YYYY-MM-DD, no future date. Defaults to today on creation |
| `notes`                        | string or null | Optional | Up to 2000 characters                                     |
| `items`                        | object[]       | Optional | At least one line                                         |
| `items[].productId`            | UUID           | Required | Eligible product                                          |
| `items[].unitCost`             | decimal string | Required | Positive, up to 10 integer and 2 fractional digits        |
| `items[].quantity`             | integer        | Required | Positive, equal to units.length                           |
| `items[].units`                | object[]       | Required | One object per physical unit                              |
| `items[].units[].serialNumber` | string         | Required | Nonblank, up to 150 characters. No control characters     |
| `items[].units[].imeis`        | string[]       | Optional | Each IMEI must contain 15 digits                          |

```http
PATCH /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006
```

```json
{
  "version": 1,
  "reason": "Invoice checked",
  "notes": "Delivery confirmed"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "referenceNumber": "PUR-000042",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "purchaseDate": "2026-02-04",
    "totalAmount": "45000.00",
    "totalQuantity": 1,
    "status": "pending_approval",
    "version": 2,
    "notes": "Delivery confirmed"
  }
}
```

**Errors** 400 for missing changes, 409 if already received or identifiers conflict.

## Resubmit purchase

`POST /api/purchases/:id/submit`

**Permission** `purchase:create` + `vendor:view` · **Roles** DATA_OPERATOR

With or without prior edits, submit a rejected purchase for review and reserve its identifiers again. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the purchase   |
| `version`            | integer | Required | Current document version from GET |

```http
POST /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006/submit
```

```json
{
  "version": 2
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "status": "pending_approval",
    "version": 3
  }
}
```

**Errors** 409 unless rejected and all identifiers are available.

## Approve purchase

`POST /api/purchases/:id/approve`

**Permission** `purchase:approve` + `vendor:view` · **Roles** MANAGER

Approve a pending purchase, receive the units and post the vendor obligation. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the purchase   |
| `version`            | integer | Required | Current document version from GET |

```http
POST /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006/approve
```

```json
{
  "version": 1
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "status": "received",
    "version": 2,
    "totalAmount": "45000.00",
    "receivedQuantity": 1,
    "approvalMode": "manual"
  }
}
```

**Errors** 409 if the document is no longer pending approval or the units have already been received.

## Reject purchase

`POST /api/purchases/:id/reject`

**Permission** `purchase:reject` · **Roles** MANAGER

Release the pending identifier reservations. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the purchase   |
| `version`            | integer | Required | Current document version from GET |
| `reason`             | string  | Required | Nonblank, up to 500 characters    |

```http
POST /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006/reject
```

```json
{
  "version": 1,
  "reason": "Invoice number needs verification"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "status": "rejected",
    "version": 2,
    "rejectionReason": "Invoice number needs verification"
  }
}
```

**Errors** 409 if the document is no longer pending approval.

## Correct purchase

`POST /api/purchases/:id/corrections`

**Permission** `purchase:correct` · **Roles** OWNER, MANAGER

Correct a received purchase. Change notes, date or existing line costs. A cost or date change requires an unobstructed purchase history. **Required** `version`.

### Request

| Path / header / JSON     | Type           | Presence | Rules                                                     |
| ------------------------ | -------------- | -------- | --------------------------------------------------------- |
| `id`                     | UUID           | Required | Path parameter for the purchase                           |
| `version`                | integer        | Required | Current document version from GET                         |
| `reason`                 | string         | Required | Nonblank, up to 500 characters                            |
| `purchaseDate`           | date           | Optional | YYYY-MM-DD, no future date. Defaults to today on creation |
| `notes`                  | string or null | Optional | Up to 2000 characters                                     |
| `items`                  | object[]       | Optional | Nonempty list of cost changes                             |
| `items[].purchaseItemId` | UUID           | Required | Distinct existing line ID                                 |
| `items[].unitCost`       | decimal string | Required | Positive, up to 10 integer and 2 fractional digits        |

```http
POST /api/purchases/51b786a2-2b19-4e38-a8c2-000000000006/corrections
```

```json
{
  "version": 2,
  "reason": "Supplier corrected invoice",
  "items": [
    {
      "purchaseItemId": "51b786a2-2b19-4e38-a8c2-000000000005",
      "unitCost": "46000.00"
    }
  ]
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000006",
    "status": "received",
    "version": 3,
    "totalAmount": "46000.00",
    "receivedQuantity": 1,
    "previousTotal": "45000.00",
    "difference": "1000.00"
  }
}
```

**Errors** 400 for no change, 409 for dependent transactions or an unreceived purchase.
