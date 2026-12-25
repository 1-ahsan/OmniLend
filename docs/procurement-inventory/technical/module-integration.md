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

## Regression references

[Backend tests](../../../services/api/test/) include vendor-management.test.js, inventory-foundation.test.js, purchase-management.test.js, vendor-ledger.js, purchase-return-management.test.js and stock-transfer-management.test.js. Inspect inventory-concurrency.js, purchase-concurrency.js and purchase-return-concurrency.js for concurrency scenarios. Test presence alone does not establish a passing run.
