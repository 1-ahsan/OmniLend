# Branch Management — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/branch-management.drawio) · [System sequences](../diagrams/system-sequence/branch-management.drawio) · [Activities](../diagrams/activity/branch-management.drawio) · [States](../diagrams/state-machine/branch-management.drawio)

The tenant owner controls locations in one eligible organization. The [package limits](tenant-management.md#be-om1-03) govern creation. A lower package may leave existing locations above the new limit.

### Closure decisions

Before deactivation or removal, resolve outstanding sales or installments, pending purchase returns, unfinished purchases, unsettled or inconsistent vendor obligations, unused vendor credit and open stock transfers at either end. Active staff at a live active branch, including managers, must leave active assignment first. Disabling a login or merely [scheduling a move](employee-transfers.md#be-om5-01) does not release the assignment.

Removal additionally requires clearance of available, reserved, damaged and in-transit units. Deactivating first can leave stock that requires reactivation to move. Both closure actions withdraw pending person corrections. Reactivation does not reopen them. Only removal permanently discards saved sale drafts. The current owner warning does not explain all of these effects.

The [common conditions](../README.md#business-boundary) apply throughout. Sequence and activity tabs use the scenario ID.

<a id="be-om2-01"></a>

## BE-OM2-01 · Review branches and staffing

**Actor** Tenant owner

**Precondition** The owner has branch viewing authority.

**Main flow**

1. **Tenant owner** — Request the branch directory and select a location.
2. **OmniLend** — Show active and inactive locations in this organization and the selected profile.
3. **Tenant owner** — Use the vacancy count to identify locations needing manager coverage.

**Alternative** Request an overview of branch status, assigned managers and locations without an active manager.

**Exception** A deleted or out-of-scope location is unavailable.

**Postcondition** The owner sees the branch details without changing operations.

**Business rule** Count active manager employees independently of login status. Multiple managers may serve one location.

<a id="be-om2-02"></a>

## BE-OM2-02 · Open a branch

**Actor** Tenant owner

**Precondition** The tenant has a supported package.

**Main flow**

1. **Tenant owner** — Supply name, code, telephone, address, region and optional opening date.
2. **OmniLend** — Check available branch capacity and the proposed code before opening the location.
3. **OmniLend** — Confirm the new branch code and active status.

**Alternative** Leave the opening date unspecified.

**Exception** A reserved code or exhausted capacity prevents creation.

**Postcondition** An active branch occupies one package slot.

**Business rule** Basic allows 2 branches, Standard 3, Premium 10 and Enterprise 50. Inactive locations count toward the limit.

<a id="be-om2-03"></a>

## BE-OM2-03 · Correct a branch profile

**Actor** Tenant owner

**Precondition** The location is active or inactive.

**Main flow**

1. **Tenant owner** — Submit the corrected branch details.
2. **OmniLend** — Check editable details and retain omitted values.
3. **Tenant owner** — Review the revised profile under its original code.

**Alternative** Clear the opening date while retaining the other details.

**Exception** Submitting the existing code as an edit is rejected even if unchanged.

**Postcondition** The location keeps its identity, code, staffing and status.

**Business rule** A branch code remains fixed for its lifetime. A status change requires a separate decision.

<a id="be-om2-04"></a>

## BE-OM2-04 · Deactivate a branch

**Actor** Tenant owner

**Precondition** The owner intends to pause an active location.

**Main flow**

1. **Tenant owner** — Request deactivation with an optional explanation.
2. **OmniLend** — Check closure obligations and staff, withdraw pending person corrections and retain saved sale drafts.
3. **OmniLend** — Confirm the pause and keep participation in saved drafts.

**Alternative** An already inactive location remains unchanged without another transition.

**Exception** An unresolved closure blocker leaves operations, corrections and drafts unchanged.

**Postcondition** The branch is inactive and still consumes a package slot.

**Business rule** Physical stock alone does not prevent deactivation. Saved drafts and their participation remain.

<a id="be-om2-05"></a>

## BE-OM2-05 · Reactivate a branch

**Actor** Tenant owner

**Precondition** A retained inactive location is needed again.

**Main flow**

1. **Tenant owner** — Request a return to active operation.
2. **OmniLend** — Verify the location belongs to the tenant and restore its active status.
3. **OmniLend** — Make retained drafts available to eligible participants.

**Alternative** A request for an already active location changes nothing.

**Exception** A deleted location cannot be reopened.

**Postcondition** The location can again support authorized work.

**Business rule** No new package slot is required. Prior correction withdrawals stay final.

<a id="be-om2-06"></a>

## BE-OM2-06 · Remove a branch from service

**Actor** Tenant owner

**Precondition** The owner has identified a retained branch for permanent closure.

**Main flow**

1. **Tenant owner** — Request removal with an optional explanation.
2. **OmniLend** — Check shared closure rules and physical inventory, withdraw pending corrections and discard saved sale drafts.
3. **OmniLend** — Release participation in the discarded drafts and retain the branch history.

**Alternative** An eligible active branch can be removed without prior deactivation.

**Exception** Remaining physical inventory or a shared closure blocker prevents removal and cleanup.

**Postcondition** The location is hidden, capacity is released and the code remains reserved.

**Business rule** Draft participants, provisional profiles, receipts and draft audit history are lost. Financial records and permanent identities remain.
