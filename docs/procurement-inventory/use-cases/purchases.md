# BE-V2 — Purchases and approvals use cases

System boundary is OmniLend. Each sequence starts with an authenticated actor holding the [endpoint permissions](../api/purchases.md). Read each numbered exchange as actor → system → actor. Alternatives branch from the main sequence.

## BE-V2-01 · Record a purchase

**Actor** Data operator or manager\
**Precondition** Active branch, valid products and serialized stock.

1. Select a vendor → supplier details.
2. Submit priced lines and identifiers → pending purchase with reference and version.

**Alternative** A manager can include a new vendor and automatically receive the purchase. Duplicate identifiers block creation.\
**Postcondition** Operator submissions reserve identifiers. Automatic approval completes receipt.

## BE-V2-02 · Review and receive

**Actor** Branch manager\
**Precondition** A pending purchase exists.

1. Open the purchase → lines and serials.
2. Approve the current version → received purchase and approval mode.

**Alternative** Reject with a reason → rejected purchase and released reservations. Ineligible products block approval.\
**Postcondition** Successful receipt creates inventory, movements and a vendor obligation atomically.

## BE-V2-03 · Revise and resubmit

**Actor** Originating operator or branch manager\
**Precondition** Purchase is pending or rejected.

1. Retrieve the current version → editable data.
2. If editing, send changes and reason → revised purchase and version.
3. For rejection, the originating operator resubmits the current version with or without edits → pending review.

**Alternative** A pending edit refreshes reservations without resubmission. A stale version requires a reload.\
**Postcondition** The submitted purchase awaits a manager decision.

## BE-V2-04 · Correct a receipt

**Actor** Owner or branch manager\
**Precondition** Received purchase and correction evidence are available.

1. Find the receipt → original totals.
2. Submit reason and changes → previous total and difference.
3. Open corrections → before and after snapshots.

**Alternative** Dependent activity can block price or date changes. A notes-only correction is separately validated.\
**Postcondition** History preserves the prior receipt and any value change adjusts the ledger.
