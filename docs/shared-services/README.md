# OmniLend — Shared services

Implementation baseline `d7e8173` through migration 054. Start with [frontend integration](technical/frontend-integration.md) and the [authentication requirements](../system-foundations/api/authentication.md).

## Architecture and ownership

OmniLend uses Modular Architecture and runs as a Modular Monolith. Business modules apply Clean Architecture principles internally, with wiring that varies by module. The API and the employee transfer worker run as separate processes.

Shared Services provides audit logging and notifications. The API exposes the personal inbox at `/api/notifications`. Business modules choose audit events and notification recipients. They pass the same transaction client to both services when the writes must commit together.

## Guide index

| Area | Interface | Design scenarios | HTTP operations | Migrations |
| --- | --- | --- | ---: | --- |
| BE-SS1 · Personal inbox | [Notification API](api/notifications.md) | [Four scenarios](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/shared-services/use-cases/notifications.md) | 4 | 017 |
| Central audit | [Internal service](technical/audit-logging.md) | Business callers | 0 | 013, 024, 040 |
| Transaction coordination | [Internal unit of work](technical/transactions.md) | Business callers | 0 | No dedicated table |

## Technical references

- [Business rules](technical/business-rules.md) covers audience selection, validation, duplicate delivery and read state.
- [Database design](technical/database-design.md) maps foreign keys, deletion behavior, triggers and indexes.
- [Module integration](technical/module-integration.md) traces callers, important events and regression definitions.
- [System Foundations](../system-foundations/README.md) owns session and permission contracts. [Procurement and Inventory](../procurement-inventory/README.md) owns financial workflows.

## System design

The recipient use cases and inbox exchanges describe the conceptual design on `documentation`. The ERD, audit and transaction activities, and internal sequences describe the implementation on `development-v2`. Use the page tabs in Draw.io to browse multi-page diagrams.

| View | Source | Pages |
| --- | --- | ---: |
| SD-1 | [Recipient use cases](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/shared-services/diagrams/use-case/notifications.drawio) | 1 |
| SD-2 | [Inbox exchanges](https://github.com/1-ahsan/OmniLend/blob/documentation/docs/shared-services/diagrams/system-sequence/notifications.drawio) | 4 |
| SD-3 | [Audit and notification relationships](diagrams/entity-relationship/audit-notifications.drawio) | 2 |
| SD-5 | [Policy publication and atomic audit](diagrams/activity/atomic-audit.drawio) | 1 |
| SD-5 | [Transaction ownership and independent statements](diagrams/activity/transaction-boundary.drawio) | 2 |
| Technical | [Shared and standalone delivery](diagrams/sequence/transactional-audit-notification.drawio) | 2 |

The [API source](../../services/api/src/shared/) and [migration chain](../../services/database/migrations/) describe repository behavior. Deployment status and live grants must be checked separately.
