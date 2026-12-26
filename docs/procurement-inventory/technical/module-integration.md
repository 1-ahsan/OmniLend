# Module integration

[Express registration](../../../services/api/src/app.js) mounts authenticated routers. The ledger and vendor routers share /api/vendors. Payments use /api/vendor-payments. Router permissions and application checks both apply.

## Application-service permissions

- Creating, editing, resubmitting or approving a purchase requires `vendor:view`. Managers also need `purchase:approve` at creation. Only managers can create a vendor inline, which adds `vendor:create`. Automatic approval still checks the vendor.
- Ledger, balance, advance and outstanding reads require `vendor:view`. Payment creation, editing, resubmission, approval, allocation and correction also check it during funds validation. Manager creation adds `vendor_payment:approve`.
- Managers creating returns need `purchase_return:approve` as well as `purchase_return:create`.
- Only the originating operator can resubmit a rejection. Purchases and returns reuse their create permission. Payments require `vendor_payment:submit`. Editing requires the corresponding update permission only if the operator changes the record.

## Dependency map

| Entry point under services/api/src        | Application boundary and collaborators                                                                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| vendor/vendor.module.js                   | VendorService coordinates tenant authorization, vendor reads, writes and audit. Inline vendor creation accepts the purchase transaction client.             |
| inventory/inventory.module.js             | InventoryService exposes reads to controllers. Internal receipt, return, reserve, release, dispatch and receive operations use the caller’s client.         |
| purchase/purchase.module.js               | PurchaseService checks VendorService. Approval calls InventoryService.receiveUnits then VendorLedgerService.postReceipt. Correction calls postAdjustment.   |
| vendor-ledger/vendor-ledger.module.js     | VendorLedgerService supplies read and posting operations. VendorPaymentService validates payments, allocations and corrections and exposes reconcileReturn. |
| purchase-return/purchase-return.module.js | Approval rechecks pricing, calls returnUnits, reconcileReturn and postReturn, then records the decision.                                                    |
| stock-transfer/stock-transfer.module.js   | StockTransferService coordinates both branches, inventory transitions, inspection attempts and idempotent responses.                                        |

Application services and use cases live in application/services and application/usecases. Vendor Management currently keeps both directly in application. Domain code validates values and defines repository contracts. Infrastructure repositories execute SQL.

## Transaction boundaries

Financial writes use PostgresUnitOfWork. Lock the tenant FOR UPDATE, then the scoped branch FOR SHARE, then the relevant documents. Transfer writes lock both branches in ID order. Existing documents are version checked. Transfer replay lookup precedes the stale-version comparison.

Pass the same client through dependent operations, centralized AuditLogService calls and required notifications. A failed mandatory recipient lookup or incomplete notification can roll back the operation. Operator submissions alert eligible managers. Important financial changes reach owners. Transfer events record both branches and notify participants. Vendor maintenance records audit snapshots.

### Approval and rollback boundaries

Operator submission and later manager review are separate transactions. A failed review leaves the committed submission and its reservations or claims intact. Rejection is a successful decision with its own effects. Manager creation invokes approval on the creation client. If approval fails, creation also fails, including any inline vendor created for a purchase.

| Workflow | Work completed before commit |
| --- | --- |
| Purchase (BE-V2-01–04) | Reserve identifiers at submission. Approval checks for prior receipts, validates the vendor and products, saves and audits `approved`, then receives every unit. A count or total mismatch aborts the operation. Release reservations, save `received`, post the vendor credit and audit receipt before notifying recipients. Rejection releases identifiers. A correction records the prior values and posts any value adjustment in the correction transaction. |
| Payment (BE-V3-02–05) | Approval rechecks funds against locked purchases, saves `approved`, posts the debit and applies the requested splits. Rejection posts nothing. Later allocation and correction each have their own boundary. A failed replacement restores the previous effective postings and allocations. |
| Return (BE-V4-01–04) | Claim units during entry. Only a rejected return can be edited. Resubmission locks the purchase, rechecks prices and claims units again. Approval locks and reprices against the original purchase, marks the return approved, returns inventory, reconciles payments and posts the return debit. Record the decision and audit the inventory, ledger and reconciliation effects. Incomplete reconciliation aborts approval. Reading history or reconciliation later is independent. |

For purchases, `approved` is an intermediate audit state on the receipt path. The successful response is `received`. Do not issue a second receipt request or infer a separate approval queue from the list filter. Payment and return approvals instead finish in `approved`.

### Transfer actions and replay

Each transfer action commits separately. After locking and authorization, the service checks the saved request for the tenant, actor, operation and key. The comparison includes the transfer ID when present, body and acting branch. A matching retry returns the saved response before the version check. A changed request under that key gives 409. Purchase, payment and return creation instead reload the existing document on a matching replay. A conflicting key gives 409.

| Action | State and inventory effect |
| --- | --- |
| Request and decision (BE-I2-01–02) | `pending_approval` holds no stock. Rejection ends the request. Full approval reserves the selected source units. A failed approval leaves the pending request unchanged. |
| Dispatch or cancellation (BE-I2-03) | Only the destination can cancel while pending. Either involved manager can cancel an approved transfer and release reservations. Source dispatch moves reserved units to `IN_TRANSIT` and the transfer to `in_transit`. Cancellation then fails. |
| Inspection (BE-I2-04) | Record each accepted attempt. A match receives all units at destination. A discrepancy commits the attempt and `discrepancy` state with stock still in transit. Retry a lost response with the same key. Submit corrected observations as a new action. |
| Resolution (BE-I2-05) | Require the latest verified attempt, a reason and evidence for each unit. Reject unexpected or mismatched scans until reinspection. Apply all dispositions together. Missing units become `LOST` at source, damaged units become `DAMAGED` at destination and intact units become `AVAILABLE` there. Failure leaves the discrepancy open. |

### Notification audiences

The following audiences apply to successful actions before commit. If the original operator is no longer eligible for delivery, the service skips that audience. A missing mandatory audience or a short notification insert fails the write. Automatic approval uses the approval audience without a separate pending-review alert.

| Document | Submission and edits | Decisions and follow-up |
| --- | --- | --- |
| Purchase | Operator creation alerts eligible branch managers. Edits alert owners. Resubmission alerts both. | Receipt alerts owners. Manual approval also alerts the operator. Rejection alerts the operator. Corrections alert owners. |
| Payment | Operator creation alerts eligible branch managers. Pending edits and resubmissions alert managers and owners. Rejected edits alert owners. | Approval alerts owners and, for manual approval, the operator. Rejection alerts the operator. Allocation and correction alert owners. |
| Return | Operator submission and resubmission alert owners and eligible branch managers. Edits alert owners. | Rejection alerts owners and the operator. Approval alerts owners with released advance details and, for manual approval, the operator. |
| Transfer | Every action records an event and audit entry for the branch pair. Approval and cancellation of approved stock also audit reservation or release. | Require an eligible owner. Notify eligible owners and managers of both branches. Exclude the actor unless the actor is an owner or the result is a discrepancy. |

## Regression references

[Backend tests](../../../services/api/test/) include vendor-management.test.js, inventory-foundation.test.js, purchase-management.test.js, vendor-ledger.js, purchase-return-management.test.js and stock-transfer-management.test.js. Inspect inventory-concurrency.js, purchase-concurrency.js and purchase-return-concurrency.js for concurrency scenarios. Test presence alone does not establish a passing run.
