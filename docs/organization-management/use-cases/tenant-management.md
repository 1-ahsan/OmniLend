# Tenant Management — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/tenant-management.drawio) · [System sequences](../diagrams/system-sequence/tenant-management.drawio) · [Activities](../diagrams/activity/tenant-management.drawio) · [States](../diagrams/state-machine/tenant-management.drawio)

The platform admin administers organizations across the platform. Tenant users are affected parties. Registration starts active. Trial and cancelled records may exist, but this workflow does not create those states. See [owner provisioning](../../system-foundations/use-cases/account-lifecycle.md#be-sf2-01).

Subscription records are permanent. A retry reference applies within one tenant, and an identical retry can return an earlier snapshot even after a later payment. Without a reference each submission is evaluated anew. A deleted tenant is unavailable even for a retry. There is no payment reversal or restoration scenario.

The [common conditions](../README.md#business-boundary) apply throughout. Sequence and activity tabs use the scenario ID.

<a id="be-om1-01"></a>

## BE-OM1-01 · Review the tenant portfolio

**Actor** Platform admin

**Precondition** The administrator can view tenant records.

**Main flow**

1. **Platform admin** — Request the directory and select a tenant.
2. **OmniLend** — Exclude deleted organizations and show the selected profile.
3. **Platform admin** — Compare status and due date before deciding on follow-up.

**Alternative** With overview authority, request totals, package distribution and subscription indicators instead.

**Exception** An unavailable tenant cannot be opened.

**Postcondition** The administrator sees the current tenant details.

**Business rule** Only active tenants contribute to expired and next-seven-day counts. An overdue date alone does not suspend access.

<a id="be-om1-02"></a>

## BE-OM1-02 · Register an organization

**Actor** Platform admin

**Precondition** The business and initial owner details are available.

**Main flow**

1. **Platform admin** — Submit the business, owner, contact, package and first due date.
2. **OmniLend** — Check the package and reserved identities, then establish the organization and its owner login.
3. **Platform admin** — Deliver the temporary credential securely to the owner.

**Alternative** Include selected add-ons or start without any.

**Exception** A reserved identity, conflicting login or failed provisioning leaves no new organization or account.

**Postcondition** The tenant is active and the issuer receives the initial owner credential and expiry.

**Business rule** Use the registration email for the owner. Deliver the credential once and require replacement before normal work.

<a id="be-om1-03"></a>

## BE-OM1-03 · Amend a tenant profile

**Actor** Platform admin

**Precondition** The selected tenant has not been deleted.

**Main flow**

1. **Platform admin** — Supply the changed contact, organization or package details.
2. **OmniLend** — Check revised identifiers and package, then preserve all omitted details.
3. **Platform admin** — Review the retained identity and revised package.

**Alternative** Clear the add-on selection without changing the package.

**Exception** Reject conflicting identities and attempts to change status or advance the due date here.

**Postcondition** The corrected profile is available under the same tenant identity.

**Business rule** Changing the tenant’s contact email leaves its owner login unchanged. A package reduction retains existing branches.

<a id="be-om1-04"></a>

## BE-OM1-04 · Suspend tenant access

**Actor** Platform admin

**Precondition** The tenant is active.

**Main flow**

1. **Platform admin** — Select the tenant and give a suspension reason.
2. **OmniLend** — Check current status and record the reason and time.
3. **Platform admin** — Confirm the recorded suspension time and reason.

**Alternative** After correcting a short reason the administrator can submit a new request.

**Exception** A reason shorter than three trimmed characters or a changed status prevents suspension.

**Postcondition** Tenant users lose access while the organization is suspended.

**Business rule** Suspension preserves records and does not permanently revoke existing sessions.

<a id="be-om1-05"></a>

## BE-OM1-05 · Activate a suspended tenant

**Actor** Platform admin

**Precondition** The organization is suspended and retained for use.

**Main flow**

1. **Platform admin** — Request activation for the selected tenant.
2. **OmniLend** — Confirm suspension and clear the current suspension details.
3. **Platform admin** — Verify that the suspension details have cleared.

**Alternative** An otherwise valid earlier session may become usable again.

**Exception** Activation fails for an unavailable tenant or any other current status.

**Postcondition** The organization is active and eligible users may resume work.

**Business rule** Activation leaves the subscription due date and individual account restrictions unchanged.

<a id="be-om1-06"></a>

## BE-OM1-06 · Retire a suspended tenant

**Actor** Platform admin

**Precondition** The organization is suspended and still visible.

**Main flow**

1. **Platform admin** — Request permanent removal from operational use.
2. **OmniLend** — Verify suspension, retain records and identifiers, and revoke all tenant account sessions.
3. **OmniLend** — Exclude the organization from future operational selections.

**Alternative** Outstanding obligations remain recorded and do not block removal.

**Exception** An active tenant must first be suspended. A repeated removal finds no available tenant.

**Postcondition** The tenant disappears from operational views and cannot be restored.

**Business rule** Retain suspension details, financial history and current email and owner identity reservations. No deletion reason is required.

<a id="be-om1-07"></a>

## BE-OM1-07 · Record a subscription payment

**Actor** Platform admin

**Precondition** The tenant is available and the administrator has payment details.

**Main flow**

1. **Platform admin** — Provide amount, payment date, next due date and optional retry reference.
2. **OmniLend** — Check for a prior submission, validate a new payment and advance the due date with its permanent record.
3. **OmniLend** — Return the updated tenant confirmation to the administrator.

**Alternative** An identical keyed retry returns the original confirmation without recording another payment.

**Exception** A reused reference with changed details or a non-advancing due date for a new payment is rejected.

**Postcondition** One payment and the corresponding due date change are recorded together.

**Business rule** A positive amount may have at most two decimal places. Retry references are permanent within a tenant. Recording neither collects funds nor activates the tenant.

## Layer 1 crosswalk

Compare the [original scenarios](../../saas-admin/saas-admin-discriptedUsecases.docx) and [requirements](../../requirements/User%20Level%20Requirements%20Layer-1.pdf) with the December reconstruction. These are scope correspondences, not acceptance decisions.

| Original | December scenario and scope |
| --- | --- |
| FR1 · L1-001 | BE-OM1-02 registration and owner provisioning. BE-OM1-03 separates later profile edits. |
| FR2 · L1-002.1 | BE-OM1-04 and BE-OM1-05 separate suspension and activation. |
| FR2 · L1-002.2 | BE-OM1-06 requires prior suspension and performs soft deletion. FR2 specifies permanent deletion. Retaining records is an implementation divergence, with no implied academic revision. |
| FR3 · L1-003 | BE-OM1-01 covers portfolio visibility only. Dashboard analytics extend beyond this scenario. |
| FR4 · L1-006 | BE-OM1-07 records payments. This does not establish automatic overdue restriction under FR5 or revenue reporting. |
