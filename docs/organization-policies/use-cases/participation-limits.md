# Participation limits — reconstructed use cases

[Design map](../README.md#design-map) · [Actors](../diagrams/use-case/participation-limits.drawio) · [System sequences](../diagrams/system-sequence/participation-limits.drawio) · [Activities](../diagrams/activity/participation-limits.drawio) · [States](../diagrams/state-machine/participation-limits.drawio)

## Business rules

[Common conditions](../README.md#business-boundary) and [time rules](../README.md#shared-time-rules) apply to every scenario.

Limits cover each identity across active saved Sale Drafts throughout the tenant, including inactive branches. The first participant is the customer and others are guarantors. Exclude the verified source draft. Retaining a role preserves existing participation. Switching roles checks the destination role. A new identity must fit both role and combined limits. A refusal identifies the participant position and category. No separate approval journey is assumed.

For example, an identity already on one customer draft and one guarantor draft has reached a combined limit of two. A third appearance is refused even if the individual role limit permits it. Reducing the limit does not invalidate the first two drafts. There is no scheduling option.

## Operation traceability

[Technical reference](https://github.com/1-ahsan/OmniLend/blob/development-v2/docs/organization-policies/api/participation-limits.md) · Base `/api/organization-policies/participation-limits`

| Operation relative to base | Scenario |
| --- | --- |
| `GET /effective` | [BE-OP7-01](#be-op7-01) |
| `GET /` | [BE-OP7-01](#be-op7-01) |
| `POST /` | [BE-OP7-02](#be-op7-02) |
| `PUT /:id` | [BE-OP7-02](#be-op7-02) |

<a id="be-op7-01"></a>

## BE-OP7-01 · Review participation exposure rules

**Actor** Tenant owner

**Precondition** The owner needs to interpret draft eligibility.

**Main flow**

1. **Initiator** — Request current participation limits.
2. **OmniLend** — Resolve tenant terms or unlimited defaults.
3. **OmniLend** — Show customer, guarantor and combined limits.

**Alternatives** Browse prior versions from newest to oldest. Explicit unlimited settings remain distinguishable from the system fallback.

**Exceptions** A non-owner cannot inspect this family.

**Postcondition** The owner understands the ceilings. Individual usage counts are outside this view.

<a id="be-op7-02"></a>

## BE-OP7-02 · Set participation limits

**Actor** Tenant owner

**Precondition** The owner has checked the latest terms.

**Main flow**

1. **Initiator** — Submit all three ceilings together.
2. **OmniLend** — Check the expected version and each limit.
3. **OmniLend** — Confirm the new immediate settings.

**Alternatives** Publish a first version or replace the current one. Zero blocks new participation in that category. A blank limit represented by null is unlimited. Three nulls explicitly remove all ceilings.

**Exceptions** A missing field, negative or fractional count fails. A stale choice requires a fresh review.

**Postcondition** Existing drafts remain intact and later changes use the new terms.
