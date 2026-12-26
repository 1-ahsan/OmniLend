# BE-V4 — Purchase returns

Select serialized units from a received purchase, submit returns and review their financial effects.

## Endpoint summary

| Action                                        | Method and path                                | Permission                | Allowed roles                 |
| --------------------------------------------- | ---------------------------------------------- | ------------------------- | ----------------------------- |
| [List returns](#list-returns)                 | `GET /api/purchase-returns`                    | `purchase_return:view`    | OWNER, MANAGER, DATA_OPERATOR |
| [Find eligible units](#find-eligible-units)   | `GET /api/purchase-returns/eligible-units`     | `purchase_return:view`    | OWNER, MANAGER, DATA_OPERATOR |
| [Get return](#get-return)                     | `GET /api/purchase-returns/:id`                | `purchase_return:view`    | OWNER, MANAGER, DATA_OPERATOR |
| [List return events](#list-return-events)     | `GET /api/purchase-returns/:id/history`        | `purchase_return:history` | OWNER, MANAGER, DATA_OPERATOR |
| [Get reconciliation](#get-reconciliation)     | `GET /api/purchase-returns/:id/reconciliation` | `purchase_return:history` | OWNER, MANAGER                |
| [Create return](#create-return)               | `POST /api/purchase-returns`                   | `purchase_return:create`  | MANAGER, DATA_OPERATOR        |
| [Edit rejected return](#edit-rejected-return) | `PATCH /api/purchase-returns/:id`              | `purchase_return:update`  | DATA_OPERATOR                 |
| [Resubmit return](#resubmit-return)           | `POST /api/purchase-returns/:id/submit`        | `purchase_return:create`  | DATA_OPERATOR                 |
| [Approve return](#approve-return)             | `POST /api/purchase-returns/:id/approve`       | `purchase_return:approve` | MANAGER                       |
| [Reject return](#reject-return)               | `POST /api/purchase-returns/:id/reject`        | `purchase_return:reject`  | MANAGER                       |

## Scenario-to-endpoint mapping

| Scenario | Call order | Decision and recovery |
| --- | --- | --- |
| BE-V4-01 | `GET /api/purchase-returns/eligible-units` → `POST /api/purchase-returns` | Select units at origin. Two identifiers resolving to one unit or an unavailable unit give 409. Operator submissions claim stock. Manager creation completes approval. |
| BE-V4-02 | `GET /api/purchase-returns/:id` → `POST /api/purchase-returns/:id/approve` or `POST /api/purchase-returns/:id/reject` | Changed cost or lost eligibility blocks approval with 409. Rejection requires a reason and releases claims. |
| BE-V4-03 | `GET /api/purchase-returns/:id` → `PATCH /api/purchase-returns/:id` → `POST /api/purchase-returns/:id/submit` | The originating operator may resubmit unchanged or edit the rejection first. Submit the latest version. On a selection conflict (409), repeat the eligibility lookup. Resubmission rechecks costs and reclaims units. |
| BE-V4-04 | `GET /api/purchase-returns/:id/history` → `GET /api/purchase-returns/:id/reconciliation` | Operators stop after their own history. Reconciliation requires owner or manager access and gives 409 for an unapproved return or missing reconciliation. |

## Request conventions

- Send `Authorization: Bearer <access-token>` on every request. The session supplies the tenant and actor. Both role and permission are required.
- **Branch scope** Owners can read across branches. Managers work in their assigned branch. Operators see their own returns and can search eligible branch stock. Writes require an active branch.
- **Retries** Only creation requires `Idempotency-Key`. Reuse the key with the unchanged request on retry. Changed input with the same key returns 409. Missing required keys or versions return 400. Reload after a stale version (409).
- **Examples** Each request stands alone. Send JSON bodies with `Content-Type: application/json`. Responses show the actual envelope with selected record fields. Nested fields are required only when their parent is supplied. Lists return `data[]` and `pagination` even when empty.
- **Common errors** 400 for malformed fields or IDs, 401 for an invalid session, 403 for denied access and 404 for an unavailable record. Application errors use `{"message":"Return changed"}`. Authentication errors may also include `success: false`.

[Frontend integration](../technical/frontend-integration.md) · [Business rules](../technical/business-rules.md) · [Module integration](../technical/module-integration.md) · [Conceptual use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/procurement-inventory/use-cases/purchase-returns.md)

## List returns

`GET /api/purchase-returns`

**Permission** `purchase_return:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Filter by return creation date.

### Request

| Path / query | Type    | Presence | Rules                                                                    |
| ------------ | ------- | -------- | ------------------------------------------------------------------------ |
| `branchId`   | UUID    | Optional | Owners can select a branch. Staff can specify only their assigned branch |
| `vendorId`   | UUID    | Optional | Filter by supplier                                                       |
| `purchaseId` | UUID    | Optional | Original purchase                                                        |
| `status`     | string  | Optional | pending_approval, approved or rejected                                   |
| `from`       | date    | Optional | Inclusive YYYY-MM-DD                                                     |
| `to`         | date    | Optional | Inclusive YYYY-MM-DD, on or after start                                  |
| `page`       | integer | Optional | Positive, default 1                                                      |
| `limit`      | integer | Optional | 1–100, default 20                                                        |

```http
GET /api/purchase-returns?status=pending_approval
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000010",
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "referenceNumber": "PRT-000007",
      "totalQuantity": 1,
      "totalAmount": "45000.00",
      "status": "pending_approval",
      "version": 1,
      "reason": "Incorrect model supplied"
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

## Find eligible units

`GET /api/purchase-returns/eligible-units`

**Permission** `purchase_return:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Only available, unclaimed stock at its active purchase branch qualifies.

### Request

| Path / query | Type    | Presence | Rules                                |
| ------------ | ------- | -------- | ------------------------------------ |
| `purchaseId` | UUID    | Optional | Received purchase                    |
| `productId`  | UUID    | Optional | Filter by product                    |
| `q`          | string  | Optional | Serial or IMEI, up to 150 characters |
| `page`       | integer | Optional | Positive, default 1                  |
| `limit`      | integer | Optional | 1–100, default 20                    |

```http
GET /api/purchase-returns/eligible-units?purchaseId=51b786a2-2b19-4e38-a8c2-000000000006
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000004",
      "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
      "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
      "serialNumber": "PX-4928",
      "imeis": [
        "356938035643809"
      ],
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "purchaseItemId": "51b786a2-2b19-4e38-a8c2-000000000005",
      "purchaseReference": "PUR-000042",
      "status": "AVAILABLE",
      "returnable": true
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

**Errors** 400 for invalid UUID or oversized search text.

## Get return

`GET /api/purchase-returns/:id`

**Permission** `purchase_return:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Load the selected units and their original costs.

### Request

| Path / query | Type | Presence | Rules                         |
| ------------ | ---- | -------- | ----------------------------- |
| `id`         | UUID | Required | Path parameter for the return |

```http
GET /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000010",
    "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "referenceNumber": "PRT-000007",
    "totalQuantity": 1,
    "totalAmount": "45000.00",
    "status": "pending_approval",
    "version": 1,
    "reason": "Incorrect model supplied",
    "createdBy": "51b786a2-2b19-4e38-a8c2-000000000012",
    "createdAt": "2026-02-04T09:15:00.000Z",
    "submittedAt": "2026-02-04T09:15:00.000Z",
    "approvedAt": null,
    "approvedBy": null,
    "approvalMode": null,
    "rejectedBy": null,
    "rejectedAt": null,
    "rejectionReason": null,
    "units": [
      {
        "inventoryUnitId": "51b786a2-2b19-4e38-a8c2-000000000004",
        "productId": "51b786a2-2b19-4e38-a8c2-000000000003",
        "serialNumber": "PX-4928",
        "imeis": [
          "356938035643809"
        ],
        "purchaseItemId": "51b786a2-2b19-4e38-a8c2-000000000005",
        "unitCost": "45000.00"
      }
    ]
  }
}
```

**Errors** 404 if the return is unavailable.

## List return events

`GET /api/purchase-returns/:id/history`

**Permission** `purchase_return:history` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Inspect decision history. Use reconciliation for the financial effects.

### Request

| Path / query | Type    | Presence | Rules                         |
| ------------ | ------- | -------- | ----------------------------- |
| `id`         | UUID    | Required | Path parameter for the return |
| `page`       | integer | Optional | Positive, default 1           |
| `limit`      | integer | Optional | 1–100, default 20             |

```http
GET /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010/history?limit=10
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "version": 2,
      "event": "approved",
      "createdAt": "2026-02-04T09:15:00.000Z",
      "createdBy": "51b786a2-2b19-4e38-a8c2-000000000012",
      "previousValues": {
        "status": "pending_approval"
      },
      "newValues": {
        "status": "approved"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

**Errors** 400 for invalid pagination, 404 if return unavailable.

## Get reconciliation

`GET /api/purchase-returns/:id/reconciliation`

**Permission** `purchase_return:history` · **Roles** OWNER, MANAGER

Read how approval changed obligations and released excess payment allocations. Each `changes` entry identifies the payment, original allocation, full reversal (`reversalId`) and new payment `version`. A partial release creates a replacement for `newAmount`. A full release leaves `replacementId` null. Versions advance once per affected payment.

### Request

| Path / query | Type | Presence | Rules                         |
| ------------ | ---- | -------- | ----------------------------- |
| `id`         | UUID | Required | Path parameter for the return |

```http
GET /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010/reconciliation
```

### Response · 200 OK

```json
{
  "data": {
    "previousObligation": "45000.00",
    "newObligation": "0.00",
    "previousAllocated": "0.00",
    "newAllocated": "0.00",
    "releasedAdvance": "0.00",
    "outstanding": "0.00",
    "changes": []
  }
}
```

**Errors** 409 unless the return is approved and reconciliation exists.

## Create return

`POST /api/purchase-returns`

**Permission** `purchase_return:create` · **Roles** MANAGER, DATA_OPERATOR

Operators claim stock for review. Managers also need `purchase_return:approve` and approve immediately. The server calculates the total. **Required** `Idempotency-Key`.

### Request

| Path / header / JSON   | Type     | Presence    | Rules                                                                                    |
| ---------------------- | -------- | ----------- | ---------------------------------------------------------------------------------------- |
| `Idempotency-Key`      | string   | Required    | Header, 1–100 printable ASCII characters without spaces                                  |
| `purchaseId`           | UUID     | Required    | Received purchase at this branch                                                         |
| `reason`               | string   | Required    | Nonblank, up to 500 characters                                                           |
| `units`                | object[] | Required    | Distinct units from the same received purchase                                           |
| `units[].serialNumber` | string   | Conditional | One identifier per unit. Nonblank serial up to 150 characters without control characters |
| `units[].imei`         | string   | Conditional | Use instead of serialNumber. Exactly 15 digits                                           |

```http
POST /api/purchase-returns
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000405
```

```json
{
  "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
  "reason": "Incorrect model supplied",
  "units": [
    {
      "serialNumber": "PX-4928"
    }
  ]
}
```

### Response · 201 Created

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000010",
    "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "referenceNumber": "PRT-000007",
    "totalQuantity": 1,
    "totalAmount": "45000.00",
    "status": "pending_approval",
    "version": 1,
    "reason": "Incorrect model supplied"
  }
}
```

**Errors** 400 for multiple identifiers per selector, 404 for missing receipt, 409 for duplicate or unavailable units.

## Edit rejected return

`PATCH /api/purchase-returns/:id`

**Permission** `purchase_return:update` · **Roles** DATA_OPERATOR

Change the reason or replace the selection, then resubmit separately. **Required** `version`.

### Request

| Path / header / JSON   | Type     | Presence    | Rules                                                                                    |
| ---------------------- | -------- | ----------- | ---------------------------------------------------------------------------------------- |
| `id`                   | UUID     | Required    | Path parameter for the return                                                            |
| `version`              | integer  | Required    | Current document version from GET                                                        |
| `reason`               | string   | Optional    | Nonblank, up to 500 characters                                                           |
| `units`                | object[] | Optional    | Distinct units from the same received purchase                                           |
| `units[].serialNumber` | string   | Conditional | One identifier per unit. Nonblank serial up to 150 characters without control characters |
| `units[].imei`         | string   | Conditional | Use instead of serialNumber. Exactly 15 digits                                           |

```http
PATCH /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010
```

```json
{
  "version": 2,
  "units": [
    {
      "imei": "356938035643809"
    }
  ]
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000010",
    "status": "rejected",
    "version": 3,
    "totalAmount": "45000.00"
  }
}
```

**Errors** 400 for missing changes, 409 unless rejected.

## Resubmit return

The originating operator can resubmit without editing first.

`POST /api/purchase-returns/:id/submit`

**Permission** `purchase_return:create` · **Roles** DATA_OPERATOR

Recheck the selection and claim each unit again. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the return     |
| `version`            | integer | Required | Current document version from GET |

```http
POST /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010/submit
```

```json
{
  "version": 3
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000010",
    "status": "pending_approval",
    "version": 4
  }
}
```

**Errors** 409 unless rejected with unchanged costs and available stock.

## Approve return

`POST /api/purchase-returns/:id/approve`

**Permission** `purchase_return:approve` · **Roles** MANAGER

Return the claimed units, reconcile allocations and reduce the vendor obligation. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the return     |
| `version`            | integer | Required | Current document version from GET |

```http
POST /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010/approve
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
    "id": "51b786a2-2b19-4e38-a8c2-000000000010",
    "status": "approved",
    "version": 2,
    "ledgerEntryId": "51b786a2-2b19-4e38-a8c2-000000000008",
    "reconciliation": {
      "previousObligation": "45000.00",
      "newObligation": "0.00",
      "previousAllocated": "0.00",
      "newAllocated": "0.00",
      "releasedAdvance": "0.00",
      "outstanding": "0.00",
      "changes": []
    }
  }
}
```

**Errors** 409 if the document is no longer pending approval or costs changed.

## Reject return

`POST /api/purchase-returns/:id/reject`

**Permission** `purchase_return:reject` · **Roles** MANAGER

Release the claimed units back to sellable stock. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the return     |
| `version`            | integer | Required | Current document version from GET |
| `reason`             | string  | Required | Nonblank, up to 500 characters    |

```http
POST /api/purchase-returns/51b786a2-2b19-4e38-a8c2-000000000010/reject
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
    "id": "51b786a2-2b19-4e38-a8c2-000000000010",
    "status": "rejected",
    "version": 2,
    "rejectionReason": "Invoice number needs verification"
  }
}
```

**Errors** 409 if the document is no longer pending approval.
