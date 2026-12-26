# BE-V3 — Vendor ledger and payments use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/vendor-ledger-payments.drawio)

## Scope and authority

Each actor must be signed in and authorized for the action within the tenant.

Owners can review vendor accounts and correct approved payments across their tenant. Managers act in their assigned branch. Operators work on their own submissions and can look up outstanding purchases. Changes require an active branch. Account review and payment decisions involving funds require access to the vendor. Manager entry requires both creation and approval authority. Only the originating operator with submission authority may resubmit. Changes require edit authority and a reason.

A credit increases the payable and a debit reduces it. Approved returns reduce purchase obligations. Payments reduce net payable. Only approved funds can be applied to purchases of the same vendor, tenant and branch. Each allocation must fit both unused funds and the unpaid purchase amount. Unused funds are advance. Outstanding purchases and advance can coexist. A payment cannot increase unused advance for an inactive vendor.

<a id="be-v3-01"></a>

## BE-V3-01 · Review vendor obligations

**Actor** Owner or manager\
**Precondition** A vendor is selected.

1. Request balance → obligations, payments and advances.
2. Filter ledger → postings and running balances.
3. Open outstanding purchases and advances → allocatable amounts.

**Alternative** Of these enquiries, a data operator may only look up outstanding purchases.\
**Postcondition** The actor can separate unpaid purchases from unallocated funds.

<a id="be-v3-02"></a>

## BE-V3-02 · Record a payment

**Actor** Data operator or manager\
**Precondition** Active branch and vendor are known.

1. Select outstanding purchases → open amounts.
2. Send payment with optional allocations → pending payment for review.

**Alternative** An authorized manager’s payment is approved automatically. Excess allocations block submission.\
**Postcondition** Pending allocations remain requests until approval.

<a id="be-v3-03"></a>

## BE-V3-03 · Decide and revise a payment

**Actor** Branch manager and originating operator\
**Precondition** A pending payment exists.

1. Manager opens payment → proposed allocations.
2. Manager approves → approved payment and applied amounts.

**Alternative** Manager rejects with reason → rejected. The originating operator resubmits unchanged or edits with a reason first → pending. A manager or the originating operator may edit pending or rejected payments with a reason. If proposed amounts now exceed the outstanding balance, approval fails.\
**Postcondition** Approval posts a debit and leaves unused funds as advance. Rejection posts nothing.

<a id="be-v3-04"></a>

## BE-V3-04 · Apply an advance

**Actor** Branch manager\
**Precondition** An approved payment has available funds.

1. Read payment and outstanding purchases → current limits.
2. Send additional allocations → updated allocated amount.
3. Request allocation history → allocation history.

**Alternative** Another allocation may change the available funds. Review both amounts again.\
**Postcondition** Advance and purchase outstanding decrease without a new cash payment.

<a id="be-v3-05"></a>

## BE-V3-05 · Correct a payment

**Actor** Owner or branch manager\
**Precondition** An approved payment needs revision.

1. Read payment → current terms.
2. Send effective changes and a reason → revised approved payment.
3. Request corrections → previous and new values.

**Alternative** Invalid replacement allocations abort the correction.\
**Postcondition** Changed amount or date produces reversal and replacement entries. Allocation changes preserve earlier allocations in the history.
