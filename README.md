# OmniLend
welcome 


## Technical documentation

[Conceptual designs](https://github.com/1-ahsan/OmniLend/blob/documentation/README.md) · Completed documentation for the current scope

- [System foundations](docs/system-foundations/README.md)
- [Shared services](docs/shared-services/README.md)
- [Organization management](docs/organization-management/README.md) · [Issue register](docs/organization-management/implementation-issues.md)
- [Organization policies](docs/organization-policies/README.md) · [Issue register](docs/organization-policies/implementation-issues.md)
- [Procurement and inventory](docs/procurement-inventory/README.md)
- [Products and installment plans](docs/product-installments/README.md) · [Issue register](docs/product-installments/implementation-issues.md)
- [Person, customer and guarantor management](docs/person-management/README.md) · [Issue register](docs/person-management/implementation-issues.md)

## Deferred coverage

Sale Drafts and Person Corrections have partial workflow coverage. Reuse the Person Management status and preparation reads (BE-PM1-04 and BE-PM1-05). Defer comprehensive documentation of these workflows, commercial sale approval, installment contracts and repayment processing until the respective implementations are complete.

## Before extending commercial workflows

- **Security.** Resolve operator disclosure policy and session freshness. Recheck live permissions, tenant eligibility and branch access before sensitive disclosures and financial writes.
- **Identity.** Follow the [approval contract](docs/person-management/technical/module-integration.md#approval-contract). Check all reviewed versions, pending corrections and participation limits under lock.
- **Financial integrity.** Resolve [pricing and approval risks](docs/product-installments/implementation-issues.md#commercial-sale-management-and-installment-contracts). Bind approval to the reviewed revision, define exact monetary rounding and preserve historical terms. Commit stock changes, obligations and audit records atomically. Verify competing writes and branch lifecycle races before rollout.
