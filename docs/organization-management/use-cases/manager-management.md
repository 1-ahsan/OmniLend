# Manager Management — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/manager-management.drawio) · [System sequences](../diagrams/system-sequence/manager-management.drawio) · [Activities](../diagrams/activity/manager-management.drawio) · [States](../diagrams/state-machine/manager-management.drawio)

The tenant owner administers manager employees. A manager’s assignment, employment, login status and password replacement requirement are separate facts. Count active managers against the branch override, then the organization default. Without either there is no configured ceiling.

Use [employee employment decisions](employee-management.md#be-om4-07) for deactivation, reactivation, termination and rehire. Use [scheduled transfers](employee-transfers.md#be-om5-01) after first placement. Account actions follow [manager provisioning](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-02) and [password reset](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-04). A manager reset requires the tenant owner. There is no separate manager deletion decision.

The [common conditions](../README.md#business-boundary) apply throughout. Sequence and activity tabs use the scenario ID.

<a id="be-om3-01"></a>

## BE-OM3-01 · Review manager coverage

**Actor** Tenant owner

**Precondition** The owner can view managers in this tenant.

**Main flow**

1. **Tenant owner** — Request the manager list and select an employee.
2. **OmniLend** — Show assignment, employment and login indicators, then provide the selected manager’s full details.
3. **Tenant owner** — Compare the assignment with available branch information.

**Alternative** Review unassigned managers as candidates for initial placement.

**Exception** An inaccessible employee or a non-manager has no manager profile here.

**Postcondition** The owner can distinguish staffing from account availability.

**Business rule** A missing branch label does not prove an empty assignment. Only detail adds national identity and compensation to this manager view.

<a id="be-om3-02"></a>

## BE-OM3-02 · Register a manager

**Actor** Tenant owner

**Precondition** The owner has authority to create a manager, employee and login.

**Main flow**

1. **Tenant owner** — Supply name, login email, employment details and optional placement.
2. **OmniLend** — Resolve the manager designation, check salary and any branch limit, then establish employment and login.
3. **Tenant owner** — Give the initial credential to the new manager for replacement.

**Alternative** Omit the branch to register an unassigned manager without consuming a branch slot.

**Exception** Duplicate details, unavailable designation, policy conflict or failed provisioning prevent registration.

**Postcondition** An active manager is registered and the owner receives the initial credential and expiry.

**Business rule** An unassigned manager may sign in when eligible but cannot administer branch employees. Omitted salary and initial bonus default to zero.

<a id="be-om3-03"></a>

## BE-OM3-03 · Correct manager details

**Actor** Tenant owner

**Precondition** The owner may edit both the manager and employee profile.

**Main flow**

1. **Tenant owner** — Provide changes to name, phone, national identity or joining date.
2. **OmniLend** — Confirm the manager designation and validate the proposed details.
3. **Tenant owner** — Review the saved summary and reopen details if needed.

**Alternative** Correct a single field and keep the remaining details.

**Exception** An empty correction, duplicate identity or login email edit fails.

**Postcondition** The saved profile reflects only the supplied corrections.

**Business rule** Placement, salary, bonus and employment cannot change through this profile action.

<a id="be-om3-04"></a>

## BE-OM3-04 · Place an unassigned manager

**Actor** Tenant owner

**Precondition** The manager is active, unassigned and has a linked manager account.

**Main flow**

1. **Tenant owner** — Select an active destination branch for first placement.
2. **OmniLend** — Check the designation and manager capacity, then record the first branch assignment.
3. **OmniLend** — Confirm the new location and require fresh sign-in for access.

**Alternative** If already assigned, use a scheduled transfer for a move instead.

**Exception** A full branch, missing account or changed assignment prevents placement.

**Postcondition** The manager is assigned immediately and prior sessions are invalidated.

**Business rule** Initial placement has no pending period and does not repeat the salary range check.
