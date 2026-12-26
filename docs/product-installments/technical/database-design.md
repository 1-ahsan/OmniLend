# Physical storage through migration 056

[Module index](../README.md) · [Catalogue ERD](../diagrams/entity-relationship/catalogue.drawio) · [Dependency ERD](../diagrams/entity-relationship/dependencies.drawio)

The diagrams project primary keys, selected columns and relevant foreign keys. Repeated parent boxes refer to one table. Unless indicated, product-related references include the tenant ID.

## Catalogue

- [001](../../../services/database/migrations/001_create_initial.js#L113) gives products a UUID primary key, tenant FK with restricted deletion and unique `(tenant_id,id)`. Name is mandatory varchar(180), company and model nullable varchar(120), description nullable text. Active defaults true. [013](../../../services/database/migrations/013_update_productStructure.js) adds JSONB object metadata with empty-object default and GIN index. No unique name, model or attribute keys across products.
- Installment plans have a UUID primary key and unique `(tenant_id,product_id,id)`. Name is mandatory varchar(150). Both `numeric(12,2)` amounts have nonnegative checks. The API requires positive values. Integer count must be positive. The original product FK was changed to cascade in 013. The API avoids deleting products with plans. A direct database delete has different consequences.
- 013 assigns existing plans approved status and changes the insertion default to pending. The check allows pending, approved and rejected. Nullable `created_branch_id` references the tenant branch with restricted deletion. Nullable creator and approver reference users. Approval timestamp and rejection reason are nullable. State and decision fields are coordinated in the service. There is no database rule coupling every decision field to status.
- [014](../../../services/database/migrations/014_add_product_installment_integrity.js) backfills missing approval timestamps from creation, adds tenant-aware user FKs and sets updated timestamps on updates of both tables. User deletion can clear the actor columns. The named simple FKs from 013 also remain because the drop statements use other names. Indexes cover tenant with origin branch, tenant with approval status, and creator separately.
- [015](../../../services/database/migrations/015_add_installment_plan_permissions.js) and [053](../../../services/database/migrations/053_product_permissions.js) supply the [role grants](authorization-rbac.md). The [shared audit design](../../shared-services/technical/audit-logging.md) covers audit storage and retrieval.

## Dependent records

| Source | Relationship and preservation |
| --- | --- |
| [001 sale lines](../../../services/database/migrations/001_create_initial.js#L273) | Required product and optional plan. Composite FK to the same tenant and product restricts plan deletion. A line does not enforce approval status. |
| [Purchase lines](../../../services/database/migrations/001_create_initial.js#L183) and [035](../../../services/database/migrations/035_purchase_management.js) | Required product and quantity. Unit cost belongs to the purchase. New writes require positive cost. |
| [Branch inventory](../../../services/database/migrations/001_create_initial.js#L348) and [033](../../../services/database/migrations/033_serialized_inventory_foundation.js) | Unique branch/product balance. Inventory units reference product and purchase line, including product and purchased quantity in the origin FK. |
| [041](../../../services/database/migrations/041_purchase_returns.js#L50) | Return units retain product ID and cost with an inventory-unit FK. Product consistency is checked through the origin records. There is no direct return-unit product FK. |
| [042](../../../services/database/migrations/042_stock_transfers.js#L39) | Transfer items require a product and positive requested quantity. One line per product and transfer. |
| [046](../../../services/database/migrations/046_sale_drafts.js) and [047](../../../services/database/migrations/047_sale_draft_participants.js) | Separate draft and participant storage without product or plan references. |

[054](../../../services/database/migrations/054_participation_limit_policies.js), [055](../../../services/database/migrations/055_tenant_identifiers.js) and [056](../../../services/database/migrations/056_subscription_payments.js) introduce no further catalogue columns. Use the existing migration chain. In particular, the product usage query assumes inventory, return and transfer tables exist.
