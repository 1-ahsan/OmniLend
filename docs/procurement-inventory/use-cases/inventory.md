# BE-I1 — Serialized inventory use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/inventory-management.drawio)

## Scope and authority

Each actor must be signed in and authorized for the action within the tenant.

Authorized owners, managers and data operators can search across their tenant. A branch selection narrows the results for any role. Inventory enquiries never change stock.

An available unit claimed for a pending return is still traceable but cannot be sold. Reserved and in-transit units are also excluded from sellable quantities. Receipts, returns and transfers control stock changes.

<a id="be-i1-01"></a>

## BE-I1-01 · Check sellable stock

**Actor** Owner, manager or data operator\
**Precondition** A product or branch is of interest.

1. Request summary → product totals and branch breakdown.
2. Filter by branch and product → available quantity for that location.

**Alternative** No match yields an empty result. Clear the filters to broaden the search.\
**Postcondition** Stock is unchanged. The actor can distinguish sellable quantity from physical units.

<a id="be-i1-02"></a>

## BE-I1-02 · Identify a serialized unit

**Actor** Owner, manager or data operator\
**Precondition** A serial number, IMEI or product is known.

1. Search units → matching identifiers and statuses.
2. Open a unit → origin, current branch, purchase and return flags.

**Alternative** A pending return excludes the unit from available searches. Search without the status filter.\
**Postcondition** The actor can identify the physical unit and its purchase line.

<a id="be-i1-03"></a>

## BE-I1-03 · Trace movements

**Actor** Owner, manager or data operator\
**Precondition** A unit or reporting period is selected.

1. Filter movements by type and dates → matching events.
2. Request one unit’s movements → prior and new state, branches and business references.

**Alternative** An invalid date range requires correction. A missing or out-of-scope unit is unavailable to the actor. A visible unit can be inspected even when it cannot be sold.\
**Postcondition** The actor has a movement trail. No stock changes occur.
