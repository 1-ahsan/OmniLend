# Identity integration and audit

[Person composition](../../../services/api/src/modules/identity/person/person.module.js) · [Customer](../../../services/api/src/modules/identity/customer/customer.module.js) · [Guarantor](../../../services/api/src/modules/identity/guarantor/guarantor.module.js) · [Transactions](../../shared-services/technical/transactions.md)

## Read boundaries

- [Discovery sequence](../diagrams/sequence/discovery.drawio). Search selects only ID, name and phone. Exact CNIC lookup checks tenant-bound lookup and validates a hit before masking. A miss returns null. These operations use pool reads. The relationship summary composes multiple scoped queries and has no shared snapshot.
- [Sensitive read sequence](../diagrams/sequence/sensitive-read.drawio). Person detail uses a unit of work. The ordinary sensitive path checks both grants and resolves the [Customer establishment branch](../../../services/api/src/modules/identity/customer/customer-relationships.js) in that transaction. It authenticates the protected value and awaits `person.sensitive_viewed` on the same client before returning. Masked detail returns a version without opening the protected value. Customer lookup precedes the separate masked detail transaction.
- [Draft resolution sequence](../diagrams/sequence/draft-resolution.drawio). [Draft writes](../../../services/api/src/modules/sales/sale-draft/infrastructure/PostgresSaleDraftRepository.js#L15) lock the tenant for update then the branch for share. [PersonService.forDraft](../../../services/api/src/modules/identity/person/application/services/PersonService.js#L12) requires a transaction and supplies limited read or resolve operations. Duplicate detection uses one lookup per resolved participant. [Exposure checks](../../organization-policies/technical/module-integration.md#sale-draft-participation) count saved draft positions across the tenant. They do not establish permanent roles.

## Approval contract

[Relationship sequence](../diagrams/sequence/relationship-approval.drawio) describes callable components and the required future caller. There is no mounted sale approval workflow. The caller owns commit and rollback.

1. Prepare the sale ID. [Approval guard](../../../services/api/src/modules/identity/person/infrastructure/PostgresPersonRepository.js#L27) checks transaction context using a savepoint, locks the eligible tenant FOR UPDATE then active branch FOR SHARE and rechecks manager context, `person:lookup` and `customer:view`. The tenant lock serializes cooperating registrations. The unique tenant lookup guards duplicate inserts independently.
2. [Resolve buyer](../api/customers.md#internal-approval-contract) and reuse or establish a Customer. Resolve guarantors with the [additional grant](../api/guarantors.md#internal-approval-contract) using the same transaction. The buyer row is read FOR SHARE. Establish each missing relationship and add participations before inserting the sale.
3. The caller must invoke [correction eligibility](../../../services/api/src/modules/identity/person/application/services/PersonCorrectionService.js#L61) for the complete participant set with `person_correction:status`. [The helper](../../../services/api/src/modules/identity/person/application/usecases/corrections/AssertSaleApprovalEligible.js) locks distinct Persons in UUID order and rejects any tenant-wide pending correction. Supply every reviewed Person version. Omitting the version map skips comparison. This helper is separate from establishment.
4. Recheck financial and participation eligibility, insert the matching approved sale and retain locks through commit. Deferred checks can still fail. Roll back every dependent insert and audit on failure. No single service currently orchestrates these steps. See [financial prerequisites](../../product-installments/implementation-issues.md#commercial-sale-management-and-installment-contracts).

## Corrections and evidence

[Correction approval](../../../services/api/src/modules/identity/person/application/usecases/corrections/ApprovePersonCorrection.js) checks version-specific review evidence, updates the Person conditionally on the previous version and clears the proposal payload on resolution. The [correction service](../../../services/api/src/modules/identity/person/application/services/PersonCorrectionService.js) checks branch scope on writes and locks Person before the request. Changes never replace the permanent CNIC. See [correction lifecycle](../../../services/api/src/modules/identity/person/CORRECTIONS.md).

| Central audit event | Evidence |
| --- | --- |
| `person.created` | New permanent identity only |
| `customer.established` and `guarantor.established` | First relationship, with sale ID |
| `guarantee.approved` | Each participation with sale and Guarantor IDs |
| `person.sensitive_viewed` | Ordinary full-profile disclosure |
| `person.correction_preparation_viewed` | Operator preparation with Person version |
| `person.correction_review_viewed` | Manager review of a pending proposal version |

[Shared audit](../../shared-services/technical/audit-logging.md) receives tenant, actor, branch where applicable and entity reference. These identity events do not include raw CNIC or profile values. Masked search, lookup and relationship reads emit no dedicated central event. Draft history is separate.

## Operational prerequisites

Follow [Person key handling](../../../services/api/src/modules/identity/person/KEYS.md). Supply the stable lookup configuration, current encryption version and retained reader versions. The [key registry](../../../services/api/src/modules/identity/person/infrastructure/PostgresPersonRepository.js#L38) can be initialized by a registering draft write as well as by approval. Read-only checks tolerate an absent registry row but reject mismatches. Protected reads must not fall back to plaintext. Keep application logs, telemetry and backups subject to the same confidentiality boundary.
