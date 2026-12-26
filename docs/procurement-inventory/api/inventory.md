# BE-I1 — Serialized inventory

Read stock counts, serialized units and movement history across the tenant. Use branchId to narrow results.

## Endpoint summary

| Action                                | Method and path                          | Permission       | Allowed roles                 |
| ------------------------------------- | ---------------------------------------- | ---------------- | ----------------------------- |
| [Summarize stock](#summarize-stock)   | `GET /api/inventory`                     | `inventory:view` | OWNER, MANAGER, DATA_OPERATOR |
| [Search units](#search-units)         | `GET /api/inventory/units`               | `inventory:view` | OWNER, MANAGER, DATA_OPERATOR |
| [Get unit](#get-unit)                 | `GET /api/inventory/units/:id`           | `inventory:view` | OWNER, MANAGER, DATA_OPERATOR |
| [Trace one unit](#trace-one-unit)     | `GET /api/inventory/units/:id/movements` | `inventory:view` | OWNER, MANAGER, DATA_OPERATOR |
| [Search movements](#search-movements) | `GET /api/inventory/movements`           | `inventory:view` | OWNER, MANAGER, DATA_OPERATOR |

## Scenario-to-endpoint mapping

| Scenario | Call order | Decision and recovery |
| --- | --- | --- |
| BE-I1-01 | `GET /api/inventory` | Repeat with branch and product filters. An empty result is valid. Correct invalid filters after 400. |
| BE-I1-02 | `GET /api/inventory/units` → `GET /api/inventory/units/:id` | If an available-only search misses a claimed unit, remove the status filter and inspect `pendingReturn`. Missing or inaccessible units give 404. |
| BE-I1-03 | `GET /api/inventory/movements` → `GET /api/inventory/units/:id/movements` | Correct invalid dates after 400. A missing or out-of-scope unit gives 404 even when the movement search succeeds. |

## Request conventions

- Send `Authorization: Bearer <access-token>` on every request. The session supplies the tenant and actor. Both role and permission are required.
- **Examples** Each request stands alone. Send JSON bodies with `Content-Type: application/json`. Responses show the actual envelope with selected record fields. Nested fields are required only when their parent is supplied. Lists return `data[]` and `pagination` even when empty.
- **Visibility** A branch, product or unit ID must exist in the authenticated tenant or the request returns 404. Valid filters with no matches yield an empty list. Unit detail and movement history remain readable regardless of sellability.
- **Common errors** 400 for malformed fields or IDs, 401 for an invalid session, 403 for denied access and 404 for a missing or out-of-scope record. Application errors use `{"message":"Inventory resource unavailable"}`. Authentication errors may also include `success: false`.

[Frontend integration](../technical/frontend-integration.md) · [Business rules](../technical/business-rules.md) · [Module integration](../technical/module-integration.md) · [Conceptual use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/procurement-inventory/use-cases/inventory.md)

## Summarize stock

`GET /api/inventory`

**Permission** `inventory:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Read sellable counts by product and branch.

### Request

| Path / query | Type    | Presence | Rules                                              |
| ------------ | ------- | -------- | -------------------------------------------------- |
| `branchId`   | UUID    | Optional | Restrict results to one tenant branch              |
| `productId`  | UUID    | Optional | Filter by product                                  |
| `q`          | string  | Optional | Product or identifier search, up to 100 characters |
| `page`       | integer | Optional | Positive, default 1                                |
| `limit`      | integer | Optional | 1–100, default 20                                  |

```http
GET /api/inventory?branchId=51b786a2-2b19-4e38-a8c2-000000000002
```

### Response · 200 OK

```json
{
  "data": [
    {
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "name": "Nova 8",
      "company": "Atlas",
      "model": "N8",
      "availableQuantity": 1,
      "branches": [
        {
          "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
          "branchName": "Gulberg",
          "availableQuantity": 1
        }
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

**Errors** 400 for invalid filters, 404 for a missing or out-of-scope resource.

## Search units

`GET /api/inventory/units`

**Permission** `inventory:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

UTC dates filter receipt time. A claimed unit remains visible in unfiltered searches and by ID with `pendingReturn: true`. Sellable totals exclude it. A pending return can leave status AVAILABLE but excludes the unit from an AVAILABLE search.

### Request

| Path / query | Type    | Presence | Rules                                                                      |
| ------------ | ------- | -------- | -------------------------------------------------------------------------- |
| `branchId`   | UUID    | Optional | Restrict results to one tenant branch                                      |
| `productId`  | UUID    | Optional | Filter by product                                                          |
| `q`          | string  | Optional | Product or identifier search, up to 100 characters                         |
| `page`       | integer | Optional | Positive, default 1                                                        |
| `limit`      | integer | Optional | 1–100, default 20                                                          |
| `fromDate`   | date    | Optional | Inclusive YYYY-MM-DD                                                       |
| `toDate`     | date    | Optional | Inclusive YYYY-MM-DD, on or after start                                    |
| `status`     | string  | Optional | AVAILABLE, RESERVED, SOLD, IN_TRANSIT, DAMAGED, LOST or RETURNED_TO_VENDOR |

```http
GET /api/inventory/units?q=PX-4928&status=AVAILABLE
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000004",
      "serialNumber": "PX-4928",
      "imeis": [
        "356938035643809"
      ],
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "name": "Nova 8",
      "company": "Atlas",
      "model": "N8",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "branchName": "Gulberg",
      "status": "AVAILABLE",
      "pendingReturn": false,
      "returnable": true,
      "originBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "purchaseItemId": "51b786a2-2b19-4e38-a8c2-000000000005",
      "receivedAt": "2026-02-04T09:15:00.000Z"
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

**Errors** 400 for an unknown status or invalid date range.

## Get unit

`GET /api/inventory/units/:id`

**Permission** `inventory:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Inspect current location, purchase origin and return eligibility.

### Request

| Path / query | Type | Presence | Rules                                 |
| ------------ | ---- | -------- | ------------------------------------- |
| `id`         | UUID | Required | Path parameter for the inventory unit |

```http
GET /api/inventory/units/51b786a2-2b19-4e38-a8c2-000000000004
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000004",
    "serialNumber": "PX-4928",
    "imeis": [
      "356938035643809"
    ],
    "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
    "name": "Nova 8",
    "company": "Atlas",
    "model": "N8",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "branchName": "Gulberg",
    "status": "AVAILABLE",
    "pendingReturn": false,
    "returnable": true,
    "originBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
    "purchaseItemId": "51b786a2-2b19-4e38-a8c2-000000000005",
    "receivedAt": "2026-02-04T09:15:00.000Z",
    "sourceType": "PURCHASE",
    "createdAt": "2026-02-04T09:15:00.000Z",
    "updatedAt": "2026-02-04T09:15:00.000Z"
  }
}
```

**Errors** 404 if the unit is missing or outside tenant scope.

## Trace one unit

`GET /api/inventory/units/:id/movements`

**Permission** `inventory:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

UTC dates filter movement time. Branch matching includes the source and destination.

### Request

| Path / query   | Type    | Presence | Rules                                                                                                                                         |
| -------------- | ------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`           | UUID    | Required | Path parameter for the inventory unit                                                                                                         |
| `branchId`     | UUID    | Optional | Restrict results to one tenant branch                                                                                                         |
| `productId`    | UUID    | Optional | Filter by product                                                                                                                             |
| `q`            | string  | Optional | Product or identifier search, up to 100 characters                                                                                            |
| `page`         | integer | Optional | Positive, default 1                                                                                                                           |
| `limit`        | integer | Optional | 1–100, default 20                                                                                                                             |
| `fromDate`     | date    | Optional | Inclusive YYYY-MM-DD                                                                                                                          |
| `toDate`       | date    | Optional | Inclusive YYYY-MM-DD, on or after start                                                                                                       |
| `movementType` | string  | Optional | RECEIVED, RETURNED_TO_VENDOR, TRANSFER_RESERVED, TRANSFER_RELEASED, TRANSFER_DISPATCHED, TRANSFER_RECEIVED, TRANSFER_DAMAGED or TRANSFER_LOST |

```http
GET /api/inventory/units/51b786a2-2b19-4e38-a8c2-000000000004/movements?movementType=RECEIVED&fromDate=2026-02-04
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "unitId": "51b786a2-2b19-4e38-a8c2-000000000004",
      "movementType": "RECEIVED",
      "fromBranchId": null,
      "toBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "previousStatus": null,
      "newStatus": "AVAILABLE",
      "referenceType": "PURCHASE",
      "referenceId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "performedBy": "51b786a2-2b19-4e38-a8c2-000000000012",
      "createdAt": "2026-02-04T09:15:00.000Z",
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "name": "Nova 8",
      "company": "Atlas",
      "model": "N8",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "branchName": "Gulberg"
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

**Errors** 400 for invalid movement type or dates, 404 for a missing or out-of-scope resource.

## Search movements

`GET /api/inventory/movements`

**Permission** `inventory:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

UTC dates filter movement time. Branch matching includes the source and destination.

### Request

| Path / query   | Type    | Presence | Rules                                                                                                                                         |
| -------------- | ------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `branchId`     | UUID    | Optional | Restrict results to one tenant branch                                                                                                         |
| `productId`    | UUID    | Optional | Filter by product                                                                                                                             |
| `q`            | string  | Optional | Product or identifier search, up to 100 characters                                                                                            |
| `page`         | integer | Optional | Positive, default 1                                                                                                                           |
| `limit`        | integer | Optional | 1–100, default 20                                                                                                                             |
| `fromDate`     | date    | Optional | Inclusive YYYY-MM-DD                                                                                                                          |
| `toDate`       | date    | Optional | Inclusive YYYY-MM-DD, on or after start                                                                                                       |
| `movementType` | string  | Optional | RECEIVED, RETURNED_TO_VENDOR, TRANSFER_RESERVED, TRANSFER_RELEASED, TRANSFER_DISPATCHED, TRANSFER_RECEIVED, TRANSFER_DAMAGED or TRANSFER_LOST |

```http
GET /api/inventory/movements?movementType=RECEIVED&fromDate=2026-02-04
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "unitId": "51b786a2-2b19-4e38-a8c2-000000000004",
      "movementType": "RECEIVED",
      "fromBranchId": null,
      "toBranchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "previousStatus": null,
      "newStatus": "AVAILABLE",
      "referenceType": "PURCHASE",
      "referenceId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "performedBy": "51b786a2-2b19-4e38-a8c2-000000000012",
      "createdAt": "2026-02-04T09:15:00.000Z",
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "name": "Nova 8",
      "company": "Atlas",
      "model": "N8",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "branchName": "Gulberg"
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

**Errors** 400 for invalid movement type or dates, 404 for a missing or out-of-scope resource.
