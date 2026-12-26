# Products and Installment Plans

Independent reconstruction of OmniLend business behavior from development-v2 revision `b02ca17` and its [technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/product-installments/README.md). This guide describes the service capability. It preserves the existing academic designs and makes no claim that every actor has a complete portal journey.

## Business boundary

OmniLend maintains a shared catalogue and records decisions about installment terms. It distinguishes the availability of a product, the presence of physical stock and approval of a plan. None of those facts alone authorizes a sale.

All initiators need a valid [session](../system-foundations/use-cases/authentication.md), an eligible active or trial organization and authority for the requested action. Staff must have active employment. An assigned branch must be active. Each actor list describes alternatives. The following restrictions apply throughout.

| Actor | Catalogue | Installment plans |
| --- | --- | --- |
| Tenant owner | View, create, edit and retire tenant products | View and administer all tenant plans, including decisions by identity. No branch queue. |
| Manager | Same shared catalogue actions, including when unassigned | Requires active assignment. Manage plans originating in that branch, review its queue and read approved plans throughout the organization. |
| Data operator | View and create shared products | Requires active assignment. Read approved and own-branch plans, submit pending terms and revise or remove only own pending or rejected plans in the same branch. No decisions. |

The owner and an assigned manager need approval authority as well as creation authority to publish new terms. This automatic approval is intentional. A manager acting on another branch’s approved plan has read access only. A pending owner-origin plan without a branch can be decided by the owner through the plan detail journey.

Successful changes and their required audit evidence are recorded together. Refusal leaves the requested change unapplied. Reads reserve neither products nor terms. Changes to a manager's [assignment](../organization-management/use-cases/employee-transfers.md) can affect later access.

## Design map

| Specification | Scenarios | Operations |
| --- | --- | ---: |
| [Products](use-cases/product-management.md) | BE-PI1-01 through BE-PI1-04 | 5 |
| [Plans and approvals](use-cases/installment-plans.md) | BE-PI2-01 through BE-PI2-06 | 8 |

Each specification links its actor and lifecycle diagrams. Use the scenario ID as the tab key in its system sequences and activities. The actor and system interact directly in each sequence. The lifecycle diagrams follow a single record. Copying creates a second identity.

## Review evidence

The [technical issue register](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/product-installments/implementation-issues.md) maintains PI-01 through PI-07 with evidence and recommendations. In BE-PI2-04, an intervening revision can change pending terms before a decision. The reviewer has no guarantee that the accepted terms match those displayed. The effect of reassignment on a request already in progress remains unverified. The financial range concern in PI-07 applies to future sale integration.

**Unresolved policy.** Inactive products block new plans and copies. Existing unused plans can still be revised and pending plans can be decided. Whether approval should require an active product remains open.

## Before Commercial Sale Management

The following are proposed safeguards and decisions, outside the implemented scenarios.

1. Bind review and sale selection to the exact terms seen. Resolve stale submissions and recheck session, branch and authority at commitment.
2. Define the meaning of base amount, cash price, deposit, financed balance, markup, payment frequency, rounding and any residual payment. Agree enforceable ranges for each amount and their totals.
3. Decide sale eligibility for inactive products and check available stock, approval, origin and tenant together. Preserve the accepted item description, terms and monetary breakdown independently of later catalogue changes.
4. Define when an obligation replaces a draft. The existing [Sale Draft](https://github.com/1-ahsan/OmniLend/blob/development-v2/services/api/src/modules/sales/sale-draft/domain/SaleDraft.js#L3) covers buyer and guarantor information. [Participation rules](../organization-policies/use-cases/participation-limits.md) count saved drafts. These scenarios do not select merchandise for a draft, issue a contract, collect money or generate a repayment schedule.
