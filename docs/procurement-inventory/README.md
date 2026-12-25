# OmniLend — Procurement and inventory

These guides cover 58 authenticated operations across six modules through migration 042. Start with [frontend integration](technical/frontend-integration.md) for shared request and response conventions.

| Module | API reference                                          | Detailed use cases                               | Routes | Migrations |
| ------ | ------------------------------------------------------ | ------------------------------------------------ | -----: | ---------- |
| BE-V1  | [Vendor management](api/vendors.md)                    | [BE-V1 scenarios](use-cases/vendors.md)          | 6      | 032        |
| BE-I1  | [Serialized inventory](api/inventory.md)               | [BE-I1 scenarios](use-cases/inventory.md)        | 5      | 033–034    |
| BE-V2  | [Purchases and approvals](api/purchases.md)            | [BE-V2 scenarios](use-cases/purchases.md)        | 9      | 035–036    |
| BE-V3  | [Vendor ledger and payments](api/vendor-ledger.md)     | [BE-V3 scenarios](use-cases/vendor-ledger.md)    | 15     | 037–040    |
| BE-V4  | [Purchase returns](api/purchase-returns.md)            | [BE-V4 scenarios](use-cases/purchase-returns.md) | 10     | 041        |
| BE-I2  | [Inter-branch stock transfers](api/stock-transfers.md) | [BE-I2 scenarios](use-cases/stock-transfers.md)  | 13     | 042        |

## Technical references

- [Business rules](technical/business-rules.md) covers eligibility, state changes and settlement.
- [Database design](technical/database-design.md) maps relationships, columns, constraints and indexes to migrations.
- [Module integration](technical/module-integration.md) traces service calls, transactions and test coverage.

The use case IDs are local documentation references. Each numbered exchange describes an external actor interacting with OmniLend. Each of the 25 use cases has a matching system sequence page.

## System design

Open the 32 editable files in Draw.io Desktop. The 58 pages use uncompressed XML. Use the page tabs to browse multi-page files.

| Module   | SD-1 Use cases                                                       | SD-2 Sequences                                                      | SD-3 ERDs                                                                 | SD-4 States                                                 | SD-5 Activities                                               |
| -------- | -------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| Overview | [Use cases](diagrams/use-case/procurement-inventory-overview.drawio) | —                                                                   | [ERD](diagrams/entity-relationship/procurement-inventory-overview.drawio) | —                                                           | —                                                             |
| BE-V1    | [Use cases](diagrams/use-case/vendor-management.drawio)              | [Sequences](diagrams/system-sequence/vendor-management.drawio)      | [ERD](diagrams/entity-relationship/vendor-management.drawio)              | [States](diagrams/state-machine/vendor-management.drawio)   | [Activities](diagrams/activity/vendor-management.drawio)      |
| BE-I1    | [Use cases](diagrams/use-case/inventory-management.drawio)           | [Sequences](diagrams/system-sequence/inventory-management.drawio)   | [ERD](diagrams/entity-relationship/inventory-management.drawio)           | [States](diagrams/state-machine/inventory-unit.drawio)      | [Activities](diagrams/activity/inventory-management.drawio)   |
| BE-V2    | [Use cases](diagrams/use-case/purchase-management.drawio)            | [Sequences](diagrams/system-sequence/purchase-management.drawio)    | [ERD](diagrams/entity-relationship/purchase-management.drawio)            | [States](diagrams/state-machine/purchase-management.drawio) | [Activities](diagrams/activity/purchase-management.drawio)    |
| BE-V3    | [Use cases](diagrams/use-case/vendor-ledger-payments.drawio)         | [Sequences](diagrams/system-sequence/vendor-ledger-payments.drawio) | [ERD](diagrams/entity-relationship/vendor-ledger-payments.drawio)         | [States](diagrams/state-machine/vendor-payment.drawio)      | [Activities](diagrams/activity/vendor-ledger-payments.drawio) |
| BE-V4    | [Use cases](diagrams/use-case/purchase-returns.drawio)               | [Sequences](diagrams/system-sequence/purchase-returns.drawio)       | [ERD](diagrams/entity-relationship/purchase-returns.drawio)               | [States](diagrams/state-machine/purchase-return.drawio)     | [Activities](diagrams/activity/purchase-returns.drawio)       |
| BE-I2    | [Use cases](diagrams/use-case/stock-transfers.drawio)                | [Sequences](diagrams/system-sequence/stock-transfers.drawio)        | [ERD](diagrams/entity-relationship/stock-transfers.drawio)                | [States](diagrams/state-machine/stock-transfer.drawio)      | [Activities](diagrams/activity/stock-transfers.drawio)        |

Source baseline is the [API implementation](../../services/api/src/) and [migration history](../../services/database/migrations/). The migration number identifies repository coverage, not the deployment state of any database.
