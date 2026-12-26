# Installment Plan Management — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/installment-plans.drawio) · [System sequences](../diagrams/system-sequence/installment-plans.drawio) · [Activities](../diagrams/activity/installment-plans.drawio) · [States](../diagrams/state-machine/installment-plans.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) apply to every scenario.

A plan belongs to one [product](product-management.md) in one organization. A staff submission has an origin branch. Owner submissions have no origin branch. Approval expands visibility across branches without transferring editing authority. No start date, expiry, separate activation or withdrawal operation exists.

**Configuration.** Supply a nonblank name up to 150 characters after trimming, a base amount, a monthly installment and a count. Both amounts must be positive, with up to ten whole digits and two decimal places. Count is a whole number from 1 to 2147483647. Submit exact decimal values. The system validates each independently and formats amounts to two decimal places.

**Example.** A base of 24000.00, monthly amount of 2100.50 and count of 12 can coexist. Twelve such monthly amounts add to 25206.00 by illustration. OmniLend does not return that sum as a payable total, define the base as a deposit or derive a margin, interest rate, due date or final payment. See [financial decisions](../README.md#before-commercial-sale-management).

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/product-installments/api/installment-plans.md)

| HTTP operation | Scenario |
| --- | --- |
| `GET /api/product/:productId/installment-plans` | [BE-PI2-01](#be-pi2-01) |
| `GET /api/installment-plans/:id` | [BE-PI2-01](#be-pi2-01) |
| `POST /api/product/:productId/installment-plans` | [BE-PI2-02](#be-pi2-02) |
| `GET /api/installment-plans/pending` | [BE-PI2-03](#be-pi2-03) |
| `PATCH /api/installment-plans/:id/approve` | [BE-PI2-04](#be-pi2-04) |
| `PATCH /api/installment-plans/:id/reject` | [BE-PI2-04](#be-pi2-04) |
| `PUT /api/installment-plans/:id` | [BE-PI2-05](#be-pi2-05) |
| `DELETE /api/installment-plans/:id` | [BE-PI2-06](#be-pi2-06) |

<a id="be-pi2-01"></a>

## BE-PI2-01 · Inspect available terms

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader knows a product or a plan to inspect.

**Main flow**

1. **Initiator** — Request plans for a product or select one plan.
2. **OmniLend** — Apply organization and origin-branch visibility.
3. **OmniLend** — Show visible terms and approval status.

**Alternatives** Owners see every state. Staff see all approved plans and all states in their own branch. The list can be empty. Inactive parents remain readable.

**Exceptions** A foreign record or a non-approved plan outside staff scope is hidden.

**Postcondition** The reader knows the available terms. No sale or obligation is created.

<a id="be-pi2-02"></a>

## BE-PI2-02 · Configure a new plan

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The product is active and the initiator can create plans.

**Main flow**

1. **Initiator** — Supply a name, base amount, monthly amount and count.
2. **OmniLend** — Check product availability, terms and approval authority.
3. **OmniLend** — Confirm pending or automatically approved status.

**Alternatives** An operator submission remains pending. Owner and manager submissions are approved automatically in the same action. A separate reviewer is not required.

**Exceptions** Invalid terms, an inactive product or missing automatic approval authority prevent creation.

**Postcondition** A pending plan is visible within origin scope and to the owner. Approval makes terms visible tenant-wide.

<a id="be-pi2-03"></a>

## BE-PI2-03 · Find decisions awaiting review

**Actor** Assigned manager

**Precondition** The assigned manager has view and at least one decision grant.

**Main flow**

1. **Initiator** — Request the branch review queue.
2. **OmniLend** — Select pending submissions in the assigned branch.
3. **OmniLend** — Show pending count and oldest updates first.

**Alternatives** Request an approval-capable view only with approval authority. Reject-only reviewers may use the ordinary view. Inactive parents can still appear.

**Exceptions** Owners, operators and unassigned managers cannot use this queue.

**Postcondition** The queue is a point-in-time view. No item is claimed or reserved.

<a id="be-pi2-04"></a>

## BE-PI2-04 · Decide a pending plan

**Actor** Tenant owner or Assigned manager

**Precondition** The reviewer has the selected decision grant and a pending plan in scope.

**Main flow**

1. **Initiator** — Approve the displayed terms or reject with a reason.
2. **OmniLend** — Check decision authority, origin and current pending status.
3. **OmniLend** — Confirm approval or rejection.

**Alternatives** Owners can decide by identity without a queue. An assigned manager decides only for their own branch. Rejection records the explanation and permits revision.

**Exceptions** A missing rejection reason, inaccessible plan or already decided state prevents the requested decision.

**Postcondition** An approval records the approver and time. A rejection restricts visibility again to owner and origin branch. A newer pending edit can be decided without renewed review. See [PI-01](../README.md#review-evidence).

<a id="be-pi2-05"></a>

## BE-PI2-05 · Revise or resubmit terms

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The initiator can edit the selected plan under the [scope rules](../README.md#business-boundary).

**Main flow**

1. **Initiator** — Submit a full replacement set of terms.
2. **OmniLend** — Check scope, terms and use by existing sale lines.
3. **OmniLend** — Confirm an in-place revision or a separate pending copy.

**Alternatives** For an unused plan, even identical terms clear any decision while preserving the creator and origin. A used plan on an active product produces a new pending identity under the editor and current origin. The original remains unchanged.

**Exceptions** Invalid terms or an inactive parent when copying prevent the change. An operator cannot edit an approved plan or another creator’s plan.

**Postcondition** The revised or copied terms await a decision. Neither path automatically approves them.

<a id="be-pi2-06"></a>

## BE-PI2-06 · Remove an unused plan

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The initiator can remove the selected plan under the [scope rules](../README.md#business-boundary).

**Main flow**

1. **Initiator** — Request permanent removal.
2. **OmniLend** — Check origin, creator restrictions and sale references.
3. **OmniLend** — Confirm removal of the unused plan.

**Alternatives** An owner or authorized origin manager may also remove an unused approved plan. Operators are limited to their own pending or rejected plans in the same branch.

**Exceptions** A linked sale item in any sale state prevents removal. A prior removal leaves no accessible target.

**Postcondition** An unused plan disappears from listings. A refused removal preserves the referenced terms.
