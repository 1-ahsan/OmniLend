# OmniLend
welcome 


About OmniLend
OmniLend is a multi-tenant B2B SaaS platform for retailers that sell goods for cash or in installments. It connects purchasing, branch inventory, sales, and collections so teams can follow a product from the vendor order through the customer's final payment.

When a store sells a refrigerator on installments, the item leaves stock immediately, but the customer may take months to pay the balance. OmniLend links the sale to the branch that supplied the item, the manager who approved the plan, and the payments collected against it. Staff can see what was sold, who guaranteed the purchase, how much remains unpaid, and when the next installment is due.

Each subscribing business is a tenant. Its staff can access only their own organization's data, subject to their roles. Branches within the same organization share a product catalog while tracking stock separately. An owner can compare sales and collections across cities, while a branch manager can focus on local stock, staff, and pending approvals.

OmniLend is designed for businesses selling electronics, appliances, furniture, vehicles, and other goods. Planned integrations include AI-assisted risk assessment before a sale and optional mobile device management for financed smartphones.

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
