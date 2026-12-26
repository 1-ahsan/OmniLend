# BE-V1 — Vendor management use cases

[Design map](../README.md#design-map) · [System sequence diagrams](../diagrams/system-sequence/vendor-management.drawio)

## Scope and authority

Each actor must be signed in and authorized for the action within the tenant.

The directory is shared across the tenant. Owners, managers and data operators can search it. Only owners and managers authorized for the particular change can register, update, deactivate or reactivate a vendor. Only an authorized manager can add a supplier during purchase entry.

An inactive vendor cannot supply new purchases. Existing obligations may be paid in an active branch as long as the payment does not increase unused advance.

<a id="be-v1-01"></a>

## BE-V1-01 · Find a supplier

**Actor** Owner, manager or data operator\
**Precondition** Tenant directory is accessible.

1. Search by text and activity → matching vendors and count.
2. Select a vendor → contact details and code.

**Alternative** An empty result allows the actor to broaden the search.\
**Postcondition** The actor has a vendor reference for subsequent operations.

<a id="be-v1-02"></a>

## BE-V1-02 · Register a supplier

**Actor** Owner or manager\
**Precondition** Required contact details are available.

1. Search existing records → possible matches.
2. Submit the vendor form → saved record and assigned code.

**Alternative** Invalid phone or tax ID returns a validation error. Correct and submit again.\
**Postcondition** A tenant vendor exists with a creation audit record.

<a id="be-v1-03"></a>

## BE-V1-03 · Maintain vendor details

**Actor** Owner or manager\
**Precondition** An existing vendor is selected.

1. Open the record → current details.
2. Send changed fields → updated record.

**Alternative** Attempting to edit the code fails. Remove protected fields.\
**Postcondition** Updated values and the previous snapshot are auditable.

<a id="be-v1-04"></a>

## BE-V1-04 · Change purchasing eligibility

**Actor** Owner or manager\
**Precondition** The current active status is known.

1. Select deactivate → inactive vendor.
2. If trading resumes, select reactivate → active vendor.

**Alternative** Repeating the current state returns a conflict.\
**Postcondition** The latest state controls new purchasing. Historical transactions remain visible.
