# Shared service integration

## Registration and responsibilities

[app.js](../../../services/api/src/app.js) mounts the [notification router](../../../services/api/src/shared/notifications/presentation/routers/notificationRouter.js) behind authenticate. The router adds authorize("notification:own"). The [composition root](../../../services/api/src/shared/notifications/index.js) injects one PostgresNotificationRepository into NotificationService and the four inbox use cases. NotificationController passes req.user and only the relevant query or path ID to those cases. [INotificationRepository](../../../services/api/src/shared/notifications/domain/repositories/INotificationRepository.js) separates creation, listing, counting and read updates.

Business modules receive auditLogService and notificationService independently. The audit service does not call the notification service. A producer selects recipients, builds the payload, chooses its delivery key and decides whether a missing recipient is fatal. See [account security](../../system-foundations/technical/module-integration.md) and [procurement integration](../../procurement-inventory/technical/module-integration.md).

## Representative producers

| Producer | Audit and audience decisions |
| --- | --- |
| [AccountEvents](../../../services/api/src/system-foundations/users/Application/AccountEvents.js) | Important account actions. Manager account events with notify enabled and operator resets target active undeleted tenant owners. Operator reset uses the audit ID in its key. |
| [EmployeeEvents](../../../services/api/src/modules/organization-management/employee/application/services/EmployeeEvents.js) | employee.* snapshots. Owners plus eligible managers with employee:view in selected branches. Transfers select both branches. Manager changes normally select owners. transfer_failed omits the notification actor. Ordinary updates are not important. |
| [BranchMutation](../../../services/api/src/modules/organization-management/branch/application/usecases/branches/BranchMutation.js) | A no-op returning the original object skips recording. Ordinary updates are audited. Other actions are important and notify selected owners when present. |
| [Participation policy](../../../services/api/src/modules/organization-policies/application/usecases/participation/PublishParticipationLimits.js) | participation-limit.created, updated or reset. Important audit with previous and new versions. Active undeleted owners with participation-limit:view receive alerts when present. |
| [PurchaseService](../../../services/api/src/modules/procurement/purchase/application/services/PurchaseService.js) | purchase.* audit. Submissions can target eligible branch managers with purchase:approve. Receipt and correction alerts target owners. An unavailable original operator can be skipped. The approved audit and the operator's approved alert differ in importance. |
| [VendorPaymentService](../../../services/api/src/modules/procurement/vendor-ledger/application/services/VendorPaymentService.js) | Corrected, approved, auto-approved and allocated payment events are important. Versioned keys distinguish audiences. Missing mandatory recipients or short inserts cause conflicts. |
| [PurchaseReturnService](../../../services/api/src/modules/procurement/purchase-return/application/services/PurchaseReturnService.js) | Approved returns also record inventory, ledger and allocation reconciliation. Owner messages include released advance. An unavailable operator can be skipped. |
| [StockTransferService](../../../services/api/src/modules/inventory/stock-transfer/application/services/StockTransferService.js) | Important transfer events. At least one eligible owner is required. Managers of the two involved branches are also selected. Actor normally excluded except owner or discrepancy. A short insertion fails. |
| [Product deletion](../../../services/api/src/modules/product-installment/application/usecases/product/DeleteProduct.js) | PRODUCT_DELETED or PRODUCT_DEACTIVATED includes important metadata. The audit call alone does not send an alert. |
| [Person corrections](../../../services/api/src/modules/identity/person/application/services/PersonCorrectionService.js) | State and version snapshots omit proposed profile values. Branch withdrawal records audit events separately from the branch notice. |
| [Draft module](../../../services/api/src/modules/sales/sale-draft/sale-draft.module.js) | Uses a dedicated audit repository. Its disposable history has a different retention boundary from central audit_logs. |

Vendor changes, installment plan operations, inventory receipts, identity establishment and policy changes also call audit services. These examples are not an exhaustive event catalog.

## Regression definitions

| Source | Behavior covered by definitions |
| --- | --- |
| [notifications.test.js](../../../services/api/test/notifications.test.js) | Authentication, missing creation route, invalid input, caller rollback, direct SQL scope rejection, platform privacy, concurrent keyed delivery, mixed recipients, filters, stable read timestamps, counts, boolean importance and migration rollback |
| [account-lifecycle.test.js](../../../services/api/test/account-lifecycle.test.js) | Credential-free audit events, rollback and platform self-service |
| [purchase-management.test.js](../../../services/api/test/purchase-management.test.js) and [purchase-concurrency.js](../../../services/api/test/purchase-concurrency.js) | Injected receipt, audit and notification failures, competing writes and branch lifecycle |
| [vendor-ledger.js](../../../services/api/test/vendor-ledger.js) and [purchase-return-management.test.js](../../../services/api/test/purchase-return-management.test.js) | Payment and allocation serialization, reversal and failed return writes |
| [stock-transfer-management.test.js](../../../services/api/test/stock-transfer-management.test.js) | Reservation audit failure and resolution notification rollback |
| [participation-limits.js](../../../services/api/test/participation-limits.js) and [participation-concurrency.js](../../../services/api/test/participation-concurrency.js) | Atomic policy publication, competing writes and branch cleanup |
| [product-management.test.js](../../../services/api/test/product-management.test.js) and [person-corrections.js](../../../services/api/test/person-corrections.js) | Audit failure rollback and mandatory sensitive-read audit |

The table records source coverage. It makes no claim about a particular test run or deployed database.
