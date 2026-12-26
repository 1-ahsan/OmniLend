# Person identity — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/person-identity.drawio) · [System sequences](../diagrams/system-sequence/person-identity.drawio) · [Activities](../diagrams/activity/person-identity.drawio) · [States](../diagrams/state-machine/person-identity.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) apply to every scenario.

One permanent Person represents one normalized CNIC within an organization. Branches share that identity. A match in another organization does not grant access here. A name or shared phone number alone never establishes a match. [The identity map](../diagrams/identity/canonical-person.drawio) separates people, draft positions and established roles.

Masked summaries expose identity reference, name, the last four phone digits and a fully concealed CNIC. A masked detail also includes the approved profile version. No response establishes government verification or document authenticity. No read creates a permanent Person.

**Shared with BE-DOC-8.** BE-PM1-04 and BE-PM1-05 end at disclosure of the status or preparation profile. Proposal submission, withdrawal, manager review and decisions belong to the correction workflow.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/api/persons.md) · [Customers](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/api/customers.md) · [Guarantors](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/person-management/api/guarantors.md)

| HTTP operation | Route permission | Scenario |
| --- | --- | --- |
| `GET /api/persons` | `person:search` | [BE-PM1-01](#be-pm1-01) |
| `POST /api/persons/search` | `person:search` | [BE-PM1-01](#be-pm1-01) |
| `POST /api/persons/lookup` | `person:lookup` | [BE-PM1-02](#be-pm1-02) |
| `GET /api/persons/:id` | `person:view` | [BE-PM1-03](#be-pm1-03) |
| `GET /api/persons/:id/correction-status` | `person_correction:status` | [BE-PM1-04](#be-pm1-04) |
| `GET /api/persons/:id/correction-preparation` | `person_correction:prepare_sensitive` | [BE-PM1-05](#be-pm1-05) |

<a id="be-pm1-01"></a>

## BE-PM1-01 · Find a permanent Person

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader has person:search.

**Main flow**

1. **Initiator** — Browse the directory or supply a name prefix.
2. **OmniLend** — Check any role filter and match visible tenant names.
3. **OmniLend** — Show a page of masked matches.

**Alternatives** An empty prefix browses the directory. Matching ignores case. Filter by established Customer or Guarantor with the matching view grant. No matches give an empty page.

**Exceptions** Invalid paging or an unsupported filter is refused. A missing role grant prevents filtered discovery.

**Postcondition** The reader can choose a Person for further review. Draft-only profiles do not appear.

<a id="be-pm1-02"></a>

## BE-PM1-02 · Check an exact CNIC

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader has person:lookup and the complete identifier.

**Main flow**

1. **Initiator** — Submit the CNIC for an exact match.
2. **OmniLend** — Normalize the identifier and check this organization.
3. **OmniLend** — Return a masked match or report no permanent match.

**Alternatives** Accept 13 digits or five, seven and one digits separated by hyphens. Trim outer whitespace and preserve leading zeros. Both forms refer to the same identity.

**Exceptions** Invalid format or unavailable protection stops lookup. A failed check cannot be treated as a miss.

**Postcondition** A match can be reused. A miss neither registers nor reserves an identity.

<a id="be-pm1-03"></a>

## BE-PM1-03 · Inspect the approved profile

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader has person:view and a Person reference.

**Main flow**

1. **Initiator** — Request masked detail or explicitly request full detail.
2. **OmniLend** — Check the requested disclosure against role and scope.
3. **OmniLend** — Show only the authorized profile and its version.

**Alternatives** Ordinary full detail requires person:view_sensitive. Owners can read across the tenant. Managers need the branch that first established the Customer. Full detail includes CNIC, contact and available income and personal information. Record the disclosure before release.

**Exceptions** A foreign or missing identity is unavailable. Refuse an unauthorized reveal, failed protection check or failed mandatory audit.

**Postcondition** The approved profile remains unchanged. A guarantee alone never grants a manager ordinary full access.

<a id="be-pm1-04"></a>

## BE-PM1-04 · Check correction status

**Actor** Tenant owner or Assigned manager or Data operator

**Precondition** The reader has person:view and person_correction:status.

**Main flow**

1. **Initiator** — Check whether a profile has a pending correction.
2. **OmniLend** — Check the permanent identity across the tenant.
3. **OmniLend** — Report the current version and correction status.

**Alternatives** A pending change in any branch blocks the correction prerequisite. Otherwise this prerequisite is clear. Neither outcome reveals another branch’s proposal.

**Exceptions** Missing identity or insufficient authority prevents a status decision.

**Postcondition** The result is advisory. A clear status grants no sale approval or reservation.

<a id="be-pm1-05"></a>

## BE-PM1-05 · Prepare a profile correction

**Actor** Data operator

**Precondition** The assigned operator has person:view, person_correction:create and person_correction:prepare_sensitive.

**Main flow**

1. **Initiator** — Request the current profile for correction preparation.
2. **OmniLend** — Check preparation authority and record the disclosure.
3. **OmniLend** — Show the current full profile with read-only CNIC.

**Alternatives** The operator may prepare changes for a Person first established elsewhere in the tenant. No existing request is required. Optional fields may be absent.

**Exceptions** Refuse an unavailable Person, missing grant, protection failure or audit failure.

**Postcondition** No proposal has been filed. No approved field changes. The policy question remains open under PM-02.
