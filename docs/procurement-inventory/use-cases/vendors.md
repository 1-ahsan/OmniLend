# BE-V1 — Vendor management use cases

System boundary is OmniLend. Each sequence starts with an authenticated actor holding the [endpoint permissions](../api/vendors.md). Read each numbered exchange as actor → system → actor. Alternatives branch from the main sequence.

## BE-V1-01 · Find a supplier

**Actor** Owner, manager or data operator\
**Precondition** Tenant directory is accessible.

1. Search by text and activity → matching vendors and count.
2. Select a vendor → contact details and code.

**Alternative** An empty page allows the actor to broaden the search.\
**Postcondition** The actor has a vendor ID for subsequent operations.

## BE-V1-02 · Register a supplier

**Actor** Owner or manager\
**Precondition** Required contact details are available.

1. Search existing records → possible matches.
2. Submit the vendor form → saved record and assigned code.

**Alternative** Invalid phone or tax ID returns a validation error. Correct and submit again.\
**Postcondition** A tenant vendor exists with a creation audit record.

## BE-V1-03 · Maintain vendor details

**Actor** Owner or manager\
**Precondition** An existing vendor is selected.

1. Open the record → current details.
2. Send changed fields → updated record.

**Alternative** Attempting to edit the code fails. Remove protected fields.\
**Postcondition** Updated values and the previous snapshot are auditable.

## BE-V1-04 · Change purchasing eligibility

**Actor** Owner or manager\
**Precondition** The current activity flag is known.

1. Select deactivate → inactive vendor.
2. If trading resumes, select reactivate → active vendor.

**Alternative** Repeating the current state returns a conflict.\
**Postcondition** The latest state controls new purchasing. Historical transactions remain visible.
