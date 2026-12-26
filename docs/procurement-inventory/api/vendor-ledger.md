# BE-V3 — Vendor ledger and payments

Check vendor obligations, record payments and allocate advances. Vendor routes take a vendor ID. Payment routes take a payment ID.

## Endpoint summary

| Action                                                    | Method and path                              | Permission                                  | Allowed roles                 |
| --------------------------------------------------------- | -------------------------------------------- | ------------------------------------------- | ----------------------------- |
| [Read ledger](#read-ledger)                               | `GET /api/vendors/:id/ledger`                | `vendor_ledger:view` + `vendor:view`        | OWNER, MANAGER                |
| [Get vendor balance](#get-vendor-balance)                 | `GET /api/vendors/:id/balance`               | `vendor_ledger:view` + `vendor:view`        | OWNER, MANAGER                |
| [List advances](#list-advances)                           | `GET /api/vendors/:id/advances`              | `vendor_ledger:view` + `vendor:view`        | OWNER, MANAGER                |
| [List outstanding purchases](#list-outstanding-purchases) | `GET /api/vendors/:id/outstanding-purchases` | `vendor_ledger:outstanding` + `vendor:view` | OWNER, MANAGER, DATA_OPERATOR |
| [List payments](#list-payments)                           | `GET /api/vendor-payments`                   | `vendor_payment:view`                       | OWNER, MANAGER, DATA_OPERATOR |
| [Get payment](#get-payment)                               | `GET /api/vendor-payments/:id`               | `vendor_payment:view`                       | OWNER, MANAGER, DATA_OPERATOR |
| [Create payment](#create-payment)                         | `POST /api/vendor-payments`                  | `vendor_payment:create` + `vendor:view`     | MANAGER, DATA_OPERATOR        |
| [Edit payment](#edit-payment)                             | `PATCH /api/vendor-payments/:id`             | `vendor_payment:update` + `vendor:view`     | MANAGER, DATA_OPERATOR        |
| [Resubmit payment](#resubmit-payment)                     | `POST /api/vendor-payments/:id/submit`       | `vendor_payment:submit` + `vendor:view`     | DATA_OPERATOR                 |
| [Approve payment](#approve-payment)                       | `POST /api/vendor-payments/:id/approve`      | `vendor_payment:approve` + `vendor:view`    | MANAGER                       |
| [Reject payment](#reject-payment)                         | `POST /api/vendor-payments/:id/reject`       | `vendor_payment:reject`                     | MANAGER                       |
| [List allocation history](#list-allocation-history)       | `GET /api/vendor-payments/:id/allocations`   | `vendor_payment:history`                    | OWNER, MANAGER                |
| [List payment corrections](#list-payment-corrections)     | `GET /api/vendor-payments/:id/corrections`   | `vendor_payment:history`                    | OWNER, MANAGER                |
| [Allocate advance](#allocate-advance)                     | `POST /api/vendor-payments/:id/allocations`  | `vendor_payment:allocate` + `vendor:view`   | MANAGER                       |
| [Correct payment](#correct-payment)                       | `POST /api/vendor-payments/:id/corrections`  | `vendor_payment:correct` + `vendor:view`    | OWNER, MANAGER                |

## Scenario-to-endpoint mapping

| Scenario | Call order | Decision and recovery |
| --- | --- | --- |
| BE-V3-01 | `GET /api/vendors/:id/balance` → `GET /api/vendors/:id/ledger` → `GET /api/vendors/:id/advances` → `GET /api/vendors/:id/outstanding-purchases` | These are independent reads. Of these four, operators can request only outstanding purchases. Missing authority gives 403. |
| BE-V3-02 | `GET /api/vendors/:id/outstanding-purchases` → `POST /api/vendor-payments` | The lookup is optional for an unallocated payment. Excess allocations give 409. Operator splits await approval. Manager creation applies valid splits immediately. |
| BE-V3-03 | `GET /api/vendor-payments/:id` → `PATCH /api/vendor-payments/:id` → `POST /api/vendor-payments/:id/approve` or `POST /api/vendor-payments/:id/reject` | A manager may edit before deciding. On approval conflict (409), recheck outstanding amounts. After rejection with a reason, the originating operator uses `GET /api/vendor-payments/:id`, optionally `PATCH /api/vendor-payments/:id` with a reason, then `POST /api/vendor-payments/:id/submit`. |
| BE-V3-04 | `GET /api/vendor-payments/:id` → `GET /api/vendors/:id/outstanding-purchases` → `POST /api/vendor-payments/:id/allocations` → `GET /api/vendor-payments/:id/allocations` | On 409 refresh both the payment and purchase limits before retrying. Check allocation history after success. |
| BE-V3-05 | `GET /api/vendor-payments/:id` → `POST /api/vendor-payments/:id/corrections` → `GET /api/vendor-payments/:id/corrections` | No effective change gives 400. Invalid replacement amounts can give 409. Inspect the before and after values on success. |

## Request conventions

- Send `Authorization: Bearer <access-token>` on every request. The session supplies the tenant and actor. Both role and permission are required.
- **Branch scope** Owners can read across branches. Managers work in their assigned branch. Operators see their own payments and can look up outstanding purchases. Writes require an active branch.
- **Retries** Only creation requires `Idempotency-Key`. Reuse the key with the unchanged request on retry. Changed input with the same key returns 409. Missing required keys or versions return 400. Reload after a stale version (409).
- **Settlement** Vendor lookup requires `vendor:view`. An inactive vendor cannot receive a new advance. Send monetary amounts as decimal strings.
- **Examples** Each request stands alone. Send JSON bodies with `Content-Type: application/json`. Responses show the actual envelope with selected record fields. Nested fields are required only when their parent is supplied. Lists return `data[]` and `pagination` even when empty.
- **Common errors** 400 for malformed fields or IDs, 401 for an invalid session, 403 for denied access and 404 for an unavailable record. Application errors use `{"message":"Payment changed"}`. Authentication errors may also include `success: false`.

[Frontend integration](../technical/frontend-integration.md) · [Business rules](../technical/business-rules.md) · [Module integration](../technical/module-integration.md) · [Conceptual use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/procurement-inventory/use-cases/vendor-ledger.md)

## Read ledger

`GET /api/vendors/:id/ledger`

**Permission** `vendor_ledger:view` + `vendor:view` · **Roles** OWNER, MANAGER

Running balance is credit minus debit accumulated before date and type filters. Newest entries appear first.

### Request

| Path / query | Type    | Presence | Rules                                                                                                              |
| ------------ | ------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `id`         | UUID    | Required | Path parameter for the vendor                                                                                      |
| `branchId`   | UUID    | Optional | Owners can select a branch. Staff can specify only their assigned branch                                           |
| `page`       | integer | Optional | Positive, default 1                                                                                                |
| `limit`      | integer | Optional | 1–100, default 20                                                                                                  |
| `from`       | date    | Optional | Inclusive YYYY-MM-DD                                                                                               |
| `to`         | date    | Optional | Inclusive YYYY-MM-DD, on or after start                                                                            |
| `entryType`  | string  | Optional | purchase_received, purchase_adjustment, purchase_return, payment_approved, payment_reversal or payment_replacement |

```http
GET /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001/ledger?entryType=purchase_received
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "transactionDate": "2026-02-04T09:15:00.000Z",
      "entryType": "purchase_received",
      "description": "PUR-000042",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "purchaseReturnId": null,
      "paymentId": null,
      "debit": "0.00",
      "credit": "45000.00",
      "reversalOf": null,
      "runningBalance": "45000.00",
      "postedAt": "2026-02-04T09:15:00.000Z"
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

**Errors** 400 for invalid filters, 403 for a disallowed branch, 404 if vendor unavailable.

## Get vendor balance

`GET /api/vendors/:id/balance`

**Permission** `vendor_ledger:view` + `vendor:view` · **Roles** OWNER, MANAGER

Compare grossOutstanding and availableAdvance separately. A branch row uses outstanding and advance.

### Request

| Path / query | Type | Presence | Rules                                                                    |
| ------------ | ---- | -------- | ------------------------------------------------------------------------ |
| `id`         | UUID | Required | Path parameter for the vendor                                            |
| `branchId`   | UUID | Optional | Owners can select a branch. Staff can specify only their assigned branch |

```http
GET /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001/balance?branchId=51b786a2-2b19-4e38-a8c2-000000000002
```

### Response · 200 OK

```json
{
  "data": {
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "totalPurchases": "45000.00",
    "totalReturns": "0.00",
    "grossPurchases": "45000.00",
    "effectiveObligation": "45000.00",
    "totalPayments": "32000.00",
    "grossOutstanding": "15000.00",
    "availableAdvance": "2000.00",
    "netPayable": "13000.00",
    "branches": [
      {
        "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
        "outstanding": "15000.00",
        "advance": "2000.00",
        "netPayable": "13000.00"
      }
    ]
  }
}
```

**Errors** 400 for invalid filters, 403 for a disallowed branch, 404 if vendor unavailable.

## List advances

`GET /api/vendors/:id/advances`

**Permission** `vendor_ledger:view` + `vendor:view` · **Roles** OWNER, MANAGER

The row ID is the payment ID. Use it when allocating remaining funds.

### Request

| Path / query | Type    | Presence | Rules                                                                    |
| ------------ | ------- | -------- | ------------------------------------------------------------------------ |
| `id`         | UUID    | Required | Path parameter for the vendor                                            |
| `branchId`   | UUID    | Optional | Owners can select a branch. Staff can specify only their assigned branch |
| `page`       | integer | Optional | Positive, default 1                                                      |
| `limit`      | integer | Optional | 1–100, default 20                                                        |

```http
GET /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001/advances?page=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000009",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "referenceNumber": "PAY-000018",
      "paymentDate": "2026-02-04T09:15:00.000Z",
      "availableAdvance": "2000.00"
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

**Errors** 400 for invalid filters, 403 for a disallowed branch, 404 if vendor unavailable.

## List outstanding purchases

`GET /api/vendors/:id/outstanding-purchases`

**Permission** `vendor_ledger:outstanding` + `vendor:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Use each row ID as purchaseId when building allocations.

### Request

| Path / query | Type    | Presence | Rules                                                                    |
| ------------ | ------- | -------- | ------------------------------------------------------------------------ |
| `id`         | UUID    | Required | Path parameter for the vendor                                            |
| `branchId`   | UUID    | Optional | Owners can select a branch. Staff can specify only their assigned branch |
| `page`       | integer | Optional | Positive, default 1                                                      |
| `limit`      | integer | Optional | 1–100, default 20                                                        |

```http
GET /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001/outstanding-purchases?page=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000006",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "referenceNumber": "PUR-000042",
      "purchaseDate": "2026-02-04",
      "outstanding": "15000.00"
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

**Errors** 400 for invalid filters, 403 for a disallowed branch, 404 if vendor unavailable.

## List payments

`GET /api/vendor-payments`

**Permission** `vendor_payment:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Search payments by vendor, branch and workflow state.

### Request

| Path / query | Type    | Presence | Rules                                                                    |
| ------------ | ------- | -------- | ------------------------------------------------------------------------ |
| `branchId`   | UUID    | Optional | Owners can select a branch. Staff can specify only their assigned branch |
| `page`       | integer | Optional | Positive, default 1                                                      |
| `limit`      | integer | Optional | 1–100, default 20                                                        |
| `vendorId`   | UUID    | Optional | Filter by supplier                                                       |
| `status`     | string  | Optional | pending_approval, approved or rejected                                   |

```http
GET /api/vendor-payments?status=pending_approval
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000009",
      "referenceNumber": "PAY-000018",
      "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
      "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
      "amount": "32000.00",
      "paymentMethod": "cash",
      "paymentDate": "2026-02-04T09:15:00.000Z",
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

## Get payment

`GET /api/vendor-payments/:id`

**Permission** `vendor_payment:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Allocations show requests before approval and effective splits after approval. Payment writes additionally return allocatedAmount.

### Request

| Path / query | Type | Presence | Rules                          |
| ------------ | ---- | -------- | ------------------------------ |
| `id`         | UUID | Required | Path parameter for the payment |

```http
GET /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "referenceNumber": "PAY-000018",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "amount": "32000.00",
    "paymentMethod": "cash",
    "paymentDate": "2026-02-04T09:15:00.000Z",
    "status": "pending_approval",
    "version": 1,
    "createdBy": "51b786a2-2b19-4e38-a8c2-000000000012",
    "approvedBy": null,
    "approvedAt": null,
    "submittedAt": "2026-02-04T09:15:00.000Z",
    "rejectedBy": null,
    "rejectionReason": null,
    "reference": null,
    "notes": null,
    "availableAdvance": null,
    "allocations": [
      {
        "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
        "amount": "30000.00"
      }
    ]
  }
}
```

**Errors** 404 if payment unavailable.

## Create payment

`POST /api/vendor-payments`

**Permission** `vendor_payment:create` + `vendor:view` · **Roles** MANAGER, DATA_OPERATOR

Operators submit for review. Managers also need `vendor_payment:approve` and post immediately. Unallocated funds become advance on approval. **Required** `Idempotency-Key`.

### Request

| Path / header / JSON       | Type           | Presence | Rules                                                                          |
| -------------------------- | -------------- | -------- | ------------------------------------------------------------------------------ |
| `Idempotency-Key`          | string         | Required | Header, 1–100 printable ASCII characters without spaces                        |
| `vendorId`                 | UUID           | Required | Vendor in this tenant                                                          |
| `amount`                   | decimal string | Required | Positive, up to 12 integer and 2 fractional digits                             |
| `paymentMethod`            | string         | Required | cash, bank_transfer, card, cheque or other                                     |
| `paymentDate`              | timestamp      | Optional | Nonfuture ISO 8601 with seconds and timezone. Defaults to now on create        |
| `reference`                | string or null | Optional | Nonblank, up to 150 characters                                                 |
| `notes`                    | string or null | Optional | Nonblank, up to 2000 characters                                                |
| `allocations`              | object[]       | Optional | Defaults to an empty list on create. Replaces all splits on edit or correction |
| `allocations[].purchaseId` | UUID           | Required | Distinct open purchase of the same vendor and branch                           |
| `allocations[].amount`     | decimal string | Required | Positive, up to 2 decimal places. Cannot exceed outstanding or available funds |

```http
POST /api/vendor-payments
Idempotency-Key: 9b58ac29-c5e1-4201-8829-000000000306
```

```json
{
  "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
  "amount": "32000.00",
  "paymentMethod": "cash",
  "allocations": [
    {
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "amount": "30000.00"
    }
  ]
}
```

### Response · 201 Created

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "referenceNumber": "PAY-000018",
    "branchId": "51b786a2-2b19-4e38-a8c2-000000000002",
    "vendorId": "51b786a2-2b19-4e38-a8c2-000000000001",
    "amount": "32000.00",
    "paymentMethod": "cash",
    "paymentDate": "2026-02-04T09:15:00.000Z",
    "status": "pending_approval",
    "version": 1,
    "allocations": [
      {
        "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
        "amount": "30000.00"
      }
    ],
    "allocatedAmount": "0.00"
  }
}
```

**Errors** 400 for invalid amount or method, 409 for insufficient funds, conflicting key or duplicate bank reference.

## Edit payment

`PATCH /api/vendor-payments/:id`

**Permission** `vendor_payment:update` + `vendor:view` · **Roles** MANAGER, DATA_OPERATOR

Change at least one field of a pending or rejected payment. Vendor is fixed. **Required** `version`.

### Request

| Path / header / JSON       | Type           | Presence | Rules                                                                          |
| -------------------------- | -------------- | -------- | ------------------------------------------------------------------------------ |
| `id`                       | UUID           | Required | Path parameter for the payment                                                 |
| `version`                  | integer        | Required | Current document version from GET                                              |
| `reason`                   | string         | Required | Nonblank, up to 500 characters                                                 |
| `amount`                   | decimal string | Optional | Positive, up to 12 integer and 2 fractional digits                             |
| `paymentMethod`            | string         | Optional | cash, bank_transfer, card, cheque or other                                     |
| `paymentDate`              | timestamp      | Optional | Nonfuture ISO 8601 with seconds and timezone. Defaults to now on create        |
| `reference`                | string or null | Optional | Nonblank, up to 150 characters                                                 |
| `notes`                    | string or null | Optional | Nonblank, up to 2000 characters                                                |
| `allocations`              | object[]       | Optional | Defaults to an empty list on create. Replaces all splits on edit or correction |
| `allocations[].purchaseId` | UUID           | Required | Distinct open purchase of the same vendor and branch                           |
| `allocations[].amount`     | decimal string | Required | Positive, up to 2 decimal places. Cannot exceed outstanding or available funds |

```http
PATCH /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009
```

```json
{
  "version": 1,
  "reason": "Bank slip received",
  "paymentMethod": "bank_transfer",
  "reference": "TX-84023"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "status": "pending_approval",
    "version": 2,
    "paymentMethod": "bank_transfer",
    "reference": "TX-84023",
    "allocatedAmount": "0.00"
  }
}
```

**Errors** 400 for no change, 409 for approved or legacy payments.

## Resubmit payment

`POST /api/vendor-payments/:id/submit`

**Permission** `vendor_payment:submit` + `vendor:view` · **Roles** DATA_OPERATOR

With or without prior edits, resubmit a rejected payment for manager review. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the payment    |
| `version`            | integer | Required | Current document version from GET |

```http
POST /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/submit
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
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "status": "pending_approval",
    "version": 3,
    "allocatedAmount": "0.00"
  }
}
```

**Errors** 409 unless rejected and allocations remain valid.

## Approve payment

`POST /api/vendor-payments/:id/approve`

**Permission** `vendor_payment:approve` + `vendor:view` · **Roles** MANAGER

Post the pending payment and apply its requested allocations. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the payment    |
| `version`            | integer | Required | Current document version from GET |

```http
POST /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/approve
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
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "status": "approved",
    "version": 2,
    "allocatedAmount": "30000.00",
    "availableAdvance": "2000.00",
    "approvalMode": "manual"
  }
}
```

**Errors** 409 if the document is no longer pending approval or the outstanding amount changed.

## Reject payment

`POST /api/vendor-payments/:id/reject`

**Permission** `vendor_payment:reject` · **Roles** MANAGER

Reject a pending payment without posting funds. **Required** `version`.

### Request

| Path / header / JSON | Type    | Presence | Rules                             |
| -------------------- | ------- | -------- | --------------------------------- |
| `id`                 | UUID    | Required | Path parameter for the payment    |
| `version`            | integer | Required | Current document version from GET |
| `reason`             | string  | Required | Nonblank, up to 500 characters    |

```http
POST /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/reject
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
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "status": "rejected",
    "version": 2,
    "rejectionReason": "Invoice number needs verification",
    "allocatedAmount": "0.00"
  }
}
```

**Errors** 409 if the document is no longer pending approval.

## List allocation history

`GET /api/vendor-payments/:id/allocations`

**Permission** `vendor_payment:history` · **Roles** OWNER, MANAGER

Review allocation rows including reversals and release after a return.

### Request

| Path / query | Type    | Presence | Rules                          |
| ------------ | ------- | -------- | ------------------------------ |
| `id`         | UUID    | Required | Path parameter for the payment |
| `page`       | integer | Optional | Positive, default 1            |
| `limit`      | integer | Optional | 1–100, default 20              |

```http
GET /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/allocations?limit=10
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "createdAt": "2026-02-04T09:15:00.000Z",
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "amount": "30000.00",
      "paymentVersion": 2,
      "purchaseReturnId": null,
      "reversalOf": null,
      "createdBy": "51b786a2-2b19-4e38-a8c2-000000000012"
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

**Errors** 400 for invalid pagination, 404 if payment unavailable.

## List payment corrections

`GET /api/vendor-payments/:id/corrections`

**Permission** `vendor_payment:history` · **Roles** OWNER, MANAGER

Compare approved payment snapshots and versions.

### Request

| Path / query | Type    | Presence | Rules                          |
| ------------ | ------- | -------- | ------------------------------ |
| `id`         | UUID    | Required | Path parameter for the payment |
| `page`       | integer | Optional | Positive, default 1            |
| `limit`      | integer | Optional | 1–100, default 20              |

```http
GET /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/corrections?page=1
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000008",
      "createdAt": "2026-02-04T09:15:00.000Z",
      "correctedBy": "51b786a2-2b19-4e38-a8c2-000000000012",
      "reason": "Receipt corrected",
      "previousValues": {
        "amount": "32000.00"
      },
      "newValues": {
        "amount": "33000.00"
      },
      "previousVersion": 2,
      "newVersion": 3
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

**Errors** 400 for invalid pagination, 404 if payment unavailable.

## Allocate advance

`POST /api/vendor-payments/:id/allocations`

**Permission** `vendor_payment:allocate` + `vendor:view` · **Roles** MANAGER

Add allocations to an approved payment. Leave existing splits intact. **Required** `version`.

### Request

| Path / header / JSON       | Type           | Presence | Rules                                                                          |
| -------------------------- | -------------- | -------- | ------------------------------------------------------------------------------ |
| `id`                       | UUID           | Required | Path parameter for the payment                                                 |
| `version`                  | integer        | Required | Current document version from GET                                              |
| `allocations`              | object[]       | Required | Nonempty. Total cannot exceed availableAdvance                                 |
| `allocations[].purchaseId` | UUID           | Required | Distinct open purchase of the same vendor and branch                           |
| `allocations[].amount`     | decimal string | Required | Positive, up to 2 decimal places. Cannot exceed outstanding or available funds |

```http
POST /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/allocations
```

```json
{
  "version": 2,
  "allocations": [
    {
      "purchaseId": "51b786a2-2b19-4e38-a8c2-000000000006",
      "amount": "2000.00"
    }
  ]
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "status": "approved",
    "version": 3,
    "allocatedAmount": "32000.00",
    "availableAdvance": "0.00"
  }
}
```

**Errors** 400 for empty or repeated allocations, 409 for insufficient advance or purchase balance.

## Correct payment

`POST /api/vendor-payments/:id/corrections`

**Permission** `vendor_payment:correct` + `vendor:view` · **Roles** OWNER, MANAGER

Revise an approved payment. Changing amount or date reverses and replaces its posting. Supply a reason and at least one change. **Required** `version`.

### Request

| Path / header / JSON       | Type           | Presence | Rules                                                                          |
| -------------------------- | -------------- | -------- | ------------------------------------------------------------------------------ |
| `id`                       | UUID           | Required | Path parameter for the payment                                                 |
| `version`                  | integer        | Required | Current document version from GET                                              |
| `reason`                   | string         | Required | Nonblank, up to 500 characters                                                 |
| `amount`                   | decimal string | Optional | Positive, up to 12 integer and 2 fractional digits                             |
| `paymentMethod`            | string         | Optional | cash, bank_transfer, card, cheque or other                                     |
| `paymentDate`              | timestamp      | Optional | Nonfuture ISO 8601 with seconds and timezone. Defaults to now on create        |
| `reference`                | string or null | Optional | Nonblank, up to 150 characters                                                 |
| `notes`                    | string or null | Optional | Nonblank, up to 2000 characters                                                |
| `allocations`              | object[]       | Optional | Defaults to an empty list on create. Replaces all splits on edit or correction |
| `allocations[].purchaseId` | UUID           | Required | Distinct open purchase of the same vendor and branch                           |
| `allocations[].amount`     | decimal string | Required | Positive, up to 2 decimal places. Cannot exceed outstanding or available funds |

```http
POST /api/vendor-payments/51b786a2-2b19-4e38-a8c2-000000000009/corrections
```

```json
{
  "version": 2,
  "reason": "Receipt corrected",
  "amount": "33000.00"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000009",
    "status": "approved",
    "version": 3,
    "allocatedAmount": "30000.00",
    "availableAdvance": "3000.00",
    "amount": "33000.00"
  }
}
```

**Errors** 400 for no change, 409 unless approved with sufficient funds.
