# BE-V3 — Vendor ledger and payments use cases

System boundary is OmniLend. Each sequence starts with an authenticated actor holding the [endpoint permissions](../api/vendor-ledger.md). Read each numbered exchange as actor → system → actor. Alternatives branch from the main sequence.

## BE-V3-01 · Review vendor obligations

**Actor** Owner or manager\
**Precondition** A vendor is selected.

1. Request balance → obligations, payments and advances.
2. Filter ledger → postings and running balances.
3. Open outstanding purchases and advances → allocatable amounts.

**Alternative** A data operator can request outstanding purchases only among these reads.\
**Postcondition** The actor can separate unpaid purchases from unallocated funds.

## BE-V3-02 · Record a payment

**Actor** Data operator or manager\
**Precondition** Active branch and vendor are known.

1. Select outstanding purchases → open amounts.
2. Send payment with optional allocations → pending payment and version.

**Alternative** Manager creation automatically approves. Excess allocations block submission.\
**Postcondition** Pending allocations remain requests until approval.

## BE-V3-03 · Decide and revise a payment

**Actor** Branch manager and originating operator\
**Precondition** A pending payment exists.

1. Manager opens payment → proposed allocations.
2. Manager approves → approved payment and applied amounts.

**Alternative** Manager rejects with reason → rejected. The originating operator resubmits unchanged or edits with a reason first → pending. A manager may also edit unapproved records.\
**Postcondition** Approval posts a debit and leaves unused funds as advance. Rejection posts nothing.

## BE-V3-04 · Apply an advance

**Actor** Branch manager\
**Precondition** An approved payment has available funds.

1. Read payment and outstanding purchases → current limits.
2. Send additional allocations → updated allocated amount.
3. Request allocation history → posted rows.

**Alternative** Competing allocations can invalidate the version or funds. Reload both amounts.\
**Postcondition** Advance and purchase outstanding decrease without a new cash payment.

## BE-V3-05 · Correct a payment

**Actor** Owner or branch manager\
**Precondition** An approved payment needs revision.

1. Read payment → current terms.
2. Send changes and reason → revised approved payment.
3. Request corrections → previous and new values.

**Alternative** Invalid replacement allocations abort the correction.\
**Postcondition** Changed amount or date produces reversal and replacement entries. Allocation changes preserve prior rows.
