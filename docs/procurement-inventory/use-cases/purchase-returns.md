# BE-V4 — Purchase returns use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/purchase-returns.drawio)

## Scope and authority

Each actor must be signed in and authorized for the action within the tenant.

Changes require an active purchase branch. Managers act in their branch and need creation and approval authority to enter a return. Operators work on their own submissions. Pending returns cannot be edited. Only the originating operator can edit a rejection with edit authority or resubmit it with creation authority. Owners may review reconciliation across the tenant.

A pending claim prevents sale immediately. Approval does not deduct stock a second time. When allocations exceed the reduced obligation, release the excess from the newest allocation first. Reverse each affected allocation in full and replace only the amount still needed. For example, a return of 30 on a purchase of 100 with 80 allocated leaves 70 owed and fully covered. The remaining 10 becomes advance.

<a id="be-v4-01"></a>

## BE-V4-01 · Select and submit units

**Actor** Data operator or manager\
**Precondition** A received purchase has stock at its origin.

1. Search eligible units → available identifiers.
2. Submit purchase, reason and scans → priced return and reference.

**Alternative** An authorized manager’s return is approved automatically. Two identifiers resolving to one unit cause a conflict.\
**Postcondition** Pending claims reduce sellable quantity. Automatic approval completes the return.

<a id="be-v4-02"></a>

## BE-V4-02 · Decide a return

**Actor** Branch manager\
**Precondition** A pending return is available.

1. Open the return → selected units and cost.
2. Approve → approved return, ledger entry and reconciliation.

**Alternative** Reject with reason → rejected and claims released. Changed costs block approval.\
**Postcondition** Approval removes stock from availability permanently and reduces the obligation.

<a id="be-v4-03"></a>

## BE-V4-03 · Revise a rejected return

**Actor** Originating operator\
**Precondition** A rejected return exists.

1. Read rejection → reason and prior selection.
2. Optionally edit selection or reason → recalculated return.
3. Resubmit the original or revised selection after checking current eligibility and costs → pending review.

**Alternative** A unit may have been claimed elsewhere or its cost may have changed. Refresh eligibility and revise the selection.\
**Postcondition** A successful resubmission claims the selection again.

<a id="be-v4-04"></a>

## BE-V4-04 · Trace financial effects

**Actor** Owner or branch manager\
**Precondition** A return has been approved.

1. Open history → decision events.
2. Request reconciliation → old and new obligations, outstanding and released advance.

**Alternative** Operators may view their own event history only. Unapproved returns have no reconciliation.\
**Postcondition** The reviewer can trace the full reversal, any retained replacement and the revised payment details for each affected allocation.
