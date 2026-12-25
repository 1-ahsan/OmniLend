# BE-I2 — Inter-branch stock transfers use cases

System boundary is OmniLend. Each sequence starts with an authenticated actor holding the [endpoint permissions](../api/stock-transfers.md). Read each numbered exchange as actor → system → actor. Alternatives branch from the main sequence.

## BE-I2-01 · Request stock

**Actor** Destination manager\
**Precondition** Two distinct active branches exist.

1. List source branches → eligible locations.
2. Send product quantities and source → pending transfer number.

**Alternative** The destination may cancel the pending request with a reason.\
**Postcondition** Pending requests do not reserve units.

## BE-I2-02 · Select and reserve units

**Actor** Source manager\
**Precondition** A pending request belongs to this source.

1. Open request → line quantities.
2. Search eligible units → available identifiers.
3. Approve complete selection → reserved shipment.

**Alternative** Reject with reason → rejected. Partial selection fails. The requester cannot approve.\
**Postcondition** Approval reserves exactly the selected units and reduces sellable source stock.

## BE-I2-03 · Dispatch or cancel

**Actor** Source manager\
**Precondition** The shipment is approved.

1. Check selected serials → reserved units.
2. Dispatch current version → in-transit shipment.

**Alternative** Either involved manager can cancel before dispatch → released units.\
**Postcondition** Dispatched stock remains unavailable until receipt or resolution.

## BE-I2-04 · Inspect delivery

**Actor** Destination manager\
**Precondition** Transfer is in transit or under discrepancy review.

1. Open shipment → expected identifiers.
2. Send observed serials, IMEIs and damage flags → inspection outcome and attempt ID.

**Alternative** A discrepancy records the attempt. Correct scanning errors and submit another inspection with a fresh key.\
**Postcondition** A match receives all units. A discrepancy leaves stock in transit.

## BE-I2-05 · Resolve a discrepancy

**Actor** Tenant owner\
**Precondition** Latest inspection has no unexpected or mismatched identifiers.

1. Read transfer events and attempts → latest evidence.
2. Verify attempt and submit a reason and disposition per unit → resolved transfer.

**Alternative** A stale attempt or inconsistent disposition fails. Obtain corrected observations if needed.\
**Postcondition** Missing units become lost, damaged units remain unsellable and intact units become available.
