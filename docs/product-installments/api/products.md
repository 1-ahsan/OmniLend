# Products — HTTP API

[Common contract](../README.md#http-contract) · [Access](../technical/authorization-rbac.md) · [Router](../../../services/api/src/modules/product-installment/presentation/routers/ProductRouter.js) · [Controller](../../../services/api/src/modules/product-installment/presentation/controllers/ProductController.js)

| Method and path | Route grant | Result in `data` |
| --- | --- | --- |
| `POST /api/product` | `product:create` | Created product |
| `GET /api/product/:id` | `product:view` | One tenant product |
| `GET /api/product` | `product:view` | Array of products |
| `PUT /api/product/:id` | `product:update` | Merged product |
| `DELETE /api/product/:id` | `product:delete` | Deleted or deactivated product |

The [application mount](../../../services/api/src/app.js#L78) uses the singular `/api/product`. The plural examples in controller comments do not describe registered routes.

## Creation and editing

Example POST

```json
{"name":"Desk fan","company":"Example Works","model":"D40","description":"Table model","modelAttributes":{"speedLevels":3,"finish":"White"},"isActive":true}
```

[Field validation](../../../services/api/src/modules/product-installment/application/usecases/product/product-validation.js) takes a JSON object. Creation requires a nonblank `name` or legacy `cname`. If both occur they must agree before trimming. Maximum lengths count Unicode code points before trimming. NUL and unpaired surrogates are rejected.

| Field | Input and default |
| --- | --- |
| `name` | Up to 180 characters. Stored trimmed. |
| `company`, `model` | Up to 120 each. Absent on creation, blank or null becomes null. |
| `description` | Nullable text, no additional field length cap in the validator. Blank becomes null. |
| `isActive` | Boolean, default true. PUT can deactivate or reactivate. |
| `modelAttributes` | Object or JSON string encoding an object. Default empty object. Nested keys and values undergo character checks. Nonfinite numbers are invalid. |

PUT accepts a partial object with at least one recognized field. Omitted fields survive. Supplying attributes replaces the entire object. Unrecognized properties are ignored alongside valid fields. A category, SKU or price sent as a top-level property does not become a product field.

Example PUT to clear a description and withdraw availability

```json
{"description":null,"isActive":false}
```

## Directory and responses

GET collection supports `search` (trimmed, maximum 180 before trimming, literal case-insensitive substring of name, company or model), `isActive=true|false`, `page` and `limit`. Default includes both states. Sort is newest creation then descending ID. Without either paging key the entire match set returns. Supplying either enables positive decimal integers without leading zeros. Defaults are page 1, limit 20. Maximum page is 2147483647 and limit 100.

Product responses include a message. The [product object](../../../services/api/src/modules/product-installment/domain/entities/Product.js) exposes `id`, `tenantId`, the six canonical fields above and `createdAt`, `updatedAt`. List `count` is the returned length. Optional pagination is a sibling of `data`.

```json
{"success":true,"message":"Products retrieved successfully.","count":0,"data":[],"pagination":{"page":1,"limit":20,"total":0,"totalPages":0}}
```

DELETE uses no reason. Read top-level `outcome` (`deleted` or `deactivated`) and `deactivated`. The former returns the removed row, the latter the retained inactive row. See [reference checks](../technical/business-rules.md#product-identity-and-retirement). A restrictive foreign key can still yield 409. Missing IDs return 404.
