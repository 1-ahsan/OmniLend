# Business rules

## Scope and lifecycle

- Vendors are tenant-wide. Inactive vendors cannot supply new purchases. Existing obligations can be paid, but a payment cannot increase unused advance for an inactive vendor.
- Inventory reads accept tenant-wide searches even for branch staff. A branch filter narrows the query. Purchases, payments and returns restrict operators to their own documents and managers to their branch. Eligibility and outstanding-purchase lookups support selecting related records.
- Purchase, payment and return writes check for an active, undeleted branch. This includes vendor settlement and corrections. The broader project guidance allows inactive-branch settlement, but the current payment repository rejects it with 409. Transfers check both branches.
- Operators create pending documents. Managers with approval permission create and approve in one transaction. The originating operator may resubmit a rejected document unchanged or edit it first. Resubmission revalidates the current version. Returns allow edits only after rejection. Purchases and payments also allow pending edits.

## Inventory and purchasing

Purchase submission reserves identifiers. Rejection releases them. Approval receives every serialized unit and posts the vendor credit. A receipt correction cannot replace products or identifiers. For a notes-only correction, omit `items` and `purchaseDate` to skip dependency checks. The reason, version and effective change are still required. Price or date changes are blocked by pending or approved returns, linked payments or effective allocations, missing or unavailable units, units away from origin, or matching product sales at origin. The sales test is product-level.

A pending return claims available units at their purchase branch and reduces sellable stock immediately. Rejection releases claims. Approval changes the units to RETURNED_TO_VENDOR without subtracting stock twice. Use the eligibility endpoint for a fresh selection.

Transfer approval reserves source stock. Cancellation releases reservations. Dispatch changes RESERVED to IN_TRANSIT. Only a matching inspection or owner resolution completes delivery. A discrepancy retains the shipment for reinspection. Lost and damaged outcomes do not add sellable stock.

## Vendor balances

- Credits increase the vendor payable. Debits reduce it. Running balance uses credit minus debit. Gross purchases less approved returns gives effective obligation. Subtract payments to obtain net payable.
- Allocations link approved payments to purchases of the same tenant, vendor and branch. Gross outstanding is the unpaid portion of obligations. Available advance is the unused portion of payments. The two can coexist.
- A return reduces the obligation. If allocations exceed the new obligation, release the excess newest first, reversing each affected allocation in full. Insert a replacement only for a positive retained amount. Increment each affected payment version once per return, even if several rows change. Unaffected payments keep their version.

For example, a purchase of 100.00 with 80.00 allocated has 20.00 outstanding. A return of 30.00 leaves 70.00 owed against that purchase, fully allocated. Outstanding becomes 0.00 and 10.00 becomes available advance. The original 80.00 allocation is reversed and a 70.00 replacement is recorded, assuming a single allocation. No additional cash payment occurred.

## Payment status and allocation coverage

For BE-V3-02 through BE-V3-05, distinguish the payment decision from the use of its funds. A pending split is a request. Rejection leaves the ledger unchanged. For an approved payment of amount **P**, sum only effective allocations **A**.

| Condition | Coverage | Available advance |
| --- | --- | --- |
| A = 0 | Unallocated | P |
| 0 < A < P | Partially allocated | P − A |
| A = P | Fully allocated | 0 |

Allocation and correction leave the payment approved. Adding splits consumes advance without another cash posting. A correction checks replacement amounts against each purchase’s outstanding amount plus the payment’s own prior allocation there. Changed splits reverse the previous allocations and apply replacements. A changed amount or payment date also reverses the ledger posting and posts a replacement. Other detail changes alone leave postings intact.

For BE-V4-04, reconcile only the excess of allocated funds over the reduced obligation. The newest-first rule above uses descending allocation creation time, then descending allocation ID. Reuse the same new payment version across every reversal and retained replacement for that payment within the return. No excess means no allocation changes or payment version increases. A released amount becomes advance without a cash refund.
