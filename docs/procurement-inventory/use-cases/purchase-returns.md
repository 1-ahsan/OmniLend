# BE-V4 — Purchase returns use cases

System boundary is OmniLend. Each sequence starts with an authenticated actor holding the [endpoint permissions](../api/purchase-returns.md). Read each numbered exchange as actor → system → actor. Alternatives branch from the main sequence.

## BE-V4-01 · Select and submit units

**Actor** Data operator or manager\
**Precondition** A received purchase has stock at its origin.

1. Search eligible units → available identifiers.
2. Submit purchase, reason and scans → priced return and reference.

**Alternative** A manager automatically approves. Two identifiers resolving to one unit cause a conflict.\
**Postcondition** Pending claims reduce sellable quantity. Automatic approval completes the return.

## BE-V4-02 · Decide a return

**Actor** Branch manager\
**Precondition** A pending return is available.

1. Open the return → selected units and cost.
2. Approve → approved return, ledger entry and reconciliation.

**Alternative** Reject with reason → rejected and claims released. Changed costs block approval.\
**Postcondition** Approval removes stock from availability permanently and reduces the obligation.

## BE-V4-03 · Revise a rejected return

**Actor** Originating operator\
**Precondition** A rejected return exists.

1. Read rejection → reason and version.
2. Optionally edit selection or reason → recalculated return.
3. Resubmit the original or revised selection with the current version → pending review.

**Alternative** A unit may have been claimed elsewhere. Refresh eligibility and revise the selection.\
**Postcondition** A successful resubmission claims the selection again.

## BE-V4-04 · Trace financial effects

**Actor** Owner or branch manager\
**Precondition** A return has been approved.

1. Open history → decision events.
2. Request reconciliation → old and new obligations, outstanding and released advance.

**Alternative** Operators may view their own event history only. Unapproved returns have no reconciliation.\
**Postcondition** The reviewer can trace the full reversal, any retained replacement and the new payment version for each affected allocation.
