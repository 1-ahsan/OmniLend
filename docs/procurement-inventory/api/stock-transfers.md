# BE-I2 — Inter-branch stock transfers

Request stock from another branch, reserve units, inspect deliveries and resolve discrepancies.

## Endpoint summary

| Action                                          | Method and path                                 | Permission                | Allowed roles                |
| ----------------------------------------------- | ----------------------------------------------- | ------------------------- | ---------------------------- |
| [List transfers](#list-transfers)               | `GET /api/stock-transfers`                      | `stock_transfer:view`     | OWNER, MANAGER               |
| [List source branches](#list-source-branches)   | `GET /api/stock-transfers/source-branches`      | `stock_transfer:create`   | MANAGER                      |
| [Get transfer](#get-transfer)                   | `GET /api/stock-transfers/:id`                  | `stock_transfer:view`     | OWNER, MANAGER               |
| [Find eligible units](#find-eligible-units)     | `GET /api/stock-transfers/:id/eligible-units`   | `stock_transfer:approve`  | MANAGER (source branch)      |
| [List transfer events](#list-transfer-events)   | `GET /api/stock-transfers/:id/history`          | `stock_transfer:history`  | OWNER, MANAGER               |
| [List receipt attempts](#list-receipt-attempts) | `GET /api/stock-transfers/:id/receipt-attempts` | `stock_transfer:history`  | OWNER, MANAGER               |
| [Request transfer](#request-transfer)           | `POST /api/stock-transfers`                     | `stock_transfer:create`   | MANAGER (destination branch) |
| [Approve transfer](#approve-transfer)           | `POST /api/stock-transfers/:id/approve`         | `stock_transfer:approve`  | MANAGER (source branch)      |
| [Reject transfer](#reject-transfer)             | `POST /api/stock-transfers/:id/reject`          | `stock_transfer:reject`   | MANAGER (source branch)      |
| [Cancel transfer](#cancel-transfer)             | `POST /api/stock-transfers/:id/cancel`          | `stock_transfer:cancel`   | MANAGER (involved branch)    |
| [Dispatch transfer](#dispatch-transfer)         | `POST /api/stock-transfers/:id/dispatch`        | `stock_transfer:dispatch` | MANAGER (source branch)      |
| [Inspect delivery](#inspect-delivery)           | `POST /api/stock-transfers/:id/receive`         | `stock_transfer:receive`  | MANAGER (destination branch) |
| [Resolve discrepancy](#resolve-discrepancy)     | `POST /api/stock-transfers/:id/resolve`         | `stock_transfer:resolve`  | OWNER                        |

## Scenario-to-endpoint mapping

| Scenario | Call order | Decision and recovery |
| --- | --- | --- |
| BE-I2-01 | `GET /api/stock-transfers/source-branches` → `POST /api/stock-transfers` | The destination can then use `POST /api/stock-transfers/:id/cancel` with a reason. Same branch or invalid quantity gives 400. An inactive branch gives 409. |
| BE-I2-02 | `GET /api/stock-transfers/:id` → `GET /api/stock-transfers/:id/eligible-units` → `POST /api/stock-transfers/:id/approve` | The source can instead use `POST /api/stock-transfers/:id/reject` with a reason. Self-approval gives 403. Partial line coverage gives 409. |
| BE-I2-03 | `GET /api/stock-transfers/:id` → `POST /api/stock-transfers/:id/dispatch` or `POST /api/stock-transfers/:id/cancel` | Only the source dispatches. Either side may cancel an approved shipment before dispatch. A lost cancellation race gives 409. |
| BE-I2-04 | `GET /api/stock-transfers/:id` → `POST /api/stock-transfers/:id/receive` | Duplicate or malformed scans give 400. Both a match and a discrepancy return 200 with an attempt ID. For a new inspection use the latest version and a fresh key. |
| BE-I2-05 | `GET /api/stock-transfers/:id` → `GET /api/stock-transfers/:id/history` → `GET /api/stock-transfers/:id/receipt-attempts` → `POST /api/stock-transfers/:id/resolve` | The owner verifies the latest attempt. Stale evidence, unmatched scans or contradictory dispositions give 409. Reinspect unexpected or mismatched units before resolution. |

## Request conventions

- Send `Authorization: Bearer <access-token>` on every request. The session supplies the tenant and actor. Both role and permission are required.
- **Branch scope** Managers work on transfers involving their branch. Owners can review all branches and resolve discrepancies. Both branches must be active for writes.
- **Retries** Every POST requires `Idempotency-Key`. Reuse the key with the unchanged request on retry. Changed input with the same key returns 409. Missing required keys or versions return 400. Reload after a stale version (409).
- **Examples** Each request stands alone. Send JSON bodies with `Content-Type: application/json`. Responses show the actual envelope with selected record fields. Nested fields are required only when their parent is supplied. Lists return `data[]` and `pagination` even when empty.
- **Common errors** 400 for malformed fields or IDs, 401 for an invalid session, 403 for denied access and 404 for an unavailable record. Application errors use `{"message":"Stale transfer version"}`. Authentication errors may also include `success: false`.

[Frontend integration](../technical/frontend-integration.md) · [Business rules](../technical/business-rules.md) · [Module integration](../technical/module-integration.md) · [Conceptual use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/procurement-inventory/use-cases/stock-transfers.md)

## List transfers

`GET /api/stock-transfers`

**Permission** `stock_transfer:view` · **Roles** OWNER, MANAGER

Managers see transfers involving their branch. Owners see the tenant.

### Request

| Path / query | Type    | Presence | Rules                                                                                                       |
| ------------ | ------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| `status`     | string  | Optional | Exact match. pending_approval, approved, rejected, cancelled, in_transit, discrepancy, received or resolved |
| `page`       | integer | Optional | Positive, default 1                                                                                         |
| `limit`      | integer | Optional | 1–100, default 20                                                                                           |

```http
GET /api/stock-transfers?status=pending_approval
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000007",
      "transferNumber": "ST-51b786a2-2b19-4e38-a8c2-000000000066",
      "sourceBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "destinationBranchId": "51b786a2-2b19-4e38-a8c2-000000000013",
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

**Errors** 400 for invalid pagination.

## List source branches

`GET /api/stock-transfers/source-branches`

**Permission** `stock_transfer:create` · **Roles** MANAGER

Choose an active source other than the requesting branch.

### Request

| Path / query | Type    | Presence | Rules               |
| ------------ | ------- | -------- | ------------------- |
| `page`       | integer | Optional | Positive, default 1 |
| `limit`      | integer | Optional | 1–100, default 20   |

```http
GET /api/stock-transfers/source-branches?page=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000002",
      "name": "Gulberg"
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

**Errors** 400 for invalid pagination.

## Get transfer

`GET /api/stock-transfers/:id`

**Permission** `stock_transfer:view` · **Roles** OWNER, MANAGER

Use items[].id as transferItemId and units[].inventoryUnitId to identify selected stock.

### Request

| Path / query | Type | Presence | Rules                           |
| ------------ | ---- | -------- | ------------------------------- |
| `id`         | UUID | Required | Path parameter for the transfer |

```http
GET /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "transferNumber": "ST-51b786a2-2b19-4e38-a8c2-000000000066",
    "sourceBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "destinationBranchId": "51b786a2-2b19-4e38-a8c2-000000000013",
    "status": "approved",
    "version": 2,
    "requestedBy": "51b786a2-2b19-4e38-a8c2-000000000012",
    "requestedAt": "2026-02-04T09:15:00.000Z",
    "items": [
      {
        "id": "51b786a2-2b19-4e38-a8c2-000000000005",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "quantity": 1
      }
    ],
    "units": [
      {
        "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "serialNumber": "PX-4928",
        "imeis": [
          "356938035643809"
        ],
        "status": "RESERVED"
      }
    ]
  }
}
```

**Errors** 404 if transfer unavailable.

## Find eligible units

`GET /api/stock-transfers/:id/eligible-units`

**Permission** `stock_transfer:approve` · **Roles** MANAGER (source branch)

Select unclaimed available stock at the source for pending request lines.

### Request

| Path / query | Type    | Presence | Rules                                       |
| ------------ | ------- | -------- | ------------------------------------------- |
| `id`         | UUID    | Required | Path parameter for the transfer             |
| `q`          | string  | Optional | Serial number or IMEI, up to 150 characters |
| `page`       | integer | Optional | Positive, default 1                         |
| `limit`      | integer | Optional | 1–100, default 20                           |

```http
GET /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/eligible-units?q=PX-4928
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000004",
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "serialNumber": "PX-4928",
      "imeis": [
        "356938035643809"
      ]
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

**Errors** 403 outside the source branch, 409 unless pending.

## List transfer events

`GET /api/stock-transfers/:id/history`

**Permission** `stock_transfer:history` · **Roles** OWNER, MANAGER

Review transitions in version order.

### Request

| Path / query | Type    | Presence | Rules                           |
| ------------ | ------- | -------- | ------------------------------- |
| `id`         | UUID    | Required | Path parameter for the transfer |
| `page`       | integer | Optional | Positive, default 1             |
| `limit`      | integer | Optional | 1–100, default 20               |

```http
GET /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/history?page=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "version": 2,
      "actorId": "51b786a2-2b19-4e38-a8c2-000000000012",
      "previousStatus": "pending_approval",
      "newStatus": "approved",
      "metadata": {
        "sourceBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
        "destinationBranchId": "51b786a2-2b19-4e38-a8c2-000000000013"
      },
      "createdAt": "2026-02-04T09:15:00.000Z"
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

**Errors** 400 for invalid pagination, 404 if transfer unavailable.

## List receipt attempts

`GET /api/stock-transfers/:id/receipt-attempts`

**Permission** `stock_transfer:history` · **Roles** OWNER, MANAGER

Newest first. Use the latest row ID as attemptId for resolution.

### Request

| Path / query | Type    | Presence | Rules                           |
| ------------ | ------- | -------- | ------------------------------- |
| `id`         | UUID    | Required | Path parameter for the transfer |
| `page`       | integer | Optional | Positive, default 1             |
| `limit`      | integer | Optional | 1–100, default 20               |

```http
GET /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/receipt-attempts?limit=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "version": 4,
      "receipt": {
        "outcome": "DISCREPANCY",
        "observed": [
          {
            "serialNumber": "PX-4928",
            "imeis": [
              "356938035643809"
            ],
            "damaged": true
          }
        ],
        "missing": [],
        "unexpected": [],
        "mismatched": [],
        "damaged": [
          "51b786a2-2b19-4e38-a8c2-000000000004"
        ],
        "expectedQuantity": 1,
        "matchedQuantity": 1,
        "missingQuantity": 0,
        "unexpectedQuantity": 0
      },
      "attemptedBy": "51b786a2-2b19-4e38-a8c2-000000000012",
      "createdAt": "2026-02-04T09:15:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 1,
    "total": 1,
    "totalPages": 1
  }
}
```

**Errors** 400 for invalid pagination, 404 if transfer unavailable.

## Request transfer

`POST /api/stock-transfers`

**Permission** `stock_transfer:create` · **Roles** MANAGER (destination branch)

The requesting manager’s branch is the destination. Stock remains available until approval. **Required** `Idempotency-Key`.

### Request

| Path / header / JSON | Type     | Presence | Rules                                  |
| -------------------- | -------- | -------- | -------------------------------------- |
| `Idempotency-Key`    | string   | Required | Header, nonblank, up to 150 characters |
| `sourceBranchId`     | UUID     | Required | Different active branch                |
| `reason`             | string   | Optional | Nonblank, up to 500 characters         |
| `items`              | object[] | Required | At least one requested product         |
| `items[].productId`  | UUID     | Required | Tenant product                         |
| `items[].quantity`   | integer  | Required | 1–2147483647                           |

```http
POST /api/stock-transfers
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000506
```

```json
{
  "sourceBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
  "items": [
    {
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "quantity": 1
    }
  ]
}
```

### Response · 201 Created

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "transferNumber": "ST-51b786a2-2b19-4e38-a8c2-000000000066",
    "sourceBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "destinationBranchId": "51b786a2-2b19-4e38-a8c2-000000000013",
    "status": "pending_approval",
    "version": 1,
    "items": [
      {
        "id": "51b786a2-2b19-4e38-a8c2-000000000005",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "quantity": 1
      }
    ],
    "units": []
  }
}
```

**Errors** 400 for identical branches or invalid quantities, 409 for inactive branches.

## Approve transfer

`POST /api/stock-transfers/:id/approve`

**Permission** `stock_transfer:approve` · **Roles** MANAGER (source branch)

Reserve all requested units for a pending transfer. The requester cannot approve. **Required** `Idempotency-Key` + `version`.

### Request

| Path / header / JSON     | Type     | Presence | Rules                                                           |
| ------------------------ | -------- | -------- | --------------------------------------------------------------- |
| `id`                     | UUID     | Required | Path parameter for the transfer                                 |
| `Idempotency-Key`        | string   | Required | Header, nonblank, up to 150 characters                          |
| `version`                | integer  | Required | Current document version from GET                               |
| `items`                  | object[] | Required | Every request line exactly once                                 |
| `items[].transferItemId` | UUID     | Required | Transfer line ID                                                |
| `items[].unitIds`        | UUID[]   | Required | Distinct eligible units matching product and requested quantity |

```http
POST /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/approve
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000507
```

```json
{
  "version": 1,
  "items": [
    {
      "transferItemId": "51b786a2-2b19-4e38-a8c2-000000000005",
      "unitIds": [
        "51b786a2-2b19-4e38-a8c2-000000000004"
      ]
    }
  ]
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "status": "approved",
    "version": 2,
    "units": [
      {
        "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "serialNumber": "PX-4928",
        "imeis": [
          "356938035643809"
        ],
        "status": "RESERVED"
      }
    ]
  }
}
```

**Errors** 403 for requester approval, 409 for incomplete or unavailable selection.

## Reject transfer

`POST /api/stock-transfers/:id/reject`

**Permission** `stock_transfer:reject` · **Roles** MANAGER (source branch)

Decline the destination’s pending request. **Required** `Idempotency-Key` + `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                                  |
| -------------------- | ------- | -------- | -------------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the transfer        |
| `Idempotency-Key`    | string  | Required | Header, nonblank, up to 150 characters |
| `version`            | integer | Required | Current document version from GET      |
| `reason`             | string  | Required | Nonblank, up to 500 characters         |

```http
POST /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/reject
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000508
```

```json
{
  "version": 1,
  "reason": "Insufficient stock"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "status": "rejected",
    "version": 2,
    "rejectionReason": "Insufficient stock"
  }
}
```

**Errors** 409 if the document is no longer pending approval.

## Cancel transfer

`POST /api/stock-transfers/:id/cancel`

**Permission** `stock_transfer:cancel` · **Roles** MANAGER (involved branch)

Only the destination can cancel pending requests. Either involved manager may cancel an approved transfer and release stock before dispatch. **Required** `Idempotency-Key` + `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                                  |
| -------------------- | ------- | -------- | -------------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the transfer        |
| `Idempotency-Key`    | string  | Required | Header, nonblank, up to 150 characters |
| `version`            | integer | Required | Current document version from GET      |
| `reason`             | string  | Required | Nonblank, up to 500 characters         |

```http
POST /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/cancel
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000509
```

```json
{
  "version": 2,
  "reason": "Destination restocked"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "status": "cancelled",
    "version": 3,
    "cancellationReason": "Destination restocked"
  }
}
```

**Errors** 403 for a pending source cancellation, 409 after dispatch.

## Dispatch transfer

`POST /api/stock-transfers/:id/dispatch`

**Permission** `stock_transfer:dispatch` · **Roles** MANAGER (source branch)

Send an approved shipment. Units become IN_TRANSIT. **Required** `Idempotency-Key` + `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                                  |
| -------------------- | ------- | -------- | -------------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the transfer        |
| `Idempotency-Key`    | string  | Required | Header, nonblank, up to 150 characters |
| `version`            | integer | Required | Current document version from GET      |

```http
POST /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/dispatch
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000510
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
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "status": "in_transit",
    "version": 3,
    "units": [
      {
        "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "serialNumber": "PX-4928",
        "imeis": [
          "356938035643809"
        ],
        "status": "IN_TRANSIT"
      }
    ]
  }
}
```

**Errors** 409 unless approved.

## Inspect delivery

`POST /api/stock-transfers/:id/receive`

**Permission** `stock_transfer:receive` · **Roles** MANAGER (destination branch)

Inspect an in_transit or discrepancy shipment. A match returns received and MATCHED. Missing, unexpected, mismatched or damaged units return HTTP 200 with discrepancy. Rescan with a fresh key and latest version. **Required** `Idempotency-Key` + `version`.

### Request

| Path / header / JSON   | Type     | Presence | Rules                                              |
| ---------------------- | -------- | -------- | -------------------------------------------------- |
| `id`                   | UUID     | Required | Path parameter for the transfer                    |
| `Idempotency-Key`      | string   | Required | Header, nonblank, up to 150 characters             |
| `version`              | integer  | Required | Current document version from GET                  |
| `units`                | object[] | Required | Actual observations. Empty if nothing arrived      |
| `units[].serialNumber` | string   | Required | Nonblank, up to 150 characters, unique in scan     |
| `units[].imeis`        | string[] | Optional | All observed IMEIs, 15 digits each. Defaults to [] |
| `units[].damaged`      | boolean  | Optional | Defaults to false                                  |
| `notes`                | string   | Optional | Nonblank, up to 500 characters                     |

```http
POST /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/receive
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000511
```

```json
{
  "version": 3,
  "units": [
    {
      "serialNumber": "PX-4928",
      "imeis": [
        "356938035643809"
      ],
      "damaged": true
    }
  ]
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "status": "discrepancy",
    "version": 4,
    "receipt": {
      "outcome": "DISCREPANCY",
      "observed": [
        {
          "serialNumber": "PX-4928",
          "imeis": [
            "356938035643809"
          ],
          "damaged": true
        }
      ],
      "missing": [],
      "unexpected": [],
      "mismatched": [],
      "damaged": [
        "51b786a2-2b19-4e38-a8c2-000000000004"
      ],
      "expectedQuantity": 1,
      "matchedQuantity": 1,
      "missingQuantity": 0,
      "unexpectedQuantity": 0,
      "attemptId": "51b786a2-2b19-4e38-a8c2-000000000008"
    }
  }
}
```

**Errors** 400 for duplicate scans, 409 for invalid transfer state.

## Resolve discrepancy

`POST /api/stock-transfers/:id/resolve`

**Permission** `stock_transfer:resolve` · **Roles** OWNER

Verify the latest inspection. Correct unexpected serials or mismatched IMEIs by reinspection first. **Required** `Idempotency-Key` + `version`.

### Request

| Path / header / JSON      | Type     | Presence | Rules                                                    |
| ------------------------- | -------- | -------- | -------------------------------------------------------- |
| `id`                      | UUID     | Required | Path parameter for the transfer                          |
| `Idempotency-Key`         | string   | Required | Header, nonblank, up to 150 characters                   |
| `version`                 | integer  | Required | Current document version from GET                        |
| `attemptId`               | UUID     | Required | Latest receipt attempt                                   |
| `verified`                | boolean  | Required | Must be true                                             |
| `reason`                  | string   | Required | Nonblank, up to 500 characters                           |
| `units`                   | object[] | Required | Cover every expected unit once                           |
| `units[].inventoryUnitId` | UUID     | Required | Expected inventory unit                                  |
| `units[].disposition`     | string   | Required | LOST if missing, DAMAGED if damaged, AVAILABLE otherwise |
| `units[].evidence`        | string   | Required | Nonblank, up to 500 characters                           |

```http
POST /api/stock-transfers/51b786a2-2b19-4e38-a8c2-000000000007/resolve
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000512
```

```json
{
  "version": 4,
  "attemptId": "51b786a2-2b19-4e38-a8c2-000000000008",
  "verified": true,
  "reason": "Delivery inspected",
  "units": [
    {
      "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
      "disposition": "DAMAGED",
      "evidence": "Cracked display"
    }
  ]
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000007",
    "status": "resolved",
    "version": 5,
    "resolution": {
      "attemptId": "51b786a2-2b19-4e38-a8c2-000000000008",
      "verified": true,
      "reason": "Delivery inspected",
      "units": [
        {
          "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
          "disposition": "DAMAGED",
          "evidence": "Cracked display"
        }
      ]
    }
  }
}
```

**Errors** 400 for blank evidence, 409 for stale attempt, inconsistent disposition or unverified inspection.
