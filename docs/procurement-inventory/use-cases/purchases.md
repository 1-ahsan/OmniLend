# BE-V2 — Purchases and approvals use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/purchase-management.drawio)

## Scope and authority

Each actor must be signed in and authorized for the action within the tenant.

Operators work on their own purchases in their assigned branch. Managers review their branch’s purchases. Owners may correct receipts across the tenant. Changes require an active branch.

Creating, editing, resubmitting and approving require access to vendor details. A manager needs creation and approval authority to record a purchase and separate authorization to register a new supplier during entry. Operators select an existing active vendor. Only the originating operator with creation authority can resubmit a rejection. An edit requires permission to change the purchase.

A correction requires a reason and a genuine change. It cannot replace products or identifiers. Notes alone may change without the checks for cost or date changes. Those checks block changes when returns are pending or approved, payments are linked, allocations are effective, units are missing, unavailable or away from origin, or the product has sales at the original branch.

<a id="be-v2-01"></a>

## BE-V2-01 · Record a purchase

**Actor** Data operator or manager\
**Precondition** Active branch, eligible products and unique identifiers for serialized stock.

1. Select an active vendor → supplier details.
2. Submit priced lines and identifiers → pending purchase with a reference number.

**Alternative** A manager with approval authority receives the purchase automatically and may register a new supplier if authorized. Duplicate identifiers or an inactive supplier block creation.\
**Postcondition** Operator submissions reserve identifiers. Rejection releases them. Automatic approval completes receipt.

<a id="be-v2-02"></a>

## BE-V2-02 · Review and receive

**Actor** Branch manager\
**Precondition** A pending purchase exists.

1. Open the purchase → lines and serials.
2. Approve the reviewed purchase → received purchase and approval mode.

**Alternative** Reject with a reason → rejected purchase and released reservations. Ineligible products block approval.\
**Postcondition** Successful receipt creates inventory, movements and a vendor obligation as part of receipt.

<a id="be-v2-03"></a>

## BE-V2-03 · Revise and resubmit

**Actor** Originating operator or branch manager\
**Precondition** Purchase is pending or rejected.

1. Review the latest purchase → editable data.
2. If editing, send changes and reason → revised purchase with unchanged status.
3. For rejection, the originating operator resubmits the latest purchase with or without edits → pending review.

**Alternative** A pending edit refreshes reservations without resubmission. If the purchase changed, review it again.\
**Postcondition** A pending or resubmitted purchase awaits a manager decision. An edited rejection stays rejected until resubmission.

<a id="be-v2-04"></a>

## BE-V2-04 · Correct a receipt

**Actor** Owner or branch manager\
**Precondition** Received purchase and correction evidence are available.

1. Find the receipt → original totals.
2. Submit a reason and effective changes → previous total and difference.
3. Open corrections → before and after snapshots.

**Alternative** Dependent activity can block price or date changes. A notes-only correction is separately validated.\
**Postcondition** History preserves the prior receipt and any value change adjusts the ledger.
