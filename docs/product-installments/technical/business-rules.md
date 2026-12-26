# Catalogue and plan lifecycle

[Products](../api/products.md) · [Plans](../api/installment-plans.md) · [Authority](authorization-rbac.md)

## Product identity and retirement

The product UUID identifies a shared entry within its tenant. Name, company and model are descriptive. No uniqueness rule prevents two entries with identical labels. There is no separate category resource, category FK, SKU generator or model hierarchy. A category-like key inside `modelAttributes` is unstructured metadata. Search covers name, company and model only.

A product defaults to active. An inactive record remains visible unless filtered out. Availability does not measure stock or reserve serialized units. Product edits can change shared labels even when earlier records refer to the ID.

[Deletion](../../../services/api/src/modules/product-installment/application/usecases/product/DeleteProduct.js) examines [all seven dependency sets](../../../services/api/src/modules/product-installment/infrastructure/repositories/PostgresProductRepository.js#L164) across the tenant. Any plan regardless of status, sale line, purchase line, branch inventory row even at zero quantity, return unit, serialized unit or transfer item causes deactivation. No check limits this to unresolved obligations. Without a match the row is physically deleted. A final restrictive FK may prevent deletion.

A second DELETE on a still-referenced inactive row can record another deactivation. If all references disappear, a later DELETE can remove it. PUT can restore availability of a retained row. There is no recovery operation for a physically removed row.

## Plan lifecycle

| Action | Required business state | Effect |
| --- | --- | --- |
| Operator creates | Active parent | Pending, owned by the operator in their branch |
| Manager or owner creates | Active parent and approval permission | Insert pending then approve in the same transaction. Missing approval permission rolls back creation. |
| Approve pending | Authorized decision maker within scope | Approved, visible to eligible readers across the tenant |
| Reject pending | Same scope with rejection permission and reason | Rejected, visible to owner and origin branch |
| PUT unused | Editable plan, full valid terms | Same ID and creator, pending, prior decision cleared even on an identical submission |
| PUT used | Editable plan, active parent | Separate pending plan attributed to the editor and their current branch, if any. Original unchanged. |
| DELETE | Editable and unused | Physically removed. No archive state. |

[Creation](../../../services/api/src/modules/product-installment/application/usecases/installment-plan/CreateInstallmentPlan.js) is the only automatic approval path. An owner-created plan has no originating branch. After an owner update, a pending plan with no branch requires owner review by ID. No global owner queue is mounted. No separate plan activation, date window or resubmit action exists.

[Usage](../../../services/api/src/modules/product-installment/infrastructure/repositories/PostgresInstallmentPlanRepository.js#L87) means a matching sale item, irrespective of sale status. Any edit of a used plan copies it, including a name-only edit. The copy does not supersede or withdraw the original. Both may eventually be approved. Copy provenance is returned and audited without a parent-version column.

An inactive product blocks creation and copy. It does not itself block listing, in-place edits, pending decisions or removal. Approval is independent of the product's current availability. See [open lifecycle decisions](../implementation-issues.md).
