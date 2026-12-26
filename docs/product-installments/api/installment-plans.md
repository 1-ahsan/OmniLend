# Installment plans — HTTP API

[Common contract](../README.md#http-contract) · [Access beyond the route grant](../technical/authorization-rbac.md) · [Router](../../../services/api/src/modules/product-installment/presentation/routers/InstallmentPlanRouter.js) · [Controller](../../../services/api/src/modules/product-installment/presentation/controllers/InstallmentPlanController.js)

| Method and path | Route grant | Result in `data` |
| --- | --- | --- |
| `POST /api/product/:productId/installment-plans` | `installment-plan:create` | New pending or automatically approved plan |
| `GET /api/product/:productId/installment-plans` | `installment-plan:view` | Visible plans, newest creation first then ID |
| `GET /api/installment-plans/pending` | `installment-plan:view` | Manager queue with total and plans |
| `GET /api/installment-plans/:id` | `installment-plan:view` | Visible plan |
| `PUT /api/installment-plans/:id` | `installment-plan:update` | Pending replacement or new pending copy |
| `DELETE /api/installment-plans/:id` | `installment-plan:delete` | Removed plan |
| `PATCH /api/installment-plans/:id/approve` | `installment-plan:approve` | Approved plan |
| `PATCH /api/installment-plans/:id/reject` | `installment-plan:reject` | Rejected plan |

## Configuration

POST and PUT require all four fields. Example for either request

```json
{"name":"Standard 12","baseAmount":"24000.00","monthlyInstallment":"2100.50","noOfInstallments":12}
```

Name must be a string of 1–150 Unicode code points after trimming. Both amounts must be positive. Count must be an integer number between 1 and 2147483647. See [precision rules](../technical/calculation-rules.md). Extra properties are ignored. The URL selects the product on creation. PUT cannot move the plan, set approval or supply a new creator.

The normal row contains `id`, `tenantId`, `productId`, the four configuration fields, `createdBranchId`, `createdByUserId`, `approvalStatus`, `approvedByUserId`, `approvedAt`, `rejectionReason`, `createdAt` and `updatedAt`. Origin and decision fields can be null. Amounts are decimal strings with the default PostgreSQL numeric parser. A product list returns an unpaged array, including visible plans on inactive products.

## Manager queue

`GET /api/installment-plans/pending?actionable=true&page=1&limit=20` is a manager-only read. It requires view plus approve or reject. `actionable` accepts literal true or false and defaults to false. True additionally requires approve. Both modes return pending plans in the assigned branch, including inactive parents, ordered by oldest update then ID. The flag changes access, not the result predicate.

Paging is optional. Supply either key to enable defaults of 1 and 20. Positive decimal strings without leading zeros may contain up to nine digits. Limit cannot exceed 100. Without paging omit `pagination`. Each queue item includes ID, name, product ID and name, amounts, count, approval status, creator user ID and full name, creation and update times in camelCase. The creator name can be null.

```json
{"success":true,"data":{"totalPending":0,"plans":[],"pagination":{"page":1,"limit":20,"total":0,"totalPages":0}}}
```

## Decisions and removal

Approve and DELETE need no body. Reject requires a nonblank string, stored trimmed.

```json
{"rejectionReason":"Please confirm the monthly amount."}
```

Decisions require pending status or return 409. Approval records approver and time. Rejection stores the reason and clears approval fields. The audit identifies the rejecting user. A rejected plan can return to pending through a full PUT.

An unused plan is updated in place. A sale-linked plan yields 201 with a message and `data.copiedFrom` pointing to the original. Switch to the returned ID. Creation and copying require an active product. Deleting a sale-linked plan returns 409. [Lifecycle and access](../technical/business-rules.md#plan-lifecycle) determine which other edits can proceed.
