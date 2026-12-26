# Transactions, dependencies and audit

[Module](../README.md) · [Shared transaction guide](../../shared-services/technical/transactions.md) · [Tenant lifecycle](../../organization-management/technical/module-integration.md#locking-and-competing-work)

## Lock order

[PostgresUnitOfWork](../../../services/api/src/config/PostgresUnitOfWork.js) begins, commits or rolls back and releases the client. Catalogue writes pass the same client to their audit operations. A failed required audit aborts the write. Internal [product creation](../../../services/api/src/modules/product-installment/application/usecases/product/CreateProduct.js) can join a supplied transaction.

| Operation and sequence | Order inside the transaction |
| --- | --- |
| [Product maintenance](../diagrams/sequence/product-write.drawio) | Eligible tenant FOR SHARE. Insert or lock the tenant product FOR UPDATE before merging validated fields. Audit and commit. Product reads use tenant-qualified queries without these write locks. |
| [Product retirement](../diagrams/sequence/product-retirement.drawio) | Same tenant then product lock. Test references across all branches, deactivate or delete, audit and commit. A later restrictive FK failure aborts physical deletion with 409. |
| [Plan creation and decision](../diagrams/sequence/plan-review.drawio) | Eligible tenant FOR SHARE, user and operation grant FOR SHARE, then non-owner employee and branch FOR SHARE. Resolve parent, lock product FOR UPDATE, then lock an existing plan FOR UPDATE. Check access and state before deciding. |
| [Plan replacement](../diagrams/sequence/plan-replacement.drawio) | Same order as decision. Check sale references after the locks. Copy used terms to a new pending row or update an unused row. Plan deletion likewise checks use and rejects a reference. |

[Plan coordination](../../../services/api/src/modules/product-installment/application/services/InstallmentPlanService.js#L31) first reads an item without a lock to discover its parent. It reloads the item under lock after locking the parent and checks the relationship again. The pending queue and other plan reads use the transactional actor check without the tenant write guard or product/plan update locks.

An active or trial undeleted tenant is required for writes. Tenant share locks conflict with tenant deletion while permitting concurrent catalogue writes on separate products. Different plans for one product serialize through the parent. Two pending decisions serialize and the second sees a non-pending row. An intervening edit can still change what a reviewer approves. See [PI-01](../implementation-issues.md#pi-01).

## Audit contract

[Product operations](../../../services/api/src/modules/product-installment/application/usecases/product/) use entity `PRODUCT`, tenant and actor with product ID. Creation records the new row, update records before and after. DELETE records the old row and either the inactive result or null. The events are `PRODUCT_CREATED`, `PRODUCT_UPDATED`, `PRODUCT_DEACTIVATED` and `PRODUCT_DELETED`. The last two mark `important: true`. Setting `isActive` by PUT uses the update event.

[Plan operations](../../../services/api/src/modules/product-installment/application/usecases/installment-plan/) use entity `installment_plan`, tenant, actor, actor branch or null, row ID and product ID metadata. Their audit actions are as follows.

| Action | Evidence |
| --- | --- |
| `installment_plan_created` | New pending row. Copy includes the original ID in metadata. |
| `installment_plan_approved` | Pending and approved rows. Automatic approval adds `automatic: true`. |
| `installment_plan_rejected` | Pending and rejected rows, including the reason. |
| `installment_plan_updated` | Before and after. Financial field changes set important. Copy logs creation plus update against the new ID with `copiedFrom`. |
| `installment_plan_deleted` | Old row and null result, marked important. |

[Shared audit](../../shared-services/technical/audit-logging.md) handles persistence. No direct notification delivery is invoked by these operations. A pending badge comes from the queue.

## Procurement and inventory

[Purchases](../../procurement-inventory/api/purchases.md) use [active tenant products ordered by ID under shared locks](../../../services/api/src/modules/procurement/purchase/infrastructure/postgres-purchase-repository.js#L113). The check applies to item replacement, submission and approval. Deactivation can therefore block approval of a pending purchase. No product edit changes historical unit costs.

[Serialized inventory](../../procurement-inventory/api/inventory.md), [returns](../../procurement-inventory/api/purchase-returns.md) and [stock transfers](../../procurement-inventory/api/stock-transfers.md) maintain separate unit and quantity history. [Stock receipt checks](../../../services/api/src/modules/inventory/serialized-stock/infrastructure/postgres-inventory-repository.js#L55) and [transfer product checks](../../../services/api/src/modules/inventory/stock-transfer/infrastructure/postgres-stock-transfer-repository.js#L91) use active products. Inactivation does not erase stock or move units. The [dependency ERD](database-design.md#dependent-records) shows why old references matter.

## Sale Draft boundary

The [Sale Draft contract](../../../services/api/src/modules/sales/sale-draft/README.md) and [input allowlist](../../../services/api/src/modules/sales/sale-draft/domain/SaleDraft.js#L3) manage a buyer and guarantors. [Participation limits](../../organization-policies/technical/module-integration.md#sale-draft-participation) apply to identities. No draft line selects a product or a plan. Saving a draft does not reserve a plan or invoke the sale-item usage guard.

Actual `sale_items` references protect plan terms. The FK enforces tenant and product agreement. It cannot by itself ensure a future sale writer chose an active product and approved terms. Such a writer would need to revalidate and lock its selected records through commit. This is a future integration requirement.
