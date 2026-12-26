# Procurement and inventory design

OmniLend supports six areas of work, from registering a supplier to resolving a shipment discrepancy. The [use case overview](diagrams/use-case/procurement-inventory-overview.drawio) shows how the roles interact.

## Business scope

Every scenario requires a signed-in actor with authority for the action and access to the relevant tenant and branch. A manager’s authority depends on the assigned branch. The vendor directory and inventory enquiries allow tenant-wide visibility.

Operators submit purchases, payments and returns for review. Authorized managers approve their own entries automatically. A rejection requires a reason. Only the originating operator may resubmit a rejected document, unchanged or after permitted edits. If the record has changed since review, check the latest details before continuing.

## Design map

| Area | Specification | Use cases | Activities | Lifecycle |
| --- | --- | --- | --- | --- |
| BE-V1 | [Vendors](use-cases/vendors.md) | [Actors](diagrams/use-case/vendor-management.drawio) | [Workflow](diagrams/activity/vendor-management.drawio) | [States](diagrams/state-machine/vendor-management.drawio) |
| BE-I1 | [Serialized inventory](use-cases/inventory.md) | [Actors](diagrams/use-case/inventory-management.drawio) | [Workflow](diagrams/activity/inventory-management.drawio) | [States](diagrams/state-machine/inventory-unit.drawio) |
| BE-V2 | [Purchases](use-cases/purchases.md) | [Actors](diagrams/use-case/purchase-management.drawio) | [Workflow](diagrams/activity/purchase-management.drawio) | [States](diagrams/state-machine/purchase-management.drawio) |
| BE-V3 | [Vendor ledger and payments](use-cases/vendor-ledger.md) | [Actors](diagrams/use-case/vendor-ledger-payments.drawio) | [Workflow](diagrams/activity/vendor-ledger-payments.drawio) | [States](diagrams/state-machine/vendor-payment.drawio) |
| BE-V4 | [Purchase returns](use-cases/purchase-returns.md) | [Actors](diagrams/use-case/purchase-returns.drawio) | [Workflow](diagrams/activity/purchase-returns.drawio) | [States](diagrams/state-machine/purchase-return.drawio) |
| BE-I2 | [Stock transfers](use-cases/stock-transfers.md) | [Actors](diagrams/use-case/stock-transfers.drawio) | [Workflow](diagrams/activity/stock-transfers.drawio) | [States](diagrams/state-machine/stock-transfer.drawio) |

## Scenario traceability

Open the linked system sequence diagram and select the page with the matching scenario ID. Page numbers follow the tab order in each file.

| Scenario | Goal | System sequence diagram | Page |
| --- | --- | --- | ---: |
| [BE-V1-01](use-cases/vendors.md#be-v1-01) | Find a supplier | [Vendors](diagrams/system-sequence/vendor-management.drawio) | 1 |
| [BE-V1-02](use-cases/vendors.md#be-v1-02) | Register a supplier | [Vendors](diagrams/system-sequence/vendor-management.drawio) | 2 |
| [BE-V1-03](use-cases/vendors.md#be-v1-03) | Maintain vendor details | [Vendors](diagrams/system-sequence/vendor-management.drawio) | 3 |
| [BE-V1-04](use-cases/vendors.md#be-v1-04) | Change purchasing eligibility | [Vendors](diagrams/system-sequence/vendor-management.drawio) | 4 |
| [BE-I1-01](use-cases/inventory.md#be-i1-01) | Check sellable stock | [Serialized inventory](diagrams/system-sequence/inventory-management.drawio) | 1 |
| [BE-I1-02](use-cases/inventory.md#be-i1-02) | Identify a serialized unit | [Serialized inventory](diagrams/system-sequence/inventory-management.drawio) | 2 |
| [BE-I1-03](use-cases/inventory.md#be-i1-03) | Trace movements | [Serialized inventory](diagrams/system-sequence/inventory-management.drawio) | 3 |
| [BE-V2-01](use-cases/purchases.md#be-v2-01) | Record a purchase | [Purchases](diagrams/system-sequence/purchase-management.drawio) | 1 |
| [BE-V2-02](use-cases/purchases.md#be-v2-02) | Review and receive | [Purchases](diagrams/system-sequence/purchase-management.drawio) | 2 |
| [BE-V2-03](use-cases/purchases.md#be-v2-03) | Revise and resubmit | [Purchases](diagrams/system-sequence/purchase-management.drawio) | 3 |
| [BE-V2-04](use-cases/purchases.md#be-v2-04) | Correct a receipt | [Purchases](diagrams/system-sequence/purchase-management.drawio) | 4 |
| [BE-V3-01](use-cases/vendor-ledger.md#be-v3-01) | Review vendor obligations | [Vendor ledger and payments](diagrams/system-sequence/vendor-ledger-payments.drawio) | 1 |
| [BE-V3-02](use-cases/vendor-ledger.md#be-v3-02) | Record a payment | [Vendor ledger and payments](diagrams/system-sequence/vendor-ledger-payments.drawio) | 2 |
| [BE-V3-03](use-cases/vendor-ledger.md#be-v3-03) | Decide and revise a payment | [Vendor ledger and payments](diagrams/system-sequence/vendor-ledger-payments.drawio) | 3 |
| [BE-V3-04](use-cases/vendor-ledger.md#be-v3-04) | Apply an advance | [Vendor ledger and payments](diagrams/system-sequence/vendor-ledger-payments.drawio) | 4 |
| [BE-V3-05](use-cases/vendor-ledger.md#be-v3-05) | Correct a payment | [Vendor ledger and payments](diagrams/system-sequence/vendor-ledger-payments.drawio) | 5 |
| [BE-V4-01](use-cases/purchase-returns.md#be-v4-01) | Select and submit units | [Purchase returns](diagrams/system-sequence/purchase-returns.drawio) | 1 |
| [BE-V4-02](use-cases/purchase-returns.md#be-v4-02) | Decide a return | [Purchase returns](diagrams/system-sequence/purchase-returns.drawio) | 2 |
| [BE-V4-03](use-cases/purchase-returns.md#be-v4-03) | Revise a rejected return | [Purchase returns](diagrams/system-sequence/purchase-returns.drawio) | 3 |
| [BE-V4-04](use-cases/purchase-returns.md#be-v4-04) | Trace financial effects | [Purchase returns](diagrams/system-sequence/purchase-returns.drawio) | 4 |
| [BE-I2-01](use-cases/stock-transfers.md#be-i2-01) | Request stock | [Stock transfers](diagrams/system-sequence/stock-transfers.drawio) | 1 |
| [BE-I2-02](use-cases/stock-transfers.md#be-i2-02) | Select and reserve units | [Stock transfers](diagrams/system-sequence/stock-transfers.drawio) | 2 |
| [BE-I2-03](use-cases/stock-transfers.md#be-i2-03) | Dispatch or cancel | [Stock transfers](diagrams/system-sequence/stock-transfers.drawio) | 3 |
| [BE-I2-04](use-cases/stock-transfers.md#be-i2-04) | Inspect delivery | [Stock transfers](diagrams/system-sequence/stock-transfers.drawio) | 4 |
| [BE-I2-05](use-cases/stock-transfers.md#be-i2-05) | Resolve a discrepancy | [Stock transfers](diagrams/system-sequence/stock-transfers.drawio) | 5 |
