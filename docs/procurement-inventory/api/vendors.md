# BE-V1 — Vendor management

Maintain the tenant’s shared supplier directory. Use [vendor ledger](vendor-ledger.md) for balances and payments.

## Endpoint summary

| Action                                  | Method and path                     | Permission          | Allowed roles                 |
| --------------------------------------- | ----------------------------------- | ------------------- | ----------------------------- |
| [Search vendors](#search-vendors)       | `GET /api/vendors`                  | `vendor:view`       | OWNER, MANAGER, DATA_OPERATOR |
| [Get vendor](#get-vendor)               | `GET /api/vendors/:id`              | `vendor:view`       | OWNER, MANAGER, DATA_OPERATOR |
| [Create vendor](#create-vendor)         | `POST /api/vendors`                 | `vendor:create`     | OWNER, MANAGER                |
| [Update vendor](#update-vendor)         | `PUT /api/vendors/:id`              | `vendor:update`     | OWNER, MANAGER                |
| [Deactivate vendor](#deactivate-vendor) | `PATCH /api/vendors/:id/deactivate` | `vendor:deactivate` | OWNER, MANAGER                |
| [Reactivate vendor](#reactivate-vendor) | `PATCH /api/vendors/:id/reactivate` | `vendor:reactivate` | OWNER, MANAGER                |

## Scenario-to-endpoint mapping

| Scenario | Call order | Decision and recovery |
| --- | --- | --- |
| BE-V1-01 | `GET /api/vendors` → `GET /api/vendors/:id` | Refine the search if empty. Invalid filters give 400. An unavailable selection gives 404. |
| BE-V1-02 | `GET /api/vendors` → `POST /api/vendors` | Check possible matches first. Correct invalid contact or tax details after 400. |
| BE-V1-03 | `GET /api/vendors/:id` → `PUT /api/vendors/:id` | Send only editable changes. Protected fields, including the assigned code, or an empty edit give 400. |
| BE-V1-04 | `GET /api/vendors/:id` → `PATCH /api/vendors/:id/deactivate` or `PATCH /api/vendors/:id/reactivate` | Choose the action from the current status. Repeating that status gives 409. |

## Request conventions

- Send `Authorization: Bearer <access-token>` on every request. The session supplies the tenant and actor. Both role and permission are required.
- **Examples** Each request stands alone. Send JSON bodies with `Content-Type: application/json`. Responses show the actual envelope with selected record fields. Nested fields are required only when their parent is supplied. Lists return `data[]` and `pagination` even when empty.
- **Common errors** 400 for malformed fields or IDs, 401 for an invalid session, 403 for denied access and 404 for an unavailable record. Application errors use `{"message":"Vendor not found"}`. Authentication errors may also include `success: false`.

[Frontend integration](../technical/frontend-integration.md) · [Business rules](../technical/business-rules.md) · [Module integration](../technical/module-integration.md) · [Conceptual use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/procurement-inventory/use-cases/vendors.md)

## Search vendors

`GET /api/vendors`

**Permission** `vendor:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Find a supplier before creating a new one.

### Request

| Path / query | Type    | Presence | Rules                                                     |
| ------------ | ------- | -------- | --------------------------------------------------------- |
| `q`          | string  | Optional | Name, code, contact person or phone, up to 100 characters |
| `status`     | string  | Optional | all (default), active or inactive                         |
| `page`       | integer | Optional | Positive, default 1                                       |
| `limit`      | integer | Optional | 1–100, default 20                                         |

```http
GET /api/vendors?q=Atlas&status=active&limit=10
```

### Response · 200 OK

```json
{
  "data": [
    {
      "id": "51b786a2-2b19-4e38-a8c2-000000000001",
      "vendorCode": "VND-000042",
      "name": "Atlas Electronics",
      "contactPerson": "Sara Khan",
      "phone": "03001234567",
      "address": "12 Main Market, Lahore",
      "isActive": true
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

**Errors** 400 for invalid status or pagination.

## Get vendor

`GET /api/vendors/:id`

**Permission** `vendor:view` · **Roles** OWNER, MANAGER, DATA_OPERATOR

Load the tenant vendor and its contact details.

### Request

| Path / query | Type | Presence | Rules                         |
| ------------ | ---- | -------- | ----------------------------- |
| `id`         | UUID | Required | Path parameter for the vendor |

```http
GET /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000001",
    "vendorCode": "VND-000042",
    "name": "Atlas Electronics",
    "contactPerson": "Sara Khan",
    "phone": "03001234567",
    "address": "12 Main Market, Lahore",
    "isActive": true,
    "tenantId": "51b786a2-2b19-4e38-a8c2-000000000011",
    "city": "Lahore",
    "email": null,
    "alternatePhone": null,
    "cnicNtn": null,
    "notes": null,
    "createdBy": "51b786a2-2b19-4e38-a8c2-000000000012",
    "createdAt": "2026-02-04T09:15:00.000Z",
    "updatedAt": "2026-02-04T09:15:00.000Z"
  }
}
```

**Errors** 400 for an invalid UUID, 404 if the vendor is unavailable.

## Create vendor

`POST /api/vendors`

**Permission** `vendor:create` · **Roles** OWNER, MANAGER

The server assigns the vendor code.

### Request

| Path / header / JSON | Type           | Presence | Rules                                                                                       |
| -------------------- | -------------- | -------- | ------------------------------------------------------------------------------------------- |
| `name`               | string         | Required | Nonblank, up to 150 characters                                                              |
| `contactPerson`      | string         | Required | Nonblank, up to 150 characters                                                              |
| `phone`              | string         | Required | Up to 30 characters. Optional leading + and 10–15 digits after stripping spaces and hyphens |
| `address`            | string         | Required | Nonblank, up to 500 characters                                                              |
| `alternatePhone`     | string or null | Optional | Same format as phone                                                                        |
| `email`              | string or null | Optional | Valid email, up to 255 characters, stored lowercase                                         |
| `city`               | string or null | Optional | Up to 100 characters                                                                        |
| `cnicNtn`            | string or null | Optional | Up to 30 characters, 7, 8 or 13 digits after normalization                                  |
| `notes`              | string or null | Optional | Up to 2000 characters                                                                       |

```http
POST /api/vendors
```

```json
{
  "name": "Atlas Electronics",
  "contactPerson": "Sara Khan",
  "phone": "03001234567",
  "address": "12 Main Market, Lahore"
}
```

### Response · 201 Created

```json
{
  "message": "Vendor created successfully.",
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000001",
    "vendorCode": "VND-000042",
    "name": "Atlas Electronics",
    "contactPerson": "Sara Khan",
    "phone": "03001234567",
    "address": "12 Main Market, Lahore",
    "isActive": true
  }
}
```

**Errors** 400 for an invalid phone, email, CNIC/NTN or protected field.

## Update vendor

`PUT /api/vendors/:id`

**Permission** `vendor:update` · **Roles** OWNER, MANAGER

Send at least one editable field. Clear optional fields with null. Omitted values stay unchanged.

### Request

| Path / header / JSON | Type           | Presence | Rules                                                                                       |
| -------------------- | -------------- | -------- | ------------------------------------------------------------------------------------------- |
| `id`                 | UUID           | Required | Path parameter for the vendor                                                               |
| `name`               | string         | Optional | Nonblank, up to 150 characters                                                              |
| `contactPerson`      | string         | Optional | Nonblank, up to 150 characters                                                              |
| `phone`              | string         | Optional | Up to 30 characters. Optional leading + and 10–15 digits after stripping spaces and hyphens |
| `address`            | string         | Optional | Nonblank, up to 500 characters                                                              |
| `alternatePhone`     | string or null | Optional | Same format as phone                                                                        |
| `email`              | string or null | Optional | Valid email, up to 255 characters, stored lowercase                                         |
| `city`               | string or null | Optional | Up to 100 characters                                                                        |
| `cnicNtn`            | string or null | Optional | Up to 30 characters, 7, 8 or 13 digits after normalization                                  |
| `notes`              | string or null | Optional | Up to 2000 characters                                                                       |

```http
PUT /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001
```

```json
{
  "city": "Lahore"
}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000001",
    "vendorCode": "VND-000042",
    "name": "Atlas Electronics",
    "contactPerson": "Sara Khan",
    "phone": "03001234567",
    "address": "12 Main Market, Lahore",
    "isActive": true,
    "city": "Lahore"
  }
}
```

**Errors** 400 for an invalid phone, email, CNIC/NTN or protected field or an empty update.

## Deactivate vendor

`PATCH /api/vendors/:id/deactivate`

**Permission** `vendor:deactivate` · **Roles** OWNER, MANAGER

Block new purchases while keeping transaction history.

### Request

| Path / header / JSON | Type | Presence | Rules                         |
| -------------------- | ---- | -------- | ----------------------------- |
| `id`                 | UUID | Required | Path parameter for the vendor |

Omit the body or send an empty object.

```http
PATCH /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001/deactivate
```

```json
{}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000001",
    "vendorCode": "VND-000042",
    "name": "Atlas Electronics",
    "contactPerson": "Sara Khan",
    "phone": "03001234567",
    "address": "12 Main Market, Lahore",
    "isActive": false
  }
}
```

**Errors** 400 for extra fields, 409 if already inactive.

## Reactivate vendor

`PATCH /api/vendors/:id/reactivate`

**Permission** `vendor:reactivate` · **Roles** OWNER, MANAGER

Allow new purchases again.

### Request

| Path / header / JSON | Type | Presence | Rules                         |
| -------------------- | ---- | -------- | ----------------------------- |
| `id`                 | UUID | Required | Path parameter for the vendor |

Omit the body or send an empty object.

```http
PATCH /api/vendors/51b786a2-2b19-4e38-a8c2-000000000001/reactivate
```

```json
{}
```

### Response · 200 OK

```json
{
  "data": {
    "id": "51b786a2-2b19-4e38-a8c2-000000000001",
    "vendorCode": "VND-000042",
    "name": "Atlas Electronics",
    "contactPerson": "Sara Khan",
    "phone": "03001234567",
    "address": "12 Main Market, Lahore",
    "isActive": true
  }
}
```

**Errors** 400 for extra fields, 409 if already active.
