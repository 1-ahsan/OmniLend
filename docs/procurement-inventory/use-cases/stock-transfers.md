# BE-I2 — Inter-branch stock transfers use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/stock-transfers.drawio)

## Scope and authority

Each actor must be signed in and authorized for the action within the tenant.

The branches must be distinct, active and in the same tenant. Managers may view transfers involving their assigned branch. The destination manager requests stock and inspects delivery. The source manager selects unclaimed available units, decides the request and dispatches stock. The requester cannot approve. Only the tenant owner resolves a discrepancy.

A cancellation or rejection requires a reason. Only the destination can cancel a pending request. Either involved manager can cancel an approved shipment before dispatch. A complete match receives the shipment. An exception keeps the entire shipment in transit until a new inspection or owner resolution.

<a id="be-i2-01"></a>

## BE-I2-01 · Request stock

**Actor** Destination manager\
**Precondition** Two distinct active branches exist.

1. List source branches → eligible locations.
2. Send product quantities and source → pending transfer number.

**Alternative** The destination may cancel the pending request with a reason.\
**Postcondition** Pending requests do not reserve units.

<a id="be-i2-02"></a>

## BE-I2-02 · Select and reserve units

**Actor** Source manager\
**Precondition** A pending request belongs to this source. Only available units without a return claim are eligible.

1. Open request → line quantities.
2. Search eligible units → available identifiers.
3. Approve complete selection → reserved shipment.

**Alternative** Reject with a reason → rejected. Partial selection fails. The requester cannot approve.\
**Postcondition** Approval reserves exactly the selected units and reduces sellable source stock.

<a id="be-i2-03"></a>

## BE-I2-03 · Dispatch or cancel

**Actor** Source manager\
**Precondition** The shipment is approved.

1. Check selected serials → reserved units.
2. Dispatch the approved shipment → in-transit shipment.

**Alternative** Either involved manager can cancel with a reason before dispatch → released units.\
**Postcondition** Dispatched stock remains unavailable until receipt or resolution.

<a id="be-i2-04"></a>

## BE-I2-04 · Inspect delivery

**Actor** Destination manager\
**Precondition** Transfer is in transit or under discrepancy review.

1. Open shipment → expected identifiers.
2. Report observed serials, IMEIs and damage → inspection outcome and inspection reference.

**Alternative** Duplicate scans and invalid observations require correction. A discrepancy records the inspection. Correct scanning errors and record a new inspection. Unexpected or mismatched identifiers require reinspection before owner resolution.\
**Postcondition** A complete, undamaged match receives all units. A discrepancy leaves stock in transit.

<a id="be-i2-05"></a>

## BE-I2-05 · Resolve a discrepancy

**Actor** Tenant owner\
**Precondition** Latest inspection has no unexpected or mismatched identifiers.

1. Read transfer events and attempts → latest evidence.
2. Verify the latest inspection and provide a reason, evidence and disposition for each unit → resolved transfer.

**Alternative** A superseded inspection or inconsistent disposition fails. Obtain corrected observations if needed.\
**Postcondition** Missing units are recorded as lost at source. At the destination, damaged units remain unsellable and intact units become available.
