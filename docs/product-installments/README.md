# Products and Installment Plans

Technical reference for the [API mounts](../../services/api/src/app.js#L77) and [module wiring](../../services/api/src/modules/product-installment/index.js) on development-v2 through migration 056. Products form a tenant-wide catalogue. Plans attach proposed payment terms to a product. Approval controls visibility. It does not create a sale, an agreement or a repayment schedule.

## Documentation map

| Guide | Coverage |
| --- | --- |
| [Products](api/products.md) | Five operations, four grants, identity, search and availability |
| [Installment plans](api/installment-plans.md) | Eight operations, six grants, pending queue, decisions and copies |
| [Business rules](technical/business-rules.md) · [Calculation rules](technical/calculation-rules.md) | State changes, precision and financial boundaries |
| [Authorization and RBAC](technical/authorization-rbac.md) | Grants, branch scope and creator restrictions |
| [Database design](technical/database-design.md) | Migrations and two physical ERDs |
| [Module integration](technical/module-integration.md) | Transactions, audit, dependencies and four sequences |
| [Frontend integration](technical/frontend-integration.md) | IMS forms, refresh and compatibility |
| [Implementation issues](implementation-issues.md) | Review evidence, risks and open decisions |

[Conceptual designs and scenario map](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/product-installments/README.md#design-map)

## HTTP contract

Send a Bearer access token and JSON. The server derives tenant and user from authentication. IDs use hyphenated UUIDs. Use the singular product path in the tables. Success carries `success: true` and `data`. POST returns 201. A plan replacement that creates a copy also returns 201. All other successes return 200, including DELETE. Clients should read `message` on errors without requiring a uniform `success` flag.

| Status | Meaning |
| --- | --- |
| 400 | Invalid ID, fields, paging, amount, count or missing rejection reason |
| 401 | Missing or invalid authentication. Product creation also checks actor identity explicitly. |
| 403 | Insufficient permission, scope, employment or tenant eligibility where checked |
| 404 | Missing product or plan, foreign tenant or hidden non-approved plan |
| 409 | Inactive product on plan creation or copy, non-pending decision, referenced plan or restrictive deletion conflict |
| 500 | Unexpected failure including unmapped storage errors. Reconcile state before retrying. |

See [central error handling](../../services/api/src/app.js#L88) and [shared services](../shared-services/README.md). No catalogue idempotency key or client revision check is implemented.
